import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import {
  createGoogleOAuthConfig,
  decryptGoogleOAuthClientSecret,
  getGoogleOAuthConfig,
  getGoogleOAuthRedirectUri,
  type GoogleOAuthConfig,
} from "@/lib/gmail";

export type UserGoogleOAuthConfig = {
  config: GoogleOAuthConfig;
  version: string;
};

export async function getGoogleOAuthConfigForUser(
  userId: string,
): Promise<UserGoogleOAuthConfig | null> {
  const savedConfig = await db.gmailOAuthConfig.findUnique({
    where: { userId },
    select: { clientId: true, encryptedClientSecret: true },
  });
  if (savedConfig) {
    const config = createGoogleOAuthConfig(
      savedConfig.clientId,
      decryptGoogleOAuthClientSecret(savedConfig.encryptedClientSecret),
      getGoogleOAuthRedirectUri(),
    );
    const fingerprint = createHash("sha256")
      .update(savedConfig.clientId)
      .update(savedConfig.encryptedClientSecret)
      .digest("hex");
    return { config, version: `user:${fingerprint}` };
  }

  const config = getGoogleOAuthConfig();
  return config
    ? {
        config,
        version: `server:${config.clientId}:${config.redirectUri}`,
      }
    : null;
}
