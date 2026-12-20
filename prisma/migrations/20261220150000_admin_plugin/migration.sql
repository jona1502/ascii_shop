-- Better Auth admin plugin: ban state on the user, impersonation marker on
-- the session. Additive only, existing rows get banned = false.
ALTER TABLE "User" ADD COLUMN "banned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "banReason" TEXT,
ADD COLUMN "banExpires" TIMESTAMP(3);

ALTER TABLE "Session" ADD COLUMN "impersonatedBy" TEXT;
