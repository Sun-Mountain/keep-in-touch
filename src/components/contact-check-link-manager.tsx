"use client";

import { useState, useTransition } from "react";
import {
  createContactCheckLink,
  revokeContactCheckLink,
} from "@/lib/contact-check-actions";

export function ContactCheckLinkManager({
  linkIsActive,
}: {
  linkIsActive: boolean;
}) {
  const [active, setActive] = useState(linkIsActive);
  const [shareUrl, setShareUrl] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  function generateLink() {
    setMessage("");
    startTransition(async () => {
      try {
        const token = await createContactCheckLink();
        setShareUrl(new URL(`/contact-check/${token}`, window.location.origin).toString());
        setActive(true);
      } catch (error) {
        console.error("Could not create a contact-check link.", error);
        setMessage("The link could not be created. Please try again.");
      }
    });
  }

  function revokeLink() {
    setMessage("");
    startTransition(async () => {
      try {
        await revokeContactCheckLink();
        setShareUrl("");
        setActive(false);
        setMessage("Your contact-check link has been revoked.");
      } catch (error) {
        console.error("Could not revoke the contact-check link.", error);
        setMessage("The link could not be revoked. Please try again.");
      }
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setMessage("Link copied.");
    } catch (error) {
      console.error("Could not copy the contact-check link.", error);
      setMessage("Copy failed. Select and copy the link above.");
    }
  }

  return (
    <section aria-labelledby="contact-check-title" className="contact-check-link-manager">
      <p className="eyebrow">A quick way to reconnect</p>
      <h2 id="contact-check-title">Let people check if they’re in your contacts</h2>
      <p>
        Share a private link. Visitors can enter their email, phone number, or
        both. If there’s a match, they can choose whether to email a secure
        access link to the address on file, then view the contact’s full name,
        household members, email, phone, and mailing address. Connect Proton
        SMTP or Gmail in Settings to send access links.
      </p>
      {shareUrl && (
        <div className="contact-check-share-url">
          <label htmlFor="contact-check-share-url">Your share link</label>
          <input
            id="contact-check-share-url"
            readOnly
            value={shareUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button disabled={isPending} onClick={copyLink} type="button">
            Copy link
          </button>
        </div>
      )}
      <div className="contact-check-link-actions">
        <button disabled={isPending} onClick={generateLink} type="button">
          {isPending
            ? "Please wait..."
            : active
              ? "Create a new link"
              : "Create a check link"}
        </button>
        {active && (
          <button
            className="contact-check-secondary-button"
            disabled={isPending}
            onClick={revokeLink}
            type="button"
          >
            Revoke link
          </button>
        )}
      </div>
      {active && !shareUrl && (
        <p className="contact-check-note">
          A link is active. Creating a new one will invalidate the previous link.
        </p>
      )}
      {message && (
        <p aria-live="polite" className="contact-check-note" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
