import { expect, test, type APIRequestContext } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { db } from "../../src/server/db";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires disposable PostgreSQL");

test("mentor calendar uses local week boundaries and private rosters", async ({ page, request }) => {
  const origin = "http://127.0.0.1:3100";
  const database = db();
  const slug = "calendar-" + randomUUID();
  async function signIn(context: APIRequestContext, clientIp: string) {
    const id = randomUUID(), password = randomUUID(), email = id + "@example.com";
    await database.user.create({ data: { id, email, name: "Calendar mentor", accounts: { create: {
      id: randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(password) } } } });
    expect((await context.post(origin + "/api/auth/sign-in/email", { headers: { origin, "x-forwarded-for": clientIp }, data: { email, password } })).status()).toBe(200);
    return id;
  }
  const userId = await signIn(page.request, "192.0.2.41");
  const orgId = randomUUID();
  await database.organization.create({ data: { id: orgId, name: "Calendar studio", slug, zone: "America/New_York",
    memberships: { create: { userId, role: "OWNER", availabilitySetupComplete: true, mentor: { create: { displayName: "Mentor" } } } } } });
  const offer = await database.offer.create({ data: { orgId, userId, title: "Portfolio critique", capacity: 4,
    duration: 30, priceMinor: 0, buffer: 0, notice: 0, horizon: 90 } });
  async function group(iso: string) {
    const start = new Date(iso);
    return database.timeBlock.create({ data: { orgId, userId, offerId: offer.id, capacity: 4, start, busyStart: start, busyEnd: new Date(+start + 1800000) } });
  }
  // New York changes from EST to EDT during this week. Both endpoints are local midnight.
  const session = await group("2027-03-08T05:00:00Z");
  await group("2027-03-15T03:30:00Z");
  await group("2027-03-15T04:00:00Z");
  await database.booking.create({ data: { orgId, blockId: session.id, keyHash: randomUUID(), name: "Confirmed learner",
    state: "CONFIRMED", email: "learner@example.com", zone: "UTC", manual: true } });
  await database.booking.create({ data: { orgId, blockId: session.id, keyHash: randomUUID(), name: "Cancelled learner",
    state: "CANCELLED", email: "other@example.com", zone: "UTC", manual: true } });
  const url = origin + "/api/studio/calendar?org=" + orgId;
  expect((await request.get(url)).status()).toBe(401);
  expect((await page.request.get(url + "&day=invalid")).status()).toBe(400);
  expect((await page.request.get(origin + "/api/studio/calendar?org=" + randomUUID())).status()).toBe(403);
  await database.membership.create({ data: { orgId, userId: await signIn(request, "192.0.2.42"), role: "MENTOR", mentor: { create: { displayName: "Second" } } } });
  expect((await (await request.get(url + "&day=2027-03-14")).json()).sessions).toHaveLength(0);
  expect((await request.get(url + "&session=" + session.id)).status()).toBe(404);
  const week = await (await page.request.get(url + "&day=2027-03-14")).json();
  expect(week.week).toBe("2027-03-08");
  expect(week.sessions.map((s: { confirmed: number }) => s.confirmed)).toEqual([1, 0]);
  await page.goto("/studio");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  await page.getByLabel("Week containing").fill("2027-03-14");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: /Portfolio critique.*1 of 4/ }).click();
  await expect(page.getByText("Confirmed learner", { exact: true })).toBeVisible();
  await expect(page.getByText("Cancelled learner", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByRole("button", { name: /Portfolio critique/ })).toHaveCount(1);
  await page.getByRole("button", { name: /Portfolio critique/ }).click();
  await expect(page.getByText("No confirmed learners yet.")).toBeVisible();
});
