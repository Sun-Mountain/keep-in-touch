"use server";

import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { decryptContactDetails } from "@/lib/contact-crypto";
import {
  hasContactCheckMatch,
  normalizeContactCheckEmail,
  normalizeContactCheckPhone,
} from "@/lib/contact-check.js";
import { isValidOutreachEmail } from "@/lib/gmail-api-core.js";
import { db } from "@/lib/db";

export type ContactCheckState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "found" }
  | { status: "not-found" };

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("You must be signed in to manage this link.");
  return session.user.id;
}

export async function createContactCheckLink() {
  const userId = await getUserId();
  const token = randomBytes(32).toString("base64url");
  await db.contactCheckLink.upsert({
    where: { userId },
    update: { tokenHash: hashToken(token) },
    create: { userId, tokenHash: hashToken(token) },
  });
  revalidatePath("/dashboard");
  return token;
}

export async function revokeContactCheckLink() {
  const userId = await getUserId();
  await db.contactCheckLink.deleteMany({ where: { userId } });
  revalidatePath("/dashboard");
}

export async function checkContactLink(
  _previousState: ContactCheckState,
  formData: FormData,
): Promise<ContactCheckState> {
  const token = formData.get("token");
  const emailValue = formData.get("email");
  const phoneValue = formData.get("phone");
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    return { status: "error", message: "This contact-check link is no longer active." };
  }
  if (
    (emailValue !== null && typeof emailValue !== "string") ||
    (phoneValue !== null && typeof phoneValue !== "string")
  ) {
    return { status: "error", message: "Enter a valid email address or phone number." };
  }

  const email = normalizeContactCheckEmail(
    typeof emailValue === "string" ? emailValue : "",
  );
  const phone = typeof phoneValue === "string" ? phoneValue.trim() : "";
  const normalizedPhone = normalizeContactCheckPhone(phone);
  if (!email && !phone) {
    return { status: "error", message: "Enter an email address, a phone number, or both." };
  }
  if (
    email.length > 254 ||
    (email && !isValidOutreachEmail(email)) ||
    (phone && (phone.length > 40 || normalizedPhone.length < 7 || normalizedPhone.length > 15))
  ) {
    return { status: "error", message: "Enter a valid email address or phone number." };
  }

  const link = await db.contactCheckLink.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { userId: true },
  });
  if (!link) {
    return { status: "error", message: "This contact-check link is no longer active." };
  }

  const storedContacts = await db.contact.findMany({
    where: { userId: link.userId },
    select: {
      name: true,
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
  const contacts = storedContacts.map((contact) => {
    const details = decryptContactDetails(contact);
    return { email: details.email, phone: details.phone };
  });

  return hasContactCheckMatch(contacts, email, phone)
    ? { status: "found" }
    : { status: "not-found" };
}
