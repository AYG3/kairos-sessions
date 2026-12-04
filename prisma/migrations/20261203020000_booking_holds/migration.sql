-- CreateEnum
CREATE TYPE "BookingState" AS ENUM ('HELD', 'CONFIRMED', 'EXPIRED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "capacity" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "TimeBlock" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "offerId" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "busyStart" TIMESTAMPTZ(3) NOT NULL,
    "busyEnd" TIMESTAMPTZ(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "taken" INTEGER NOT NULL DEFAULT 0,
    "releasedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TimeBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "keyHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "manual" BOOLEAN NOT NULL,
    "state" "BookingState" NOT NULL,
    "expiresAt" TIMESTAMPTZ(3),

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingEvent" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "state" "BookingState" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimeBlock_offerId_start_idx" ON "TimeBlock"("offerId", "start");

-- CreateIndex
CREATE UNIQUE INDEX "TimeBlock_id_orgId_key" ON "TimeBlock"("id", "orgId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_keyHash_key" ON "Booking"("keyHash");

-- CreateIndex
CREATE INDEX "Booking_blockId_state_idx" ON "Booking"("blockId", "state");

-- CreateIndex
CREATE INDEX "Booking_state_expiresAt_idx" ON "Booking"("state", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_id_orgId_key" ON "Booking"("id", "orgId");

-- CreateIndex
CREATE INDEX "BookingEvent_bookingId_createdAt_idx" ON "BookingEvent"("bookingId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_id_orgId_userId_key" ON "Offer"("id", "orgId", "userId");

-- AddForeignKey
ALTER TABLE "TimeBlock" ADD CONSTRAINT "TimeBlock_offerId_orgId_userId_fkey" FOREIGN KEY ("offerId", "orgId", "userId") REFERENCES "Offer"("id", "orgId", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_blockId_orgId_fkey" FOREIGN KEY ("blockId", "orgId") REFERENCES "TimeBlock"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingEvent" ADD CONSTRAINT "BookingEvent_bookingId_orgId_fkey" FOREIGN KEY ("bookingId", "orgId") REFERENCES "Booking"("id", "orgId") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "TimeBlock" ADD CONSTRAINT mentor_time_exclusion
  EXCLUDE USING gist ("userId" WITH =, tstzrange("busyStart", "busyEnd", '[)') WITH &&)
  WHERE ("releasedAt" IS NULL);
ALTER TABLE "TimeBlock" ADD CHECK ("busyStart" <= "start" AND "start" < "busyEnd"),
  ADD CHECK ("capacity" >= 1 AND "taken" BETWEEN 0 AND "capacity");
ALTER TABLE "Offer" ADD CHECK ("capacity" BETWEEN 1 AND 200);
ALTER TABLE "Booking" ADD CHECK ("state" <> 'HELD' OR "expiresAt" IS NOT NULL);
ALTER TABLE "TimeBlock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Booking" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BookingEvent" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION prevent_booking_event_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Booking events are append-only';
END;
$$;
CREATE TRIGGER immutable_booking_events BEFORE UPDATE OR DELETE ON "BookingEvent"
FOR EACH ROW EXECUTE FUNCTION prevent_booking_event_edit();
