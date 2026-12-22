import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { ContactCheckVerificationForm } from "@/components/contact-check-verification-form";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Verify your email | Keep in Touch",
  robots: { index: false, follow: false },
};

export default async function ContactCheckVerifyPage({
  params,
}: PageProps<"/contact-check/verify/[token]">) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();

  const challenge = await db.contactCheckChallenge.findUnique({
    where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    select: { expiresAt: true, attempts: true },
  });
  if (
    !challenge ||
    challenge.expiresAt <= new Date() ||
    challenge.attempts >= 5
  ) {
    notFound();
  }

  return (
    <div className="contact-check-page">
      <section className="contact-check-card">
        <p className="eyebrow">One more step</p>
        <h1>Verify your email</h1>
        <p>
          Enter the code sent to the email address saved for this contact. The
          code expires in 10 minutes.
        </p>
        <ContactCheckVerificationForm token={token} />
      </section>
    </div>
  );
}
