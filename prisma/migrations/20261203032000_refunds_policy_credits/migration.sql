-- CreateEnum
CREATE TYPE "RefundState" AS ENUM ('REQUESTED', 'SUBMITTING', 'PENDING', 'SETTLED', 'FAILED', 'REVIEW');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "moves" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "policy" JSONB NOT NULL DEFAULT '{"fullHours":24,"partialHours":2,"partialPercent":50,"moveHours":24,"maxMoves":1}';

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "bundlePrice" INTEGER,
ADD COLUMN     "bundleSize" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "units" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "RefundObligation" ADD COLUMN     "checkedAt" TIMESTAMPTZ(3),
ADD COLUMN     "providerId" TEXT,
ADD COLUMN     "state" "RefundState" NOT NULL DEFAULT 'REQUESTED';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "policy" JSONB NOT NULL DEFAULT '{"fullHours":24,"partialHours":2,"partialPercent":50,"moveHours":24,"maxMoves":1}';

-- CreateTable
CREATE TABLE "CreditWallet" (
    "reference" TEXT NOT NULL,
    "balance" INTEGER NOT NULL,

    CONSTRAINT "CreditWallet_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "CreditEntry" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "bookingId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyAudit" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PolicyAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CreditEntry_reference_idx" ON "CreditEntry"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "CreditEntry_bookingId_kind_key" ON "CreditEntry"("bookingId", "kind");

-- CreateIndex
CREATE INDEX "PolicyAudit_orgId_createdAt_idx" ON "PolicyAudit"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefundObligation_providerId_key" ON "RefundObligation"("providerId");

-- AddForeignKey
ALTER TABLE "CreditWallet" ADD CONSTRAINT "CreditWallet_reference_fkey" FOREIGN KEY ("reference") REFERENCES "Payment"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_reference_fkey" FOREIGN KEY ("reference") REFERENCES "CreditWallet"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyAudit" ADD CONSTRAINT "PolicyAudit_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Offer" ADD CHECK (("bundleSize" = 1 AND "bundlePrice" IS NULL) OR ("bundleSize" BETWEEN 2 AND 100 AND "bundlePrice" > 0 AND "bundlePrice" IS NOT NULL));
ALTER TABLE "Payment" ADD CHECK ("units" BETWEEN 1 AND 100);
ALTER TABLE "CreditWallet" ADD CHECK ("balance" >= 0);
ALTER TABLE "CreditEntry" ADD CHECK ((kind = 'PURCHASE' AND delta > 1) OR (kind = 'REDEEM' AND delta = -1) OR (kind = 'REVERSE' AND delta = 1));
ALTER TABLE "CreditWallet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CreditEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PolicyAudit" ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER immutable_credit_entries BEFORE UPDATE OR DELETE ON "CreditEntry"
FOR EACH ROW EXECUTE FUNCTION prevent_booking_event_edit();
CREATE TRIGGER immutable_policy_audit BEFORE UPDATE OR DELETE ON "PolicyAudit"
FOR EACH ROW EXECUTE FUNCTION prevent_booking_event_edit();
