import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  CONTACT_CHECK_GRANT_COOKIE,
  getActiveContactCheckGrant,
} from "@/lib/contact-check-access";
import { decryptContactDetails } from "@/lib/contact-crypto";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Contact information | Keep in Touch",
  robots: { index: false, follow: false },
};

export default async function ContactCheckDetailsPage() {
  const accessToken = (await cookies()).get(CONTACT_CHECK_GRANT_COOKIE)?.value;
  if (!accessToken) notFound();
  const grant = await getActiveContactCheckGrant(accessToken);
  if (!grant) notFound();

  const contact = await db.contact.findUnique({
    where: { id: grant.contactId },
    select: {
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
  if (!contact || contact.updatedAt.getTime() !== grant.contactUpdatedAt.getTime()) notFound();

  const details = decryptContactDetails(contact);
  const householdMembers = details.familyMembers
    ?.split(/\r?\n/)
    .map((member) => member.trim())
    .filter(Boolean);
  const cityRegionPostal = [
    details.addressCity,
    details.addressRegion,
    details.addressPostalCode,
  ]
    .filter(Boolean)
    .join(", ");
  const address = [
    details.addressLine1,
    details.addressLine2,
    cityRegionPostal,
    details.addressCountry,
  ].filter(Boolean);

  return (
    <div className="contact-check-page">
      <section className="contact-check-card">
        <p className="eyebrow">Verified contact</p>
        <h1>Contact information on file</h1>
        <p>These are the details saved for you.</p>
        <dl className="contact-check-details">
          <dt>Full name</dt>
          <dd>{details.name}</dd>
          {householdMembers && householdMembers.length > 0 && (
            <>
              <dt>Household members</dt>
              <dd>{householdMembers.join(", ")}</dd>
            </>
          )}
          {details.email && (
            <>
              <dt>Email</dt>
              <dd>{details.email}</dd>
            </>
          )}
          {details.phone && (
            <>
              <dt>Phone</dt>
              <dd>{details.phone}</dd>
            </>
          )}
          {address.length > 0 && (
            <>
              <dt>Mailing address</dt>
              <dd>
                <address>
                  {address.map((line, index) => (
                    <span key={index}>{line}</span>
                  ))}
                </address>
              </dd>
            </>
          )}
        </dl>
        <p className="contact-check-note">
          This page is available for 10 minutes after verification.
        </p>
      </section>
    </div>
  );
}
