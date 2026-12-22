"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  checkContactLink,
  sendContactCheckLink,
  type ContactCheckEmailState,
  type ContactCheckState,
} from "@/lib/contact-check-actions";

const initialState: ContactCheckState = { status: "idle" };
const initialEmailState: ContactCheckEmailState = { status: "idle" };

export function ContactCheckForm({ token }: { token: string }) {
  const [state, formAction, isPending] = useActionState(
    checkContactLink,
    initialState,
  );
  const [emailState, sendAction, sendPending] = useActionState(
    sendContactCheckLink,
    initialEmailState,
  );
  const [consentCancelled, setConsentCancelled] = useState(false);
  const [devPopupBlocked, setDevPopupBlocked] = useState(false);
  const devAccessWindow = useRef<Window | null>(null);

  useEffect(() => {
    if (emailState.status === "opened") {
      const popup = devAccessWindow.current;
      if (popup && !popup.closed) {
        popup.opener = null;
        popup.location.replace(emailState.devAccessLink);
      } else {
        setDevPopupBlocked(true);
      }
      devAccessWindow.current = null;
    } else if (emailState.status === "error") {
      devAccessWindow.current?.close();
      devAccessWindow.current = null;
    }
  }, [emailState]);

  if (emailState.status === "sent" || emailState.status === "opened") {
    return (
      <>
        <p className="contact-update-success" role="status">
          {emailState.message}
        </p>
        {emailState.status === "opened" && devPopupBlocked && (
          <a
            href={emailState.devAccessLink}
            rel="noopener noreferrer"
            target="_blank"
          >
            Open secure link
          </a>
        )}
      </>
    );
  }

  if (state.status === "found" && !consentCancelled) {
    return (
      <section className="contact-check-consent" aria-labelledby="contact-check-consent-title">
        <h2 id="contact-check-consent-title">We found a match</h2>
        <p>
          May we email a secure link to the email address saved for this
          contact? The link expires in 10 minutes.
        </p>
        <form
          action={sendAction}
          onSubmit={() => {
            if (process.env.NODE_ENV === "development") {
              devAccessWindow.current?.close();
              devAccessWindow.current = window.open("about:blank", "_blank");
              setDevPopupBlocked(false);
            }
          }}
        >
          <input name="token" type="hidden" value={state.token} />
          <input name="email" type="hidden" value={state.email} />
          <input name="phone" type="hidden" value={state.phone} />
          <div className="contact-check-link-actions">
            <button disabled={sendPending} type="submit">
              {sendPending ? "Sending..." : "Yes, email me the link"}
            </button>
            <button
              className="contact-check-secondary-button"
              disabled={sendPending}
              onClick={() => setConsentCancelled(true)}
              type="button"
            >
              Not now
            </button>
          </div>
          {emailState.status === "error" && (
            <p className="contact-form-error" role="alert">{emailState.message}</p>
          )}
        </form>
      </section>
    );
  }

  return (
    <form
      action={formAction}
      className="contact-check-form"
      onSubmit={() => setConsentCancelled(false)}
    >
      <input name="token" type="hidden" value={token} />
      <label>
        Email address (optional)
        <input
          autoComplete="email"
          maxLength={254}
          name="email"
          placeholder="you@example.com"
          type="email"
        />
      </label>
      <label>
        Phone number (optional)
        <input
          autoComplete="tel"
          maxLength={40}
          name="phone"
          placeholder="(555) 123-4567"
          type="tel"
        />
      </label>
      <p className="contact-check-note">Enter one or both. Either can match.</p>
      <button disabled={isPending} type="submit">
        {isPending ? "Checking..." : "Check"}
      </button>
      {state.status === "error" && (
        <p className="contact-form-error" role="alert">{state.message}</p>
      )}
      {state.status === "not-found" && (
        <p className="contact-check-note" role="status">{state.message}</p>
      )}
    </form>
  );
}
