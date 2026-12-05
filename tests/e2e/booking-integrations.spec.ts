import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { db } from "../../src/server/db";
import { drainCalendar, seal } from "../../src/server/google-calendar";
import { drainNotifications } from "../../src/server/notifications/queue";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires disposable PostgreSQL");

test("a confirmed manual booking gets one Calendar event and one Brevo confirmation", async ({ request }) => {
  process.env.GOOGLE_CLIENT_ID = "fixture";
  process.env.GOOGLE_CLIENT_SECRET = "fixture";
  process.env.GOOGLE_CALENDAR_KEY = "0a".repeat(32);
  process.env.BETTER_AUTH_URL = "http://localhost:3100";
  process.env.BREVO_API_KEY = "fixture";
  process.env.BREVO_FROM_EMAIL = "booking@example.com";
  const database = db();
  const userId = randomUUID();
  await database.user.create({ data: { id: userId, name: "Mentor", email: userId + "@example.com" } });
  const org = await database.organization.create({ data: { name: "Test", slug: randomUUID(),
    memberships: { create: { userId, role: "OWNER", mentor: { create: { displayName: "Mentor" } } } } } });
  await database.googleCalendarConnection.create({ data: { userId, refreshToken: seal("fixture") } });
  const offer = await database.offer.create({ data: { orgId: org.id, userId, title: "Portfolio review",
    priceMinor: 0, duration: 30, buffer: 0, notice: 0, horizon: 30 } });
  async function block(days: number) {
    const start = new Date(Date.now() + days * 86400000);
    return database.timeBlock.create({ data: { orgId: org.id, userId, offerId: offer.id, start,
      busyStart: start, busyEnd: new Date(+start + 1800000), capacity: 1, taken: 1 } });
  }
  const first = await block(2);
  const learner = "learner-integration@example.com";
  const booking = await database.booking.create({ data: { orgId: org.id, blockId: first.id, keyHash: randomUUID(),
    manual: true, name: "Learner", email: learner, zone: "Africa/Lagos", state: "CONFIRMED" } });
  const original = globalThis.fetch;
  let remote: { id: string; start: { dateTime: string }; hangoutLink: string } | null = null;
  const meet = "https://meet.google.com/abc-defg-hij";
  const emails: string[] = [];
  let inserts = 0;
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    if (url.includes("oauth2.googleapis.com")) return Response.json({ access_token: "access" });
    if (url.includes("googleapis.com/calendar")) {
      if (options?.method === "POST") {
        inserts++;
        remote = { ...JSON.parse(String(options.body)), hangoutLink: meet };
      }
      if (options?.method === "PATCH" && remote) remote = { ...remote, ...JSON.parse(String(options.body)) };
      if (options?.method === "DELETE") { remote = null; return new Response(null, { status: 204 }); }
      return remote ? Response.json(remote) : new Response(null, { status: 404 });
    }
    if (url.includes("api.brevo.com")) {
      const message = JSON.parse(String(options?.body));
      if (message.to[0].email === learner) emails.push(message.textContent);
      return Response.json({ messageId: randomUUID() }, { status: 201 });
    }
    throw new Error("Unexpected integration request");
  };
  try {
    await drainCalendar();
    await drainNotifications("send");
    await drainCalendar();
    await drainNotifications("send");
    expect(inserts).toBe(1);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toContain(meet);
    const confirmation = await database.notificationJob.findFirstOrThrow({ where: { bookingId: booking.id, kind: "confirmation" } });
    expect(confirmation.status).toBe("accepted");
    expect((await request.post("/api/jobs/email-events", { headers: { Authorization: "Bearer disposable-email-webhook-fixture" },
      data: { event: "delivered", "message-id": confirmation.providerId } })).status()).toBe(204);
    expect((await database.notificationJob.findUniqueOrThrow({ where: { id: confirmation.id } })).status).toBe("delivered");
    const second = await block(3);
    await database.booking.update({ where: { id: booking.id }, data: { blockId: second.id } });
    await drainCalendar();
    expect(inserts).toBe(1);
    expect(remote).toMatchObject({ start: { dateTime: second.start.toISOString() }, hangoutLink: meet });
    await database.booking.update({ where: { id: booking.id }, data: { state: "CANCELLED" } });
    await drainCalendar();
    expect(remote).toBeNull();
  } finally { globalThis.fetch = original; }
});
