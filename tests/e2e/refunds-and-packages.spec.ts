import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../../src/server/db";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires disposable PostgreSQL");
test("policy snapshots, atomic moves, disbursement recovery and a race for the last credit", async ({ request, page, playwright }) => {
  const origin = "http://127.0.0.1:3100";
  const owner = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  const database = db(), orgId = randomUUID(), userId = randomUUID(), password = randomUUID();
  const slug = "terms-" + orgId, email = slug + "@example.com";
  try {
    await database.user.create({ data: { id: userId, name: "Owner", email, accounts: { create: {
      id: randomUUID(), accountId: userId, providerId: "credential", password: await hashPassword(password) } } } });
    await database.organization.create({ data: { id: orgId, slug, name: "Terms studio", zone: "UTC", testSubaccount: "ACCT_phase3test",
      memberships: { create: { userId, role: "OWNER", mentor: { create: { displayName: "Mentor" } } } } } });
    const start = new Date(); start.setUTCDate(start.getUTCDate() + 4); start.setUTCHours(6, 0, 0, 0);
    await database.weeklyRule.create({ data: { orgId, userId, weekday: start.getUTCDay() || 7, startMinute: 0, endMinute: 1440, isBreak: false } });
    const offer = await database.offer.create({ data: { orgId, userId, title: "Review", duration: 30, priceMinor: 125075, buffer: 0, notice: 0, horizon: 7 } });
    expect((await owner.post("/api/auth/sign-in/email", { data: { email, password } })).status()).toBe(200);
    const studio = (data: object) => owner.post("/api/studio", { data: { orgId, ...data } });
    expect((await studio({ action: "package", offerId: offer.id, size: 2, price: 220000, acceptTerms: true })).status()).toBe(200);
    const at = (offset: number) => new Date(+start + offset * 60000).toISOString();
    async function hold(offset: number, address = "learner@example.com") {
      const key = randomUUID();
      const response = await request.post("/api/bookings", { data: { action: "hold", key, offerId: offer.id, start: at(offset), name: "Learner", email: address, zone: "UTC" } });
      expect(response.status()).toBe(200); return { key, id: (await response.json()).id as string };
    }
    const payments = (data: object) => request.post("/api/payments", { data });
    async function buy(key: string, bundle = false) {
      const init = await payments({ key, action: "checkout", bundle, accepted: bundle ? { units: 2, amount: 220000 } : undefined }); expect(init.status()).toBe(200);
      const response = await payments({ key, action: "status" }); expect(response.status()).toBe(200); return response.json();
    }
    const manage = (data: object) => request.post("/api/bookings/manage", { data });
    const held = await hold(0);
    expect((await payments({ key: held.key, action: "checkout", bundle: true, accepted: { units: 2, amount: 200000 } })).status()).toBe(409);
    const first = await buy(held.key, true);
    expect(first.balance).toBe(1); expect(first.amount).toBe(220000);
    const a = await hold(60), b = await hold(120);
    const redeem = (key: string) => manage({ action: "redeem", key, packageKey: first.packageCode });
    const contenders = await Promise.all([redeem(a.key), redeem(b.key)]);
    expect(contenders.map(r => r.status()).sort()).toEqual([200, 409]);
    const winner = contenders[0].ok() ? a : b;
    expect((await redeem(winner.key)).status()).toBe(200);
    const quote = await (await manage({ action: "quote", key: winner.key })).json();
    expect(quote.credits).toBe(1); expect(quote.amount).toBe(0);
    const cancel = { key: winner.key, action: "cancel", original: quote.original, amount: 0, credits: 1 };
    expect((await manage(cancel)).status()).toBe(200); expect((await manage(cancel)).status()).toBe(200);
    expect((await database.creditWallet.findUniqueOrThrow({ where: { reference: first.reference } })).balance).toBe(1);
    expect(await database.creditEntry.count({ where: { reference: first.reference } })).toBe(4);
    const wrong = await hold(180, "other@example.com");
    expect((await redeem(wrong.key)).status()).toBe(409);

    const cash = await hold(240, "uncertain@example.com"), paid = await buy(cash.key);
    const policy = { fullHours: 240, partialHours: 2, partialPercent: 25, moveHours: 0, maxMoves: 0 };
    expect((await studio({ action: "policy", policy })).status()).toBe(200);
    const before = await (await manage({ key: cash.key, action: "quote" })).json();
    expect(before.policy.fullHours).toBe(24); expect(before.amount).toBe(125075);
    await hold(300);
    const move = { action: "move", key: cash.key, original: before.original, start: at(300) };
    expect((await manage(move)).status()).toBe(409);
    expect((await manage({ ...move, start: at(360) })).status()).toBe(200);
    const moved = await (await manage({ action: "quote", key: cash.key })).json(); expect(moved.canMove).toBe(false);
    await page.goto("/booking/manage#" + cash.key);
    await page.getByRole("button", { name: "Review booking changes" }).click();
    await expect(page.getByText(/Refund if you cancel now/)).toContainText("1,250.75");
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(page.getByText("Booking cancelled.")).toBeVisible();
    async function refund() { return database.refundObligation.findUniqueOrThrow({ where: { reference: paid.reference } }); }
    expect((await refund()).state).toBe("REVIEW");
    // The fixture accepted the POST before dropping the response. Find it by
    // merchant note after the reconciliation cooldown and verify the provider ID.
    await database.refundObligation.update({ where: { reference: paid.reference }, data: { checkedAt: new Date(0) } });
    await payments({ key: cash.key, action: "status" }); expect((await refund()).state).toBe("PENDING");
    const body = JSON.stringify({ event: "refund.processed", data: { transaction_reference: paid.reference } });
    const signature = createHmac("sha512", "sk_test_kairos_fixture").update(body).digest("hex");
    for (let i = 0; i < 2; i++) expect((await request.post("/api/payments/webhook", { data: body, headers: { "x-paystack-signature": signature } })).status()).toBe(200);
    expect((await refund()).state).toBe("SETTLED");
    const recent = await hold(420, "refundfailed@example.com"); await buy(recent.key);
    const partial = await (await manage({ action: "quote", key: recent.key })).json();
    expect(partial.amount).toBe(31269);
    expect((await manage({ action: "cancel", key: recent.key, original: partial.original, amount: 0, credits: 0 })).status()).toBe(409);
    const mentor = await owner.post("/api/bookings/manage", { data: { action: "quote", id: recent.id } });
    expect((await mentor.json()).amount).toBe(125075);
    expect((await owner.post("/api/bookings/manage", { data: { action: "cancel", id: recent.id, original: partial.original, amount: 125075, credits: 0 } })).status()).toBe(200);
    const failed = await (await payments({ key: recent.key, action: "status" })).json(); expect(failed.refund.state).toBe("FAILED");
    expect(await database.policyAudit.count({ where: { orgId, action: "REFUND_SETTLED" } })).toBe(1);
  } finally { await owner.dispose(); }
});
