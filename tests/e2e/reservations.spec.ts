import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../../src/server/db";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Creates reservations in disposable PostgreSQL.");

test("50 competing learners, expiry, cancellation, manual bookings and adjacent buffered intervals", async ({ request, page }) => {
  test.setTimeout(90000);
  const slug = "booking-" + randomUUID();
  const origin = "http://127.0.0.1:3100";
  const post = (path: string, data: unknown) => request.post(path, { data, headers: { origin } });
  // Seed an existing account; the publishing suite exercises real sign-up.
  const password = randomUUID();
  const accountId = randomUUID();
  await db().user.create({ data: { id: accountId, name: "Test mentor", email: slug + "@example.com",
    accounts: { create: { id: randomUUID(), providerId: "credential", accountId, password: await hashPassword(password) } } } });
  const login = await post("/api/auth/sign-in/email", { email: slug + "@example.com", password });
  expect(login.status()).toBe(200);
  const create = await post("/api/studio", { action: "create", slug, name: "Concurrency test", zone: "UTC" });
  const { orgId } = await create.json();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 2);
  start.setUTCHours(10, 0, 0, 0);
  const shifted = (minutes: number) => new Date(+start + minutes * 60000).toISOString();
  expect((await post("/api/studio", { action: "schedule", orgId, displayName: "Test mentor", timeOff: [],
    rules: [{ weekday: start.getUTCDay() || 7, startMinute: 0, endMinute: 1440, isBreak: false }] })).status()).toBe(200);
  for (const capacity of [1, 10]) expect((await post("/api/studio", { action: "publish", orgId, title: "Offer " + capacity, priceMinor: 50000,
    capacity, duration: 30, buffer: 15, notice: 0, horizon: 5 })).status()).toBe(200);
  const [privateOffer, groupOffer] = await db().offer.findMany({ where: { orgId }, orderBy: { capacity: "asc" } });
  const claim = (offerId: string, minutes: number) => ({ action: "hold", key: randomUUID(), offerId, start: shifted(minutes),
    name: "Learner", email: "learner@example.com", zone: "UTC" });
  const booking = (data: unknown) => post("/api/bookings", data);
  async function race(offerId: string, minutes: number, expected: number) {
    const results = await Promise.all(Array.from({ length: 50 }, async () => {
      const data = claim(offerId, minutes);
      const response = await booking(data);
      return { data, status: response.status(), result: await response.json() };
    }));
    const won = results.filter(r => r.status === 200);
    expect(won).toHaveLength(expected);
    expect(results.filter(r => r.status === 409)).toHaveLength(50 - expected);
    return won;
  }

  const [winner] = await race(privateOffer.id, 0, 1);
  expect((await (await booking(winner.data)).json()).id).toBe(winner.result.id);
  expect((await booking({ ...winner.data, email: "changed@example.com" })).status()).toBe(409);
  const schedule = { action: "schedule", offerId: groupOffer.id, start: shifted(0) };
  expect((await booking(schedule)).status()).toBe(409);
  const block = await db().timeBlock.findFirstOrThrow({ where: { offerId: privateOffer.id } });
  // Bypass the application guard to exercise the database constraint itself.
  await expect(db().timeBlock.create({ data: { orgId, userId: block.userId, offerId: groupOffer.id, capacity: 10,
    start, busyStart: block.busyStart, busyEnd: block.busyEnd } })).rejects.toThrow(/mentor_time_exclusion|exclusion/i);

  const manual = { ...claim(privateOffer.id, 60), action: "manual" };
  expect((await page.request.post("/api/bookings", { headers: { origin }, data: manual })).status()).toBe(401);
  expect((await (await booking(manual)).json()).state).toBe("CONFIRMED");
  expect((await booking({ ...manual, start: shifted(45), key: randomUUID() })).status()).toBe(409);
  await db().booking.update({ where: { id: winner.result.id }, data: { expiresAt: new Date(0) } });
  expect((await booking(claim(privateOffer.id, 0))).status()).toBe(200);
  expect((await (await booking(winner.data)).json()).state).toBe("EXPIRED");

  const group = { ...schedule, start: shifted(180) };
  expect((await booking(group)).status()).toBe(200);
  expect((await booking(group)).status()).toBe(200);
  const seats = await race(groupOffer.id, 180, 10);
  expect((await (await booking(seats[0].data)).json()).id).toBe(seats[0].result.id);
  const cancel = { action: "cancel", key: seats[0].data.key };
  for (let i = 0; i < 2; i++) expect((await (await booking(cancel)).json()).state).toBe("CANCELLED");
  expect(await db().bookingEvent.count({ where: { bookingId: seats[0].result.id, state: "CANCELLED" } })).toBe(1);
  expect((await booking(claim(groupOffer.id, 180))).status()).toBe(200);
  expect((await booking(claim(groupOffer.id, 180))).status()).toBe(409);
  await db().booking.update({ where: { id: seats[1].result.id }, data: { expiresAt: new Date(0) } });
  expect((await booking(claim(groupOffer.id, 180))).status()).toBe(200);
  expect((await booking(claim(groupOffer.id, 180))).status()).toBe(409);
  expect(await db().timeBlock.count({ where: { offerId: groupOffer.id, taken: 10 } })).toBe(1);

  await page.goto("/" + slug);
  const slot = page.locator("button:has(time)").first();
  await slot.click();
  const contested = await slot.locator("time").getAttribute("datetime");
  expect((await booking({ ...claim(privateOffer.id, 0), start: contested })).status()).toBe(200);
  await page.getByLabel("Your name").fill("Pilot learner");
  await page.getByLabel("Email address").fill("pilot@example.com");
  await page.getByRole("button", { name: "Hold this time" }).click();
  await expect(page.getByText(/This time was taken/)).toBeVisible();
  await expect(page.locator('time[datetime="' + contested + '"]')).toHaveCount(0);
  await slot.click();
  await expect(page.getByLabel("Email address")).toHaveValue("pilot@example.com");
  await page.getByRole("button", { name: "Hold this time" }).click();
  await expect(page.getByRole("heading", { name: "Time held" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Time held" })).toBeVisible();
  await page.getByRole("button", { name: "Release hold" }).click();
  await expect(page.getByText("Hold released.")).toBeVisible();
});
