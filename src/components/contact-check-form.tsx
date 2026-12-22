"use client";

import { useActionState } from "react";
import {
  checkContactLink,
  type ContactCheckState,
} from "@/lib/contact-check-actions";

const initialState: ContactCheckState = { status: "idle" };

export function ContactCheckForm({ token }: { token: string }) {
  const [state, formAction, isPending] = useActionState(
    checkContactLink,
    initialState,
  );

  return (
    <form action={formAction} className="contact-check-form">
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
      {state.status === "found" && (
        <p className="contact-update-success" role="status">
          You’re in their contacts.
        </p>
      )}
      {state.status === "not-found" && (
        <p className="contact-check-note" role="status">
          We couldn’t find a matching email address or phone number.
        </p>
      )}
    </form>
  );
}
