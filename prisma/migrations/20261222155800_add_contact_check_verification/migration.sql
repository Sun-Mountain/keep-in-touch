CREATE TABLE "ContactCheckChallenge" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactCheckChallenge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContactCheckGrant" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactCheckGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContactCheckChallenge_tokenHash_key"
ON "ContactCheckChallenge"("tokenHash");

CREATE INDEX "ContactCheckChallenge_contactId_createdAt_idx"
ON "ContactCheckChallenge"("contactId", "createdAt");

CREATE UNIQUE INDEX "ContactCheckGrant_tokenHash_key"
ON "ContactCheckGrant"("tokenHash");

CREATE INDEX "ContactCheckGrant_linkId_idx"
ON "ContactCheckGrant"("linkId");

CREATE INDEX "ContactCheckGrant_contactId_idx"
ON "ContactCheckGrant"("contactId");

ALTER TABLE "ContactCheckChallenge"
ADD CONSTRAINT "ContactCheckChallenge_linkId_fkey"
FOREIGN KEY ("linkId") REFERENCES "ContactCheckLink"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContactCheckChallenge"
ADD CONSTRAINT "ContactCheckChallenge_contactId_fkey"
FOREIGN KEY ("contactId") REFERENCES "Contact"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContactCheckGrant"
ADD CONSTRAINT "ContactCheckGrant_linkId_fkey"
FOREIGN KEY ("linkId") REFERENCES "ContactCheckLink"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContactCheckGrant"
ADD CONSTRAINT "ContactCheckGrant_contactId_fkey"
FOREIGN KEY ("contactId") REFERENCES "Contact"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
