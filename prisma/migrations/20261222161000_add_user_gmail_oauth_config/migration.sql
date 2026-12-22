CREATE TABLE "GmailOAuthConfig" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "encryptedClientSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GmailOAuthConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GmailOAuthConfig_userId_key"
ON "GmailOAuthConfig"("userId");

ALTER TABLE "GmailOAuthConfig"
ADD CONSTRAINT "GmailOAuthConfig_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
