"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  clearGmailOAuthSettings,
  connectProton,
  disconnectGmail,
  disconnectProton,
  saveGmailOAuthSettings,
  type GmailOAuthSettingsState,
  type ProtonConnectionState,
} from "@/components/outreach-actions";

const initialProtonConnectionState: ProtonConnectionState = { status: "idle" };
const initialGmailOAuthSettingsState: GmailOAuthSettingsState = {
  status: "idle",
};

function ProtonConnectionForm() {
  const [connectionState, connectAction, connectPending] = useActionState(
    connectProton,
    initialProtonConnectionState,
  );

  return (
    <>
      <form action={connectAction}>
        <label className="outreach-field">
          Proton custom-domain email address
          <input
            autoComplete="email"
            maxLength={254}
            name="protonEmail"
            required
            type="email"
          />
        </label>
        <label className="outreach-field">
          Proton SMTP token
          <input
            autoComplete="new-password"
            maxLength={4_096}
            name="smtpToken"
            required
            type="password"
          />
        </label>
        <button disabled={connectPending} type="submit">
          {connectPending ? "Verifying..." : "Connect Proton SMTP"}
        </button>
      </form>
      {connectionState.status === "error" && (
        <p className="outreach-error" role="alert">{connectionState.message}</p>
      )}
      {connectionState.status === "connected" && (
        <p className="outreach-status" role="status">{connectionState.message}</p>
      )}
      <p className="outreach-muted">
        Proton SMTP requires a paid plan with a custom-domain address and SMTP
        token. SMTP-submitted messages are not end-to-end encrypted.
      </p>
    </>
  );
}

function GmailOAuthSettingsForm({
  configuredByUser,
  redirectUri,
}: {
  configuredByUser: boolean;
  redirectUri: string;
}) {
  const [settingsState, saveAction, savePending] = useActionState(
    saveGmailOAuthSettings,
    initialGmailOAuthSettingsState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (settingsState.status === "saved") formRef.current?.reset();
  }, [settingsState.status]);

  return (
    <>
      {configuredByUser && (
        <p className="outreach-muted">
          Your Google OAuth app is configured. Updating or removing it
          disconnects the current Gmail account; reconnect after making
          changes.
        </p>
      )}
      <p className="outreach-muted">
        Create a Google OAuth web client, enable the Gmail API, and configure
        its consent screen before saving these credentials. The client secret is
        encrypted before it is stored.
      </p>
      <p className="outreach-muted">
        Add this authorized redirect URI to your Google OAuth web client:
        <br />
        <code>{redirectUri || "Set BETTER_AUTH_URL on the server first."}</code>
      </p>
      <form action={saveAction} ref={formRef}>
        <label className="outreach-field">
          Google OAuth client ID
          <input
            autoComplete="off"
            maxLength={512}
            name="googleClientId"
            required
          />
        </label>
        <label className="outreach-field">
          Google OAuth client secret
          <input
            autoComplete="new-password"
            maxLength={4_096}
            name="googleClientSecret"
            required
            type="password"
          />
        </label>
        <button disabled={savePending} type="submit">
          {savePending ? "Saving..." : "Save Google OAuth settings"}
        </button>
      </form>
      {settingsState.status === "error" && (
        <p className="outreach-error" role="alert">{settingsState.message}</p>
      )}
      {settingsState.status === "saved" && (
        <p className="outreach-status" role="status">{settingsState.message}</p>
      )}
      {configuredByUser && (
        <form action={clearGmailOAuthSettings}>
          <button className="outreach-link-button" type="submit">
            Remove my Google OAuth settings
          </button>
        </form>
      )}
    </>
  );
}

export function EmailProviderSettings({
  gmailEmail,
  protonEmail,
  gmailOAuthConfigured,
  gmailOAuthConfiguredByUser,
  googleRedirectUri,
  gmailNotice,
}: {
  gmailEmail: string | null;
  protonEmail: string | null;
  gmailOAuthConfigured: boolean;
  gmailOAuthConfiguredByUser: boolean;
  googleRedirectUri: string;
  gmailNotice: string | null;
}) {
  return (
    <section className="settings-card" aria-labelledby="email-settings-title">
      <p className="eyebrow">Email</p>
      <h2 id="email-settings-title">Email accounts</h2>
      <p>
        Connect an account to send separate, personalized messages from the
        Email and text page.
      </p>
      {gmailNotice && (
        <p className="outreach-status" role="status">{gmailNotice}</p>
      )}

      <div className="settings-provider">
        <h3>Gmail</h3>
        <details open={!gmailOAuthConfiguredByUser}>
          <summary>
            {gmailOAuthConfiguredByUser
              ? "Update my Google OAuth app"
              : "Configure my Google OAuth app"}
          </summary>
          <GmailOAuthSettingsForm
            configuredByUser={gmailOAuthConfiguredByUser}
            redirectUri={googleRedirectUri}
          />
        </details>
        {gmailEmail ? (
          <>
            <p>Connected account: <strong>{gmailEmail}</strong></p>
            {!gmailOAuthConfigured && (
              <p className="outreach-error">
                Gmail sending is unavailable until Google OAuth is configured
                for this account or the app.
              </p>
            )}
            <div className="outreach-actions">
              {gmailOAuthConfigured && <a href="/api/gmail/connect">Reconnect Gmail</a>}
              <form action={disconnectGmail}>
                <button className="outreach-link-button" type="submit">
                  Disconnect Gmail
                </button>
              </form>
            </div>
          </>
        ) : gmailOAuthConfigured ? (
          <p>
            <a href="/api/gmail/connect">Connect Gmail</a> to this account.
          </p>
        ) : (
          <p className="outreach-muted">
            Save your Google OAuth app settings above, or ask the app
            administrator to configure a shared OAuth app.
          </p>
        )}
      </div>

      <div className="settings-provider">
        <h3>Proton Mail</h3>
        {protonEmail && (
          <>
            <p>Connected account: <strong>{protonEmail}</strong></p>
            <form action={disconnectProton}>
              <button className="outreach-link-button" type="submit">
                Disconnect Proton SMTP
              </button>
            </form>
          </>
        )}
        <details open={!protonEmail}>
          <summary>
            {protonEmail ? "Update Proton SMTP settings" : "Connect Proton SMTP"}
          </summary>
          <ProtonConnectionForm />
        </details>
      </div>
    </section>
  );
}
