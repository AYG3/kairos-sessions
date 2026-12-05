BEGIN;
ALTER TABLE "Membership" ADD COLUMN "availabilitySetupComplete" boolean NOT NULL DEFAULT false;
UPDATE "Membership" SET "availabilitySetupComplete" = true;
ALTER TABLE "NotificationJob" ADD COLUMN "providerId" text UNIQUE,
  ADD COLUMN "submissionStartedAt" timestamptz(3);
ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_status_check",
  ADD CHECK (status IN ('queued','leased','paused','captured','accepted','delivered','bounced','review','superseded','dead'));
ALTER TABLE "NotificationJob" DROP CONSTRAINT "NotificationJob_kind_check",
  ADD CHECK (kind IN ('confirmation','reminder_24h','reminder_1h','moved','cancelled','meeting_link'));
UPDATE "NotificationJob" SET status = 'paused', lease = NULL, "leaseUntil" = NULL WHERE status IN ('queued','leased');
INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt",status)
  SELECT b.id,'confirmation',t.start,now(),'paused' FROM "Booking" b JOIN "TimeBlock" t ON t.id = b."blockId"
  WHERE b.state = 'CONFIRMED' AND t.start > now() AND NOT EXISTS (
    SELECT 1 FROM "NotificationJob" j WHERE j."bookingId" = b.id AND j."sessionStart" = t.start AND j.kind = 'confirmation'
  );

CREATE TABLE "GoogleCalendarConnection" (
  "userId" text PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE,
  "refreshToken" text NOT NULL
);
CREATE TABLE "GoogleCalendarEvent" (
  "blockId" uuid PRIMARY KEY REFERENCES "TimeBlock"(id),
  "eventAnchor" uuid,
  "revision" integer NOT NULL DEFAULT 1,
  "syncedRevision" integer NOT NULL DEFAULT 0,
  "dueAt" timestamptz(3) NOT NULL DEFAULT now(),
  "leaseUntil" timestamptz(3),
  attempts integer NOT NULL DEFAULT 0,
  "meetUrl" text,
  error text
);
CREATE INDEX ON "GoogleCalendarEvent" ("dueAt") WHERE revision <> "syncedRevision";
ALTER TABLE "GoogleCalendarConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoogleCalendarEvent" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION queue_calendar_block(block uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO "GoogleCalendarEvent" ("blockId")
    SELECT t.id FROM "TimeBlock" t JOIN "GoogleCalendarConnection" c ON c."userId" = t."userId"
    WHERE t.id = block
  ON CONFLICT ("blockId") DO UPDATE SET revision = "GoogleCalendarEvent".revision + 1,
    "dueAt" = now(), attempts = 0, error = NULL;
$$;
CREATE FUNCTION queue_group_calendar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.capacity > 1 THEN PERFORM queue_calendar_block(NEW.id); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_calendar_outbox AFTER INSERT ON "TimeBlock"
FOR EACH ROW EXECUTE FUNCTION queue_group_calendar();

CREATE OR REPLACE FUNCTION schedule_booking_messages() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE starts timestamptz;
DECLARE message_kind text := 'confirmation';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state = NEW.state AND OLD."blockId" = NEW."blockId" THEN RETURN NEW; END IF;
    UPDATE "NotificationJob" j SET status = CASE WHEN EXISTS
      (SELECT 1 FROM "NotificationCapture" c WHERE c."jobId" = j.id) THEN 'captured' ELSE 'superseded' END,
      lease = NULL, "leaseUntil" = NULL WHERE "bookingId" = NEW.id AND status IN ('queued','leased','paused');
    IF OLD.state = 'CONFIRMED' THEN
      IF NEW.state = 'CONFIRMED' AND OLD."blockId" <> NEW."blockId" AND
          EXISTS (SELECT 1 FROM "TimeBlock" WHERE id = OLD."blockId" AND capacity = 1) THEN
        UPDATE "GoogleCalendarEvent" SET "eventAnchor" = coalesce("eventAnchor", OLD."blockId"),
          "blockId" = NEW."blockId", "meetUrl" = NULL WHERE "blockId" = OLD."blockId";
      ELSE
        PERFORM queue_calendar_block(OLD."blockId");
      END IF;
      message_kind := CASE WHEN NEW.state = 'CANCELLED' THEN 'cancelled' ELSE 'moved' END;
    END IF;
  END IF;
  IF NEW.state = 'CONFIRMED' OR message_kind = 'cancelled' THEN
    SELECT start INTO STRICT starts FROM "TimeBlock" WHERE id = NEW."blockId";
    IF NEW.state = 'CONFIRMED' THEN
      PERFORM queue_calendar_block(NEW."blockId");
      INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt")
        SELECT NEW.id, kind, starts, due FROM (VALUES
          ('reminder_24h', starts - interval '24 hours'), ('reminder_1h', starts - interval '1 hour')) AS schedule(kind,due)
        WHERE due >= now();
    END IF;
    IF starts > now() THEN
      INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt")
        VALUES (NEW.id,message_kind,starts,now());
    END IF;
  END IF;
  RETURN NEW;
END $$;
COMMIT;
