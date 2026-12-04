BEGIN;
CREATE TABLE "NotificationJob" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "bookingId" uuid NOT NULL REFERENCES "Booking"(id),
  kind text NOT NULL CHECK (kind IN ('confirmation','reminder_24h','reminder_1h')),
  "sessionStart" timestamptz(3) NOT NULL,
  "dueAt" timestamptz(3) NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','leased','captured','superseded','dead')),
  attempts integer NOT NULL DEFAULT 0,
  lease uuid,
  "leaseUntil" timestamptz(3)
);
CREATE INDEX "NotificationJob_status_dueAt_idx" ON "NotificationJob"(status,"dueAt");
CREATE INDEX "NotificationJob_bookingId_idx" ON "NotificationJob"("bookingId");
CREATE TABLE "NotificationCapture" (
  "jobId" uuid PRIMARY KEY REFERENCES "NotificationJob"(id),
  text text NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
ALTER TABLE "NotificationJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationCapture" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION schedule_booking_messages() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE starts timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state = NEW.state AND OLD."blockId" = NEW."blockId" THEN RETURN NEW; END IF;
    UPDATE "NotificationJob" j SET status = CASE WHEN EXISTS
      (SELECT 1 FROM "NotificationCapture" c WHERE c."jobId" = j.id) THEN 'captured' ELSE 'superseded' END,
      lease = NULL, "leaseUntil" = NULL WHERE "bookingId" = NEW.id AND status IN ('queued','leased');
  END IF;
  IF NEW.state = 'CONFIRMED' THEN
    SELECT start INTO STRICT starts FROM "TimeBlock" WHERE id = NEW."blockId";
    INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt")
      SELECT NEW.id, kind, starts, due FROM (VALUES ('confirmation', now()),
        ('reminder_24h', starts - interval '24 hours'), ('reminder_1h', starts - interval '1 hour')) AS schedule(kind,due)
      WHERE starts > now() AND due >= now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER booking_message_outbox AFTER INSERT OR UPDATE OF state,"blockId" ON "Booking"
FOR EACH ROW EXECUTE FUNCTION schedule_booking_messages();

-- Existing confirmed learners receive only reminders still ahead of them.
INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt")
SELECT b.id, schedule.kind, t.start, t.start - schedule.lead
FROM "Booking" b JOIN "TimeBlock" t ON t.id = b."blockId"
CROSS JOIN (VALUES ('reminder_24h', interval '24 hours'), ('reminder_1h', interval '1 hour')) AS schedule(kind,lead)
WHERE b.state = 'CONFIRMED' AND t.start - schedule.lead >= now();
COMMIT;
