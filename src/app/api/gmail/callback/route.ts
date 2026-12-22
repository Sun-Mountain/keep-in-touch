import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  decryptGmailRefreshToken,
  encryptGmailRefreshToken,
  exchangeGoogleAuthorizationCode,
  GmailOAuthError,
} from "@/lib/gmail";
import { getGoogleOAuthConfigForUser } from "@/lib/gmail-settings";

const STATE_COOKIE = "gmail_oauth_state";

function settingsRedirect(status: string) {
  const appUrl = process.env.BETTER_AUTH_URL;
  if (!appUrl) throw new Error("BETTER_AUTH_URL must be set.");
  const url = new URL("/dashboard/settings", appUrl);
  url.searchParams.set("gmail", status);
  return Response.redirect(url, 303);
}

function parseOAuthStateCookie(value: string) {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    );
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("state" in parsed) ||
      typeof parsed.state !== "string" ||
      !("userId" in parsed) ||
      typeof parsed.userId !== "string" ||
      !("configVersion" in parsed) ||
      typeof parsed.configVersion !== "string"
    ) {
      return null;
    }
    return {
      state: parsed.state,
      userId: parsed.userId,
      configVersion: parsed.configVersion,
    };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const storedState = cookieStore.get(STATE_COOKIE)?.value ?? "";
  cookieStore.delete(STATE_COOKIE);
  const oauthState = parseOAuthStateCookie(storedState);

  const query = new URL(request.url).searchParams;
  if (query.has("error")) return settingsRedirect("cancelled");

  const state = query.get("state") ?? "";
  const code = query.get("code") ?? "";
  if (
    !oauthState ||
    !state ||
    state !== oauthState.state ||
    !oauthState.userId ||
    !code
  ) {
    return settingsRedirect("invalid_state");
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.id !== oauthState.userId) {
    return settingsRedirect("session_expired");
  }

  try {
    const oauthSettings = await getGoogleOAuthConfigForUser(session.user.id);
    if (!oauthSettings) return settingsRedirect("not_configured");
    if (oauthSettings.version !== oauthState.configVersion) {
      return settingsRedirect("invalid_state");
    }

    const authorization = await exchangeGoogleAuthorizationCode(
      oauthSettings.config,
      code,
    );
    const existing = await db.gmailConnection.findUnique({
      where: { userId: session.user.id },
    });
    const existingRefreshToken =
      existing?.email.toLowerCase() === authorization.email.toLowerCase()
        ? decryptGmailRefreshToken(existing.encryptedRefreshToken)
        : null;
    const refreshToken = authorization.refreshToken ?? existingRefreshToken;
    if (!refreshToken) {
      return settingsRedirect("refresh_token_missing");
    }

    await db.gmailConnection.upsert({
      where: { userId: session.user.id },
      update: {
        email: authorization.email,
        encryptedRefreshToken: encryptGmailRefreshToken(refreshToken),
      },
      create: {
        userId: session.user.id,
        email: authorization.email,
        encryptedRefreshToken: encryptGmailRefreshToken(refreshToken),
      },
    });
    return settingsRedirect("connected");
  } catch (error) {
    if (!(error instanceof GmailOAuthError)) throw error;
    console.error("Gmail authorization callback failed.", error);
    return settingsRedirect("error");
  }
}
