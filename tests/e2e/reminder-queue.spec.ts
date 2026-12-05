import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { db } from "../../src/server/db";
import { capture, claimDue, finishClaim } from "../../src/server/notifications/queue";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires disposable PostgreSQL");
test("reminders survive worker restarts and follow the current booking", async ({ request }) => {
  const database = db(), orgId = randomUUID(), userId = randomUUID();
  await database.user.create({ data: { id: userId, name: "Mentor", email: userId + "@example.com" } });
  await database.organization.create({ data: { id: orgId, slug: "queue-" + orgId, name: "Reminder studio",
    memberships: { create: { userId, role: "OWNER", mentor: { create: { displayName: "Mentor" } } } } } });
  const offer = await database.offer.create({ data: { orgId, userId, duration: 30, priceMinor: 0, buffer: 0, notice: 0, horizon: 10, title: "Portfolio review" } });
  async function block(hours: number) {
    const start = new Date(Date.now() + hours * 3600000);
    return database.timeBlock.create({ data: { orgId, userId, offerId: offer.id, start, busyStart: start,
      busyEnd: new Date(+start + 1800000), capacity: 1 } });
  }
  const first = await block(50), next = await block(12);
  const booking = await database.booking.create({ data: { orgId, blockId: first.id, keyHash: randomUUID(),
    name: "Learner", email: "learner@example.com", zone: "Africa/Lagos", state: "HELD", manual: false, expiresAt: new Date(Date.now() + 600000) } });
  const where = { bookingId: booking.id };
  expect(await database.notificationJob.count({ where })).toBe(0);
  await database.booking.update({ where: { id: booking.id }, data: { state: "CONFIRMED", expiresAt: null } });
  const jobs = await database.notificationJob.findMany({ where });
  expect(jobs).toHaveLength(3);
  const confirmation = jobs.find(job => job.kind === "confirmation")!;
  async function prioritize(id: string) {
    await database.notificationJob.update({ where: { id }, data: { dueAt: new Date(0) } });
  }
  await prioritize(confirmation.id);
  const [left, right] = await Promise.all([claimDue(), claimDue()]);
  const matches = [...left, ...right].filter(row => row.id === confirmation.id);
  expect(matches).toHaveLength(1);
  const claim = matches[0];
  expect(await capture(claim)).toBe("captured");
  // Worker exits without acknowledging the durable acceptance.
  await database.notificationJob.update({ where: { id: claim.id }, data: { leaseUntil: new Date(0) } });
  const recovered = (await claimDue()).find(row => row.id === claim.id)!;
  expect((await finishClaim(claim, "captured")).count).toBe(0);
  expect(await capture(recovered)).toBe("captured");
  await finishClaim(recovered, "captured");
  const receipt = await database.notificationCapture.findUniqueOrThrow({ where: { jobId: claim.id } });
  expect(receipt.text).toContain("Africa/Lagos");
  await database.booking.update({ where: { id: booking.id }, data: { blockId: next.id } });
  expect(await database.notificationJob.count({ where: { ...where, status: "superseded" } })).toBe(2);
  const pending = await database.notificationJob.findMany({ where: { ...where, status: "queued" } });
  expect(pending.map(j => j.kind).sort()).toEqual(["moved", "reminder_1h"]);
  const id = pending.find(j => j.kind === "moved")!.id;
  for (let attempt = 1; attempt <= 5; attempt++) {
    await prioritize(id);
    const leased = (await claimDue()).find(row => row.id === id)!;
    await finishClaim(leased, "retry");
    const result = await database.notificationJob.findUniqueOrThrow({ where: { id } });
    expect(result.status).toBe(attempt === 5 ? "dead" : "queued");
    if (attempt < 5) expect(+result.dueAt).toBeGreaterThan(Date.now());
  }
  await database.booking.update({ where: { id: booking.id }, data: { state: "CANCELLED" } });
  expect((await database.notificationJob.findMany({ where: { ...where, status: "queued" } })).map(job => job.kind)).toEqual(["cancelled"]);
  expect((await request.post("/api/jobs/drain-reminders")).status()).toBe(401);
  expect((await request.post("/api/jobs/drain-reminders", { headers: { Authorization: "Bearer disposable-local-scheduler-fixture" } })).status()).toBe(200);
});
