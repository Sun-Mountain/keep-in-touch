import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { ContactCheckForm } from "@/components/contact-check-form";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Check if you’re in their contacts | Keep in Touch",
  robots: { index: false, follow: false },
};

export default async function ContactCheckPage({
  params,
}: PageProps<"/contact-check/[token]">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();

  const link = await db.contactCheckLink.findUnique({
    where: {
      tokenHash: createHash("sha256").update(token).digest("hex"),
    },
    select: { id: true },
  });
  if (!link) notFound();

  return (
    <div className="contact-check-page">
      <section className="contact-check-card">
        <p className="eyebrow">Keep in touch</p>
        <h1>Are you in their contacts?</h1>
        <p>
          Enter your email address, phone number, or both. If we can verify a
          match, we’ll email a code to the saved email address before showing
          contact details.
        </p>
        <ContactCheckForm token={token} />
      </section>
    </div>
  );
}
