-- CreateEnum
CREATE TYPE "PaymentState" AS ENUM ('PENDING', 'PAID', 'REVIEW');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "testSubaccount" TEXT;

-- CreateTable
CREATE TABLE "Payment" (
    "reference" TEXT NOT NULL,
    "bookingId" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "subaccount" TEXT NOT NULL,
    "checkoutUrl" TEXT,
    "state" "PaymentState" NOT NULL DEFAULT 'PENDING',
    "reviewReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMPTZ(3),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "RefundObligation" (
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefundObligation_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "PaymentNotice" (
    "digest" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PaymentNotice_pkey" PRIMARY KEY ("digest")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_bookingId_key" ON "Payment"("bookingId");

-- CreateIndex
CREATE INDEX "Payment_state_createdAt_idx" ON "Payment"("state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_bookingId_orgId_key" ON "Payment"("bookingId", "orgId");

-- CreateIndex
CREATE INDEX "PaymentNotice_reference_idx" ON "PaymentNotice"("reference");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bookingId_orgId_fkey" FOREIGN KEY ("bookingId", "orgId") REFERENCES "Booking"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundObligation" ADD CONSTRAINT "RefundObligation_reference_fkey" FOREIGN KEY ("reference") REFERENCES "Payment"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Payment" ADD CHECK ("amount" > 0 AND "currency" = 'NGN');
ALTER TABLE "RefundObligation" ADD CHECK ("amount" > 0);
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RefundObligation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaymentNotice" ENABLE ROW LEVEL SECURITY;
