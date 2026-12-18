import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MailingLists } from "./manager";
import { auth } from "@/lib/auth";
import {
  createAddressFingerprint,
  decryptContactDetails,
} from "@/lib/contact-crypto";
import { groupContactsByAddress } from "@/lib/contact-grouping.js";
import { db } from "@/lib/db";
import { migrateLegacyContactTags } from "@/lib/address-tag-migration";

export default async function MailingListsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/");

  await migrateLegacyContactTags(session.user.id);
  const [storedContacts, storedMailingLists, tags, savedAddressTags] = await Promise.all([
    db.contact.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
    }),
    db.mailingList.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        members: {
          where: { contact: { userId: session.user.id } },
          include: { contact: true },
        },
      },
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
  const mailingLists = storedMailingLists.map((mailingList) => ({
    id: mailingList.id,
    name: mailingList.name,
    contacts: mailingList.members.map((member) => ({
      id: member.contact.id,
      sentAt: member.sentAt,
      mailingListAddressLabelName: member.addressLabelName,
      ...decryptContactDetails(member.contact),
    })),
  }));

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Send something thoughtful</p>
          <h1>Mailing lists</h1>
        </div>
        <p>Save reusable groups of people and print their mailing addresses.</p>
      </header>

      <MailingLists
        contacts={contactsWithTags.map(
          ({
            id,
            name,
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
            addressLine1,
            addressLine2,
            addressCity,
            addressRegion,
            addressPostalCode,
            addressCountry,
            tagIds,
          }),
        )}
        mailingLists={mailingLists}
        tags={tags}
      />
    </div>
  );
}
