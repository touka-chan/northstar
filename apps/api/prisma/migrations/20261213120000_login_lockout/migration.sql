-- Per-account login lockout state. Additive only: existing rows keep their
-- data, get a zero failed-attempt counter and no active lock.
ALTER TABLE "User" ADD COLUMN "failedLoginCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "lockedUntil" TIMESTAMP(3);
