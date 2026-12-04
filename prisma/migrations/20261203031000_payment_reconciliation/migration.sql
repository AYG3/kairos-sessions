ALTER TABLE "Payment" ADD COLUMN "lastCheckedAt" TIMESTAMPTZ(3);
CREATE INDEX pending_payment_checks ON "Payment" ("lastCheckedAt" NULLS FIRST, "createdAt")
  WHERE "state" = 'PENDING';
