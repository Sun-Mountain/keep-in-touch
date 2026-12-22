CREATE TABLE "ContactCheckLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactCheckLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContactCheckLink_userId_key"
ON "ContactCheckLink"("userId");

CREATE UNIQUE INDEX "ContactCheckLink_tokenHash_key"
ON "ContactCheckLink"("tokenHash");

ALTER TABLE "ContactCheckLink"
ADD CONSTRAINT "ContactCheckLink_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
