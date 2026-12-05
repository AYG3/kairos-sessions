ALTER TABLE "organizations" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'NGN' CHECK ("currency" IN ('NGN', 'USD'));
ALTER TABLE "Offer" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'NGN' CHECK ("currency" IN ('NGN', 'USD'));
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_check",
  ADD CHECK ("amount" > 0 AND "currency" IN ('NGN', 'USD'));
