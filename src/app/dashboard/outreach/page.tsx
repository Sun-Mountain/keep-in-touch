import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ContactOutreach } from "@/components/contact-outreach";
import { auth } from "@/lib/auth";
import {
  createAddressFingerprint,
  decryptContactDetails,
} from "@/lib/contact-crypto";
import { groupContactsByAddress } from "@/lib/contact-grouping.js";
import { db } from "@/lib/db";
import { migrateLegacyContactTags } from "@/lib/address-tag-migration";

export default async function OutreachPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/");

  await migrateLegacyContactTags(session.user.id);
  const [
    storedContacts,
    userOutreachDefaults,
    gmailConnection,
    gmailOAuthConfig,
    protonConnection,
    tags,
    savedAddressTags,
  ] = await Promise.all([
    db.contact.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
    }),
    db.user.findUnique({
      where: { id: session.user.id },
      select: {
        defaultOutreachSubject: true,
        defaultOutreachMessage: true,
      },
    }),
    db.gmailConnection.findUnique({
      where: { userId: session.user.id },
      select: { email: true },
    }),
    db.gmailOAuthConfig.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    }),
    db.protonConnection.findUnique({
      where: { userId: session.user.id },
      select: { email: true },
    }),
    db.tag.findMany({
      where: { userId: session.user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.addressTag.findMany({
      where: { userId: session.user.id },
      select: {
        addressFingerprint: true,
        tag: { select: { id: true } },
      },
    }),
  ]);
  const contacts = storedContacts.map((contact) => ({
    id: contact.id,
    ...decryptContactDetails(contact),
  }));
  const tagIdsByAddress = new Map<string, string[]>();
  for (const addressTag of savedAddressTags) {
    const tagIds = tagIdsByAddress.get(addressTag.addressFingerprint) ?? [];
    tagIds.push(addressTag.tag.id);
    tagIdsByAddress.set(addressTag.addressFingerprint, tagIds);
  }
  const contactsWithTags = groupContactsByAddress(contacts).flatMap((group) => {
    const tagIds = group.key
      ? tagIdsByAddress.get(createAddressFingerprint(group.key)) ?? []
      : [];
    return group.contacts.map((contact) => ({ ...contact, tagIds }));
  });

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Stay in touch</p>
          <h1>Email and text</h1>
        </div>
        <p>Send personal update checks or open individual drafts for your contacts.</p>
      </header>

      <ContactOutreach
        contacts={contactsWithTags.map(({
          id,
          name,
          email,
          phone,
          addressLine1,
          addressLine2,
          addressCity,
          addressRegion,
          addressPostalCode,
          addressCountry,
          tagIds,
        }) => ({
          id,
          name,
          email,
          phone,
          addressLine1,
          addressLine2,
          addressCity,
          addressRegion,
          addressPostalCode,
          addressCountry,
          tagIds,
        }))}
        tags={tags}
        defaultOutreachSubject={
          userOutreachDefaults?.defaultOutreachSubject ?? null
        }
        defaultOutreachMessage={
          userOutreachDefaults?.defaultOutreachMessage ?? null
        }
        gmailEmail={gmailConnection?.email ?? null}
        protonEmail={protonConnection?.email ?? null}
        gmailOAuthConfigured={Boolean(
          gmailOAuthConfig ||
            (process.env.GOOGLE_CLIENT_ID?.trim() &&
              process.env.GOOGLE_CLIENT_SECRET?.trim() &&
              process.env.GOOGLE_REDIRECT_URI?.trim()),
        )}
      />
    </div>
  );
}
