import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";

export const calendarScope = "https://www.googleapis.com/auth/calendar.events.owned";

export function googleIdentityConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function calendarConfigured() {
  return googleIdentityConfigured() && /^[a-f0-9]{64}$/i.test(process.env.GOOGLE_CALENDAR_KEY ?? "") && !!process.env.BETTER_AUTH_URL;
}

function key() {
  if (!calendarConfigured()) throw new Error("Google Calendar is not configured.");
  return Buffer.from(process.env.GOOGLE_CALENDAR_KEY!, "hex");
}

export function seal(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

export function unseal(value: string) {
  const raw = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

export function calendarRedirect() {
  return new URL("/api/studio/google-calendar/callback", process.env.BETTER_AUTH_URL).href;
}

export async function googleToken(parameters: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ ...parameters, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET! }) });
  if (!response.ok) throw new Error(response.status === 400 ? "Reconnect Google Calendar" : "Google token request failed");
  return response.json();
}

const events = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const eventId = (id: string) => "kairos" + createHash("sha256").update(id).digest("hex");

export async function drainCalendar() {
  const database = db();
  const claims = await database.$queryRaw<{ blockId: string; revision: number; attempts: number; leaseUntil: Date }[]>`
    WITH due AS (
      SELECT e."blockId" FROM "GoogleCalendarEvent" e JOIN "TimeBlock" t ON t.id = e."blockId"
      JOIN "GoogleCalendarConnection" c ON c."userId" = t."userId"
      WHERE e.revision <> e."syncedRevision" AND e."dueAt" <= now()
        AND (e."leaseUntil" IS NULL OR e."leaseUntil" <= now())
      ORDER BY e."dueAt" LIMIT 5 FOR UPDATE OF e SKIP LOCKED
    )
    UPDATE "GoogleCalendarEvent" e SET "leaseUntil" = date_trunc('milliseconds', now() + interval '2 minutes'),
      attempts = e.attempts + 1 FROM due WHERE e."blockId" = due."blockId"
    RETURNING e."blockId", e.revision, e.attempts, e."leaseUntil"`;
  await Promise.all(claims.map(async claim => {
    const where = { blockId: claim.blockId, revision: claim.revision, leaseUntil: claim.leaseUntil };
    try {
      const block = await database.timeBlock.findUniqueOrThrow({ where: { id: claim.blockId },
        include: { offer: true, googleEvent: true, bookings: { where: { state: "CONFIRMED" }, select: { id: true } } } });
      const connection = await database.googleCalendarConnection.findUniqueOrThrow({ where: { userId: block.userId } });
      const { access_token } = await googleToken({ grant_type: "refresh_token", refresh_token: unseal(connection.refreshToken) });
      const id = eventId(block.googleEvent?.eventAnchor ?? block.id);
      const active = !block.releasedAt && (block.capacity > 1 || block.bookings.length > 0);
      const request = (path: string, method: string, body?: object) => fetch(events + path, { method, signal: AbortSignal.timeout(5000),
        headers: { Authorization: "Bearer " + access_token, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
      if (!active) {
        const response = await request("/" + id, "DELETE");
        if (!response.ok && ![404, 410].includes(response.status)) throw new Error("Calendar cancellation failed");
        await database.googleCalendarEvent.updateMany({ where, data: { syncedRevision: claim.revision, meetUrl: null, leaseUntil: null, error: null } });
        return;
      }
      const timing = { start: { dateTime: block.start.toISOString() },
        end: { dateTime: new Date(+block.start + block.offer.duration * 60000).toISOString() } };
      let response = await request("/" + id, "GET");
      if (response.status === 404) {
        response = await request("?conferenceDataVersion=1", "POST", { id, summary: block.offer.title,
          ...timing,
          conferenceData: { createRequest: { requestId: id, conferenceSolutionKey: { type: "hangoutsMeet" } } } });
        if (response.status === 409) response = await request("/" + id, "GET");
      }
      if (!response.ok) throw new Error("Calendar event could not be created");
      let event = await response.json();
      if (Date.parse(event.start?.dateTime) !== +block.start) {
        const updated = await request("/" + id + "?conferenceDataVersion=1", "PATCH", timing);
        if (!updated.ok) throw new Error("Calendar event could not be moved");
        event = await updated.json();
      }
      const meetUrl = typeof event.hangoutLink === "string" && /^https:\/\/meet\.google\.com\//.test(event.hangoutLink) ? event.hangoutLink : null;
      if (!meetUrl) throw new Error("Meet link is still unavailable");
      await database.$transaction(async tx => {
        const updated = await tx.googleCalendarEvent.updateMany({ where, data: { meetUrl, syncedRevision: claim.revision, leaseUntil: null, error: null } });
        if (!updated.count) return;
        await tx.$executeRaw`
          INSERT INTO "NotificationJob" ("bookingId",kind,"sessionStart","dueAt")
          SELECT b.id,'meeting_link',t.start,now() FROM "Booking" b JOIN "TimeBlock" t ON t.id = b."blockId"
          WHERE t.id = ${block.id}::uuid AND b.state = 'CONFIRMED' AND t.start > now()
          AND EXISTS (SELECT 1 FROM "NotificationJob" j WHERE j."bookingId"=b.id AND j."sessionStart"=t.start
            AND j.kind IN ('confirmation','moved') AND (j."submissionStartedAt" IS NOT NULL OR j.status='captured'))
          AND NOT EXISTS (SELECT 1 FROM "NotificationJob" j WHERE j."bookingId"=b.id AND j."sessionStart"=t.start AND j.kind='meeting_link')`;
      });
    } catch (error) {
      const reconnect = error instanceof Error && error.message === "Reconnect Google Calendar";
      await database.googleCalendarEvent.updateMany({ where, data: { leaseUntil: null,
        error: reconnect ? "Reconnect Google Calendar" : claim.attempts >= 5 ? "Calendar sync failed" : null,
        dueAt: new Date(Date.now() + (reconnect || claim.attempts >= 5 ? 3600000 : 60000)) } });
    } finally {
      await database.googleCalendarEvent.updateMany({ where: { blockId: claim.blockId, leaseUntil: claim.leaseUntil }, data: { leaseUntil: null } });
    }
  }));
  return { claimed: claims.length };
}
