"use server";

import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { decryptContactDetails } from "@/lib/contact-crypto";
import {
  getContactCheckMatches,
  normalizeContactCheckEmail,
  normalizeContactCheckPhone,
} from "@/lib/contact-check.js";
import {
  GmailOAuthError,
  GmailReconnectError,
  refreshGmailAccessToken,
  sendGmailMessage,
} from "@/lib/gmail";
import { getGoogleOAuthConfigForUser } from "@/lib/gmail-settings";
import { isValidOutreachEmail } from "@/lib/gmail-api-core.js";
import {
  createProtonTransporter,
  decryptProtonSmtpToken,
  ProtonSMTPError,
  sendProtonMessage,
} from "@/lib/proton-smtp";
import { db } from "@/lib/db";

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const GRANT_TTL_MS = 10 * 60 * 1000;
const MAX_CHALLENGE_ATTEMPTS = 5;
const MAX_EMAILS_PER_CONTACT = 3;
const EMAIL_COOLDOWN_MS = 10 * 60 * 1000;
const GRANT_COOKIE_NAME = "contact-check-access";

export type ContactCheckState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "not-found"; message: string };

export type ContactCheckVerificationState =
  | { status: "idle" }
  | { status: "error"; message: string };

class ContactCheckEmailUnavailableError extends Error {}
class ContactCheckRateLimitError extends Error {}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function hashVerificationCode(token: string, code: string) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret) throw new Error("BETTER_AUTH_SECRET must be configured.");
  return createHmac("sha256", secret)
    .update(token)
    .update(":")
    .update(code)
    .digest("hex");
}

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("You must be signed in to manage this link.");
  return session.user.id;
}

async function sendVerificationEmail(
  userId: string,
  recipient: string,
  code: string,
) {
  const subject = "Your Keep in Touch verification code";
  const body = [
    "Someone requested to verify access to contact information saved by a Keep in Touch user.",
    "",
    `Your verification code is ${code}.`,
    "It expires in 10 minutes.",
    "",
    "If you did not request this, you can ignore this message.",
  ].join("\n");
  const protonConnection = await db.protonConnection.findUnique({
    where: { userId },
    select: { email: true, encryptedSmtpToken: true },
  });

  if (protonConnection) {
    const transporter = createProtonTransporter(
      protonConnection.email,
      decryptProtonSmtpToken(protonConnection.encryptedSmtpToken),
    );
    try {
      await sendProtonMessage(
        transporter,
        protonConnection.email,
        recipient,
        subject,
        body,
      );
    } finally {
      transporter.close();
    }
    return;
  }

  const googleOAuth = await getGoogleOAuthConfigForUser(userId);
  if (!googleOAuth) throw new ContactCheckEmailUnavailableError();
  const gmailConnection = await db.gmailConnection.findUnique({
    where: { userId },
    select: { encryptedRefreshToken: true },
  });
  if (!gmailConnection) throw new ContactCheckEmailUnavailableError();

  const accessToken = await refreshGmailAccessToken(
    googleOAuth.config,
    gmailConnection.encryptedRefreshToken,
  );
  await sendGmailMessage(accessToken, recipient, subject, body);
}

function isVerificationEmailError(error: unknown) {
  return (
    error instanceof ContactCheckEmailUnavailableError ||
    error instanceof GmailOAuthError ||
    error instanceof GmailReconnectError ||
    error instanceof ProtonSMTPError
  );
}

export async function createContactCheckLink() {
  const userId = await getUserId();
  const token = randomBytes(32).toString("base64url");
  await db.$transaction(async (transaction) => {
    await transaction.contactCheckLink.deleteMany({ where: { userId } });
    await transaction.contactCheckLink.create({
      data: { userId, tokenHash: hashToken(token) },
    });
  });
  return token;
}

export async function revokeContactCheckLink() {
  const userId = await getUserId();
  await db.contactCheckLink.deleteMany({ where: { userId } });
}

export async function checkContactLink(
  _previousState: ContactCheckState,
  formData: FormData,
): Promise<ContactCheckState> {
  const token = formData.get("token");
  const emailValue = formData.get("email");
  const phoneValue = formData.get("phone");
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return {
      status: "error",
      message: "This contact-check link is no longer active.",
    };
  }
  if (
    (emailValue !== null && typeof emailValue !== "string") ||
    (phoneValue !== null && typeof phoneValue !== "string")
  ) {
    return {
      status: "error",
      message: "Enter a valid email address or phone number.",
    };
  }

  const email = normalizeContactCheckEmail(
    typeof emailValue === "string" ? emailValue : "",
  );
  const phone = typeof phoneValue === "string" ? phoneValue.trim() : "";
  const normalizedPhone = normalizeContactCheckPhone(phone);
  if (!email && !phone) {
    return {
      status: "error",
      message: "Enter an email address, a phone number, or both.",
    };
  }
  if (
    email.length > 254 ||
    (email && !isValidOutreachEmail(email)) ||
    (phone &&
      (phone.length > 40 ||
        normalizedPhone.length < 7 ||
        normalizedPhone.length > 15))
  ) {
    return {
      status: "error",
      message: "Enter a valid email address or phone number.",
    };
  }

  const link = await db.contactCheckLink.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true },
  });
  if (!link) {
    return {
      status: "error",
      message: "This contact-check link is no longer active.",
    };
  }

  const storedContacts = await db.contact.findMany({
    where: { userId: link.userId },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      email: true,
      phone: true,
      encryptedData: true,
      birthday: true,
      familyMembers: true,
      addressLine1: true,
      addressLine2: true,
      addressCity: true,
      addressRegion: true,
      addressPostalCode: true,
      addressCountry: true,
      company: true,
      notes: true,
      lastContact: true,
    },
  });
  const contacts = storedContacts.map((contact) => ({
    id: contact.id,
    updatedAt: contact.updatedAt,
    ...decryptContactDetails(contact),
  }));
  let matches = getContactCheckMatches(contacts, email, phone);
  if (matches.length > 1 && email) {
    const emailMatches = contacts.filter(
      (contact) => normalizeContactCheckEmail(contact.email) === email,
    );
    if (emailMatches.length > 0) matches = emailMatches;
  }
  if (matches.length > 1 && email && phone) {
    const exactMatches = matches.filter(
      (contact) =>
        normalizeContactCheckEmail(contact.email) === email &&
        normalizeContactCheckPhone(contact.phone) === normalizedPhone,
    );
    if (exactMatches.length > 0) matches = exactMatches;
  }
  if (matches.length === 0) {
    return {
      status: "not-found",
      message: "We couldn’t find a matching email address or phone number.",
    };
  }
  if (matches.length > 1) {
    return {
      status: "error",
      message:
        "We couldn’t safely verify these details. Try entering both your email and phone number.",
    };
  }

  const matchedContact = matches[0];
  const recipient = matchedContact.email?.trim() ?? "";
  if (!recipient || !isValidOutreachEmail(recipient)) {
    return {
      status: "error",
      message:
        "This contact can’t be verified by email. Ask the person who shared the link to update their saved email.",
    };
  }

  const now = new Date();
  await Promise.all([
    db.contactCheckChallenge.deleteMany({
      where: { expiresAt: { lte: now } },
    }),
    db.contactCheckGrant.deleteMany({
      where: { expiresAt: { lte: now } },
    }),
  ]);
  const verificationToken = randomBytes(32).toString("base64url");
  const code = randomInt(100_000, 1_000_000).toString();
  let challenge: { id: string };
  try {
    challenge = await db.$transaction(
      async (transaction) => {
        const recentChallengeCount =
          await transaction.contactCheckChallenge.count({
            where: {
              contactId: matchedContact.id,
              createdAt: { gte: new Date(now.getTime() - EMAIL_COOLDOWN_MS) },
            },
          });
        if (recentChallengeCount >= MAX_EMAILS_PER_CONTACT) {
          throw new ContactCheckRateLimitError();
        }
        return transaction.contactCheckChallenge.create({
          data: {
            linkId: link.id,
            contactId: matchedContact.id,
            tokenHash: hashToken(verificationToken),
            codeHash: hashVerificationCode(verificationToken, code),
            contactUpdatedAt: matchedContact.updatedAt,
            expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
          },
          select: { id: true },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    const isSerializationConflict =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034";
    if (
      !(error instanceof ContactCheckRateLimitError) &&
      !isSerializationConflict
    ) {
      throw error;
    }
    return {
      status: "error",
      message:
        "Too many verification requests were made. Please try again in a few minutes.",
    };
  }

  try {
    await sendVerificationEmail(link.userId, recipient, code);
  } catch (error) {
    await db.contactCheckChallenge.deleteMany({
      where: { id: challenge.id },
    });
    if (!isVerificationEmailError(error)) throw error;
    console.error("Could not send contact-check verification email.", error);
    return {
      status: "error",
      message:
        "A verification email couldn’t be sent. Ask the contact owner to check their email settings.",
    };
  }

  redirect(`/contact-check/verify/${verificationToken}`);
}

export async function verifyContactCheckCode(
  _previousState: ContactCheckVerificationState,
  formData: FormData,
): Promise<ContactCheckVerificationState> {
  const token = formData.get("token");
  const codeValue = formData.get("code");
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return { status: "error", message: "This verification request has expired." };
  }
  if (typeof codeValue !== "string" || !/^\d{6}$/.test(codeValue.trim())) {
    return { status: "error", message: "Enter the 6-digit code from your email." };
  }

  const challenge = await db.contactCheckChallenge.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      codeHash: true,
      linkId: true,
      contactId: true,
      contactUpdatedAt: true,
      expiresAt: true,
      attempts: true,
    },
  });
  const now = new Date();
  if (
    !challenge ||
    challenge.expiresAt <= now ||
    challenge.attempts >= MAX_CHALLENGE_ATTEMPTS
  ) {
    return {
      status: "error",
      message: "This code is invalid or expired. Request a new code.",
    };
  }

  const submittedCodeHash = Buffer.from(
    hashVerificationCode(token, codeValue.trim()),
    "hex",
  );
  const savedCodeHash = Buffer.from(challenge.codeHash, "hex");
  const codeMatches =
    submittedCodeHash.length === savedCodeHash.length &&
    timingSafeEqual(submittedCodeHash, savedCodeHash);
  if (!codeMatches) {
    await db.contactCheckChallenge.updateMany({
      where: {
        id: challenge.id,
        attempts: { lt: MAX_CHALLENGE_ATTEMPTS },
        expiresAt: { gt: now },
      },
      data: { attempts: { increment: 1 } },
    });
    return {
      status: "error",
      message: "This code is invalid or expired. Request a new code.",
    };
  }

  const currentContact = await db.contact.findUnique({
    where: { id: challenge.contactId },
    select: { updatedAt: true },
  });
  if (
    !currentContact ||
    currentContact.updatedAt.getTime() !== challenge.contactUpdatedAt.getTime()
  ) {
    await db.contactCheckChallenge.deleteMany({
      where: { id: challenge.id },
    });
    return {
      status: "error",
      message: "This code is invalid or expired. Request a new code.",
    };
  }

  const consumedChallenge = await db.contactCheckChallenge.deleteMany({
    where: {
      id: challenge.id,
      attempts: { lt: MAX_CHALLENGE_ATTEMPTS },
      expiresAt: { gt: now },
      codeHash: challenge.codeHash,
    },
  });
  if (consumedChallenge.count !== 1) {
    return {
      status: "error",
      message: "This code is invalid or expired. Request a new code.",
    };
  }

  const accessToken = randomBytes(32).toString("base64url");
  await db.contactCheckGrant.create({
    data: {
      linkId: challenge.linkId,
      contactId: challenge.contactId,
      contactUpdatedAt: challenge.contactUpdatedAt,
      tokenHash: hashToken(accessToken),
      expiresAt: new Date(now.getTime() + GRANT_TTL_MS),
    },
  });
  const cookieStore = await cookies();
  cookieStore.set(GRANT_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/contact-check/details",
    maxAge: GRANT_TTL_MS / 1000,
  });
  redirect("/contact-check/details");
}
