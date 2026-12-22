import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  CONTACT_CHECK_GRANT_COOKIE,
  getActiveContactCheckGrant,
} from "@/lib/contact-check-access";
import { openContactCheckDetails } from "@/lib/contact-check-actions";

export const metadata: Metadata = {
  title: "View contact information | Keep in Touch",
  robots: { index: false, follow: false },
};

export default async function ContactCheckConfirmPage() {
  const token = (await cookies()).get(CONTACT_CHECK_GRANT_COOKIE)?.value;
  if (!token || !(await getActiveContactCheckGrant(token))) notFound();

  return (
    <div className="contact-check-page">
      <section className="contact-check-card">
        <p className="eyebrow">Email verified</p>
        <h1>Your contact information is ready</h1>
        <p>
          Continue to view the email address, phone number, and mailing address
          saved for you.
        </p>
        <form action={openContactCheckDetails}>
          <button type="submit">View my contact information</button>
        </form>
      </section>
    </div>
  );
}
