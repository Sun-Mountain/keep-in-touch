import { createHash } from "node:crypto";
import { db } from "@/lib/db";

export const CONTACT_CHECK_GRANT_COOKIE = "contact-check-access";
export const CONTACT_CHECK_GRANT_TTL_MS = 10 * 60 * 1000;

export function hashContactCheckToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getActiveContactCheckGrant(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const grant = await db.contactCheckGrant.findUnique({
    where: { tokenHash: hashContactCheckToken(token) },
    select: { contactId: true, contactUpdatedAt: true, expiresAt: true },
  });
  if (!grant || grant.expiresAt <= new Date()) return null;

  const contact = await db.contact.findUnique({
    where: { id: grant.contactId },
    select: { updatedAt: true },
  });
  if (
    !contact ||
    contact.updatedAt.getTime() !== grant.contactUpdatedAt.getTime()
  ) {
    return null;
  }

  return grant;
}
