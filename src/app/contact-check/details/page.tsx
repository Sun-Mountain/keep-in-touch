import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { decryptContactDetails } from "@/lib/contact-crypto";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Contact information | Keep in Touch",
  robots: { index: false, follow: false },
};

export default async function ContactCheckDetailsPage() {
  const accessToken = (await cookies()).get("contact-check-access")?.value;
  if (!accessToken || !/^[A-Za-z0-9_-]{43}$/.test(accessToken)) notFound();

  const grant = await db.contactCheckGrant.findUnique({
    where: { tokenHash: createHash("sha256").update(accessToken).digest("hex") },
    select: { contactId: true, contactUpdatedAt: true, expiresAt: true },
  });
  if (!grant || grant.expiresAt <= new Date()) notFound();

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
  if (!contact || contact.updatedAt.getTime() !== grant.contactUpdatedAt.getTime()) {
    notFound();
  }

  const details = decryptContactDetails(contact);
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
