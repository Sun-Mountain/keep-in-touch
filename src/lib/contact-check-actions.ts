"use server";

import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { decryptContactDetails } from "@/lib/contact-crypto";
import {
  getContactCheckMatches,
  normalizeContactCheckEmail,
  normalizeContactCheckPhone,
} from "@/lib/contact-check.js";
import {
  CONTACT_CHECK_GRANT_COOKIE,
  CONTACT_CHECK_GRANT_TTL_MS,
  getActiveContactCheckGrant,
  hashContactCheckToken,
} from "@/lib/contact-check-access";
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

const MAX_EMAILS_PER_CONTACT = 3;
const EMAIL_COOLDOWN_MS = 10 * 60 * 1000;

export type ContactCheckState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "not-found"; message: string }
  | { status: "found"; token: string; email: string; phone: string };

export type ContactCheckEmailState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "sent"; message: string }
  | { status: "opened"; message: string; devAccessLink: string };

type ContactCheckInput = {
  token: string;
  email: string;
  phone: string;
  normalizedPhone: string;
};

type InputResult = { input: ContactCheckInput } | { error: string };

type ContactResolution =
  | { status: "inactive" | "not-found" | "ambiguous" | "unverifiable" }
  | {
      status: "match";
      linkId: string;
      userId: string;
      contactId: string;
      contactUpdatedAt: Date;
      recipient: string;
    };

class ContactCheckEmailUnavailableError extends Error {}
class ContactCheckRateLimitError extends Error {}

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("You must be signed in to manage this link.");
  return session.user.id;
}

function readContactCheckInput(formData: FormData): InputResult {
  const tokenValue = formData.get("token");
  const emailValue = formData.get("email");
  const phoneValue = formData.get("phone");
  if (
    typeof tokenValue !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(tokenValue)
  ) {
    return { error: "This contact-check link is no longer active." };
  }
  if (
    (emailValue !== null && typeof emailValue !== "string") ||
    (phoneValue !== null && typeof phoneValue !== "string")
  ) {
    return { error: "Enter a valid email address or phone number." };
  }

  const email = normalizeContactCheckEmail(
    typeof emailValue === "string" ? emailValue : "",
  );
  const phone = typeof phoneValue === "string" ? phoneValue.trim() : "";
  const normalizedPhone = normalizeContactCheckPhone(phone);
  if (!email && !phone) {
    return { error: "Enter an email address, a phone number, or both." };
  }
  if (
    email.length > 254 ||
    (email && !isValidOutreachEmail(email)) ||
    (phone &&
      (phone.length > 40 ||
        normalizedPhone.length < 7 ||
        normalizedPhone.length > 15))
  ) {
    return { error: "Enter a valid email address or phone number." };
  }

  return {
    input: { token: tokenValue, email, phone, normalizedPhone },
  };
}

async function resolveContact(input: ContactCheckInput): Promise<ContactResolution> {
  const link = await db.contactCheckLink.findUnique({
    where: { tokenHash: hashContactCheckToken(input.token) },
    select: { id: true, userId: true },
  });
  if (!link) return { status: "inactive" };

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
  let matches = getContactCheckMatches(
    contacts,
    input.email,
    input.phone,
  );
  if (matches.length > 1 && input.email) {
    const emailMatches = contacts.filter(
      (contact) => normalizeContactCheckEmail(contact.email) === input.email,
    );
    if (emailMatches.length > 0) matches = emailMatches;
  }
  if (matches.length > 1 && input.email && input.phone) {
    const exactMatches = matches.filter(
      (contact) =>
        normalizeContactCheckEmail(contact.email) === input.email &&
        normalizeContactCheckPhone(contact.phone) === input.normalizedPhone,
    );
    if (exactMatches.length > 0) matches = exactMatches;
  }
  if (matches.length === 0) return { status: "not-found" };
  if (matches.length > 1) return { status: "ambiguous" };

  const matchedContact = matches[0];
  const recipient = matchedContact.email?.trim() ?? "";
  if (!recipient || !isValidOutreachEmail(recipient)) {
    return { status: "unverifiable" };
  }

  return {
    status: "match",
    linkId: link.id,
    userId: link.userId,
    contactId: matchedContact.id,
    contactUpdatedAt: matchedContact.updatedAt,
    recipient,
  };
}

function createContactCheckAccessUrl(token: string) {
  const appUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!appUrl) throw new ContactCheckEmailUnavailableError();

  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
  } catch {
    throw new ContactCheckEmailUnavailableError();
  }
  const localHttp =
    baseUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(baseUrl.hostname);
  if (
    baseUrl.protocol !== "https:" &&
    !(process.env.NODE_ENV !== "production" && localHttp)
  ) {
    throw new ContactCheckEmailUnavailableError();
  }

  return new URL(`/contact-check/access/${token}`, baseUrl).toString();
}

async function sendContactCheckEmail(
  userId: string,
  recipient: string,
  accessLink: string,
) {
  const subject = "Your contact information link";
  const body = [
    "You requested access to contact information saved by a Keep in Touch user.",
    "",
    "Open this secure link within 10 minutes to view the email address, phone number, and mailing address saved for you:",
    accessLink,
    "",
    "If you did not request this link, you can ignore this message.",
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

function isContactCheckEmailError(error: unknown) {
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
      data: { userId, tokenHash: hashContactCheckToken(token) },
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
  const parsed = readContactCheckInput(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };

  const resolution = await resolveContact(parsed.input);
  if (resolution.status === "inactive") {
    return {
      status: "error",
      message: "This contact-check link is no longer active.",
    };
  }
  if (resolution.status === "not-found") {
    return {
      status: "not-found",
      message: "We couldn’t find a matching email address or phone number.",
    };
  }
  if (resolution.status === "ambiguous") {
    return {
      status: "error",
      message:
        "We couldn’t safely verify these details. Try entering both your email and phone number.",
    };
  }
  if (resolution.status === "unverifiable") {
    return {
      status: "error",
      message:
        "This contact doesn’t have a valid saved email address for a secure link.",
    };
  }

  return {
    status: "found",
    token: parsed.input.token,
    email: parsed.input.email,
    phone: parsed.input.phone,
  };
}

export async function sendContactCheckLink(
  _previousState: ContactCheckEmailState,
  formData: FormData,
): Promise<ContactCheckEmailState> {
  const parsed = readContactCheckInput(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };

  const resolution = await resolveContact(parsed.input);
  if (resolution.status !== "match") {
    return {
      status: "error",
      message: "These contact details can’t be verified now. Please start again.",
    };
  }

  const now = new Date();
  await db.contactCheckGrant.deleteMany({
    where: { expiresAt: { lte: now } },
  });
  const accessToken = randomBytes(32).toString("base64url");
  let accessLink: string;
  try {
    accessLink = createContactCheckAccessUrl(accessToken);
  } catch (error) {
    if (!(error instanceof ContactCheckEmailUnavailableError)) throw error;
    return {
      status: "error",
      message: "Secure access links aren’t configured for this app.",
    };
  }

  let grant: { id: string };
  try {
    grant = await db.$transaction(
      async (transaction) => {
        const recentGrantCount = await transaction.contactCheckGrant.count({
          where: {
            contactId: resolution.contactId,
            createdAt: { gte: new Date(now.getTime() - EMAIL_COOLDOWN_MS) },
          },
        });
        if (recentGrantCount >= MAX_EMAILS_PER_CONTACT) {
          throw new ContactCheckRateLimitError();
        }
        return transaction.contactCheckGrant.create({
          data: {
            linkId: resolution.linkId,
            contactId: resolution.contactId,
            contactUpdatedAt: resolution.contactUpdatedAt,
            tokenHash: hashContactCheckToken(accessToken),
            expiresAt: new Date(now.getTime() + CONTACT_CHECK_GRANT_TTL_MS),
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
        "Too many link requests were made. Please try again in a few minutes.",
    };
  }

  if (process.env.NODE_ENV === "development") {
    return {
      status: "opened",
      message: "Development mode: the secure link was opened in a new tab. No email was sent.",
      devAccessLink: accessLink,
    };
  }

  try {
    await sendContactCheckEmail(
      resolution.userId,
      resolution.recipient,
      accessLink,
    );
  } catch (error) {
    await db.contactCheckGrant.deleteMany({ where: { id: grant.id } });
    if (!isContactCheckEmailError(error)) throw error;
    console.error("Could not send contact-check access link.", error);
    return {
      status: "error",
      message:
        "The link couldn’t be sent. Ask the contact owner to check their email settings.",
    };
  }

  return {
    status: "sent",
    message: "A secure link was sent to the email address saved for this contact.",
  };
}

export async function openContactCheckDetails() {
  const token = (await cookies()).get(CONTACT_CHECK_GRANT_COOKIE)?.value;
  if (!token || !(await getActiveContactCheckGrant(token))) notFound();
  redirect("/contact-check/details");
}
