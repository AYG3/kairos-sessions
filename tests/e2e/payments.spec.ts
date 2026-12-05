import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { db } from "../../src/server/db";
import { hashPassword } from "better-auth/crypto";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires a disposable migrated database");

test("test checkout, signed replays, late settlement and receipt recovery", async ({ page, request }) => {
  const orgId = randomUUID(), userId = randomUUID();
  const slug = "payments-" + orgId;
  const database = db();
  const password = randomUUID();
  await database.user.create({ data: { id: userId, name: "Mentor", email: slug + "@example.com",
    accounts: { create: { id: randomUUID(), providerId: "credential", accountId: userId, password: await hashPassword(password) } } } });
  await database.organization.create({ data: { id: orgId, slug, name: "Payment studio", zone: "UTC", testSubaccount: "ACCT_phase3test",
    memberships: { create: { userId, role: "OWNER", mentor: { create: { displayName: "Test mentor" } } } } } });
  const start = new Date(); start.setUTCDate(start.getUTCDate() + 2); start.setUTCHours(9, 0, 0, 0);
  await database.weeklyRule.create({ data: { orgId, userId, weekday: start.getUTCDay() || 7, startMinute: 0, endMinute: 1440, isBreak: false } });
  const offer = await database.offer.create({ data: { orgId, userId, title: "Career session", currency: "USD", duration: 30, priceMinor: 125075, buffer: 0, notice: 0, horizon: 4 } });
  async function hold(minutes: number, email = "learner@example.com") {
    const key = randomUUID();
    const response = await request.post("/api/bookings", { data: { action: "hold", offerId: offer.id,
      start: new Date(+start + minutes * 60000).toISOString(), key, email, name: "Learner", zone: "UTC" } });
    expect(response.status()).toBe(200);
    return { key, id: (await response.json()).id as string };
  }
  const payment = (action: string, key: string) => request.post("/api/payments", { data: { action, key } });
  async function initialize(key: string) {
    const response = await payment("checkout", key); expect(response.status()).toBe(200); return (await response.json()).reference as string;
  }
  function notify(reference: string, valid = true) {
    const body = JSON.stringify({ event: "charge.success", data: { reference } });
    const signature = createHmac("sha512", valid ? "sk_test_kairos_fixture" : "incorrect").update(body).digest("hex");
    return request.post("/api/payments/webhook", { data: body, headers: { "Content-Type": "application/json", "x-paystack-signature": signature } });
  }

  const first = await hold(0);
  const [ref, repeated] = await Promise.all([initialize(first.key), initialize(first.key)]);
  expect(repeated).toBe(ref);
  expect((await database.payment.findUniqueOrThrow({ where: { reference: ref } })).currency).toBe("USD");
  expect((await notify(ref, false)).status()).toBe(401);
  expect(await database.paymentNotice.count({ where: { reference: ref } })).toBe(0);
  const duplicates = await Promise.all([notify(ref), notify(ref)]);
  for (const response of duplicates) expect(response.status()).toBe(200);
  expect(await database.bookingEvent.count({ where: { bookingId: first.id, state: "CONFIRMED" } })).toBe(1);
  expect(await database.paymentNotice.count({ where: { reference: ref } })).toBe(1);
  expect((await (await payment("status", first.key)).json()).booking).toBe("CONFIRMED");

  const late = await hold(60);
  const lateRef = await initialize(late.key);
  await database.booking.update({ where: { id: late.id }, data: { expiresAt: new Date(0) } });
  await hold(60);
  expect((await notify(lateRef)).status()).toBe(200);
  expect((await notify(lateRef)).status()).toBe(200);
  expect((await (await payment("status", late.key)).json()).refundOwed).toBe(125075);
  expect(await database.refundObligation.count({ where: { reference: lateRef } })).toBe(1);

  const reclaim = await hold(120);
  await initialize(reclaim.key);
  await database.booking.update({ where: { id: reclaim.id }, data: { expiresAt: new Date(0) } });
  expect((await (await payment("status", reclaim.key)).json()).booking).toBe("CONFIRMED");
  const wrong = await hold(180, "mismatch@example.com");
  await initialize(wrong.key);
  const mismatch = await (await payment("status", wrong.key)).json();
  expect(mismatch.state).toBe("REVIEW"); expect(mismatch.booking).toBe("HELD");

  const missed = await hold(240);
  await initialize(missed.key);
  const job = "/api/jobs/reconcile-payments";
  expect((await request.post(job, { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  expect((await request.post(job, { headers: { authorization: "Bearer disposable-local-scheduler-fixture" } })).status()).toBe(200);
  expect((await database.booking.findUniqueOrThrow({ where: { id: missed.id } })).state).toBe("CONFIRMED");
  const pending = await hold(300, "pending@example.com");
  const pendingRef = await initialize(pending.key);
  expect((await (await payment("status", pending.key)).json()).state).toBe("PENDING");
  expect((await notify(pendingRef)).status()).toBe(200);
  expect((await (await payment("status", pending.key)).json()).booking).toBe("CONFIRMED");
  const report = "/api/studio/payments?org=";
  expect((await request.get(report + orgId)).status()).toBe(401);
  expect((await request.post("/api/auth/sign-in/email", { headers: { origin: "http://127.0.0.1:3100" },
    data: { email: slug + "@example.com", password } })).status()).toBe(200);
  expect((await request.get(report + randomUUID())).status()).toBe(403);
  const exceptions = await (await request.get(report + orgId)).json();
  expect(exceptions.items).toEqual(expect.arrayContaining([expect.objectContaining({ reference: lateRef, refund: { amount: 125075, state: "PENDING" } })]));

  await page.route("https://checkout.paystack.com/**", async route => {
    await route.fulfill({ contentType: "text/html", body: '<a href="http://127.0.0.1:3100/checkout/return?reference=' + route.request().url().split("/").pop() + '">Finish test checkout</a>' });
  });
  await page.goto("/" + slug);
  await page.locator("button:has(time)").first().click();
  await page.getByLabel("Your name").fill("Test learner");
  await page.getByLabel("Email address").fill("browser@example.com");
  await page.getByRole("button", { name: "Hold this time" }).click();
  await page.getByRole("button", { name: "Open test checkout" }).click();
  await page.getByRole("link", { name: "Finish test checkout" }).click();
  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
});
