"use client";

import { useActionState } from "react";
import {
  type ContactCheckVerificationState,
  verifyContactCheckCode,
} from "@/lib/contact-check-actions";

const initialState: ContactCheckVerificationState = { status: "idle" };

export function ContactCheckVerificationForm({ token }: { token: string }) {
  const [state, formAction, isPending] = useActionState(
    verifyContactCheckCode,
    initialState,
  );

  return (
    <form action={formAction} className="contact-check-form">
      <input name="token" type="hidden" value={token} />
      <label>
        6-digit verification code
        <input
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          name="code"
          pattern="[0-9]{6}"
          required
        />
      </label>
      <button disabled={isPending} type="submit">
        {isPending ? "Verifying..." : "View contact information"}
      </button>
      {state.status === "error" && (
        <p className="contact-form-error" role="alert">{state.message}</p>
      )}
    </form>
  );
}
