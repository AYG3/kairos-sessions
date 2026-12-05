import { createHash, randomUUID } from "node:crypto";
import { db } from "../db";
import { confirmPaidSeat, lockMentor } from "../booking/reservations";
import { CheckoutError, paystack, type PaymentProvider } from "./paystack";
import { advanceRefund } from "./refunds";
import { packageCode } from "./package-code";

function keyHash(key: string) { return createHash("sha256").update(key).digest("hex"); }

export async function initializeCheckout(key: string, bundle = false, accepted?: { amount: number; units: number }, provider: PaymentProvider = paystack) {
  const database = db();
  const intent = await database.$transaction(async tx => {
    const where = { keyHash: keyHash(key) };
    const found = await tx.booking.findUnique({ where, select: { block: { select: { userId: true } } } });
    if (!found) throw new CheckoutError("Hold unavailable.", 404);
    await lockMentor(tx, found.block.userId);
    const booking = await tx.booking.findUniqueOrThrow({ where, include: { payment: true, block: { include: { offer: true } } } });
    if (booking.state !== "HELD" || !booking.expiresAt || booking.expiresAt <= new Date()) throw new CheckoutError("This hold has ended. Check payment status or choose another time.", 409);
    const offer = booking.block.offer;
    if (bundle && (!accepted || accepted.amount !== (booking.payment?.amount ?? offer.bundlePrice) ||
        accepted.units !== (booking.payment?.units ?? offer.bundleSize))) {
      throw new CheckoutError("Package terms changed. Refresh to review the current price and session count.", 409);
    }
    if (booking.payment) {
      if ((booking.payment.units > 1) !== bundle) throw new CheckoutError("This hold already has a different checkout. Use the original selection.", 409);
      return booking.payment;
    }
    if (bundle && (!offer.bundlePrice || offer.bundleSize < 2)) throw new CheckoutError("Package unavailable.", 409);
    const org = await tx.organization.findUniqueOrThrow({ where: { id: booking.orgId } });
    if (!org.testSubaccount || booking.block.offer.priceMinor <= 0) throw new CheckoutError("Test checkout is unavailable for this offer.", 409);
    return tx.payment.create({ data: { reference: "ks-" + randomUUID(), bookingId: booking.id, orgId: org.id,
      amount: bundle ? offer.bundlePrice! : offer.priceMinor, units: bundle ? offer.bundleSize : 1, currency: offer.currency, subaccount: org.testSubaccount } });
  });

  // Commit the reference before contacting the provider. Serialize initialization
  // of this one checkout; even an ambiguous provider response retains its reference.
  return database.$transaction(async tx => {
    await tx.$queryRaw`SELECT reference FROM "Payment" WHERE reference = ${intent.reference} FOR UPDATE`;
    const payment = await tx.payment.findUniqueOrThrow({ where: { reference: intent.reference }, include: { booking: true } });
    if (payment.state !== "PENDING" || payment.booking.state !== "HELD" || !payment.booking.expiresAt || payment.booking.expiresAt <= new Date()) {
      throw new CheckoutError("Check the current payment status.", 409);
    }
    let url = payment.checkoutUrl;
    if (!url) {
      if (!process.env.BETTER_AUTH_URL) throw new CheckoutError("Checkout return address is missing.", 503);
      url = await provider.initialize({ reference: payment.reference, email: payment.booking.email, amount: payment.amount,
        currency: payment.currency, subaccount: payment.subaccount, callback_url: new URL("/checkout/return", process.env.BETTER_AUTH_URL).href });
      await tx.payment.update({ where: { reference: payment.reference }, data: { checkoutUrl: url } });
    }
    return { reference: payment.reference, url };
  }, { timeout: 12000, maxWait: 10000 });
}

export async function settle(reference: string, provider: PaymentProvider = paystack) {
  const database = db();
  const payment = await database.payment.findUnique({ where: { reference }, include: { booking: { select: { block: { select: { userId: true } } } } } });
  if (!payment || payment.state !== "PENDING") return payment?.state ?? "UNKNOWN";
  const verified = await provider.verify(reference);
  if (verified.status !== "success") {
    if (verified.status === "failed" || verified.status === "abandoned") return "INCOMPLETE";
    return "PENDING";
  }
  const result = await database.$transaction(async tx => {
    await lockMentor(tx, payment.booking.block.userId);
    const current = await tx.payment.findUniqueOrThrow({ where: { reference } });
    if (current.state !== "PENDING") return current.state;
    if (verified.reference !== reference || verified.domain !== "test" || verified.amount !== current.amount || verified.currency !== current.currency) {
      await tx.payment.update({ where: { reference }, data: { state: "REVIEW", reviewReason: "Transaction verification mismatch" } });
      return "REVIEW";
    }
    const now = new Date();
    if (!await confirmPaidSeat(tx, current.bookingId, now)) {
      await tx.refundObligation.create({ data: { reference, amount: current.amount, reason: "Paid booking unavailable" } });
      await tx.policyAudit.create({ data: { orgId: current.orgId, actor: "settlement", action: "REFUND_REQUESTED", details: { reference, amount: current.amount } } });
    } else if (current.units > 1) {
      await tx.creditWallet.create({ data: { reference, balance: current.units - 1, entries: { create: [
        { bookingId: current.bookingId, kind: "PURCHASE", delta: current.units },
        { bookingId: current.bookingId, kind: "REDEEM", delta: -1 },
      ] } } });
    }
    await tx.payment.update({ where: { reference }, data: { state: "PAID", paidAt: now } });
    return "PAID";
  });
  if (result === "PAID") await advanceRefund(reference);
  return result;
}

export async function paymentStatus(key: string, provider: PaymentProvider = paystack) {
  const where = { keyHash: keyHash(key) };
  const booking = await db().booking.findUnique({ where, select: { payment: { select: { reference: true } } } });
  if (!booking?.payment) throw new CheckoutError("No checkout was started for this hold.", 404);
  const verification = await settle(booking.payment.reference, provider);
  if (verification === "PAID") await advanceRefund(booking.payment.reference);
  const payment = await db().payment.findUniqueOrThrow({ where: { reference: booking.payment.reference },
    select: { reference: true, amount: true, currency: true, state: true, booking: { select: { state: true } },
      wallet: { select: { balance: true } }, refund: { select: { amount: true, state: true } } } });
  return { reference: payment.reference, amount: payment.amount, currency: payment.currency,
    state: payment.state === "PENDING" && verification === "INCOMPLETE" ? "INCOMPLETE" : payment.state,
    booking: payment.booking.state, balance: payment.wallet?.balance ?? null, packageCode: payment.wallet ? packageCode(payment.reference, where.keyHash) : null, refund: payment.refund,
    refundOwed: payment.refund?.state === "SETTLED" ? 0 : payment.refund?.amount ?? 0 };
}

export async function processChargeNotice(body: Buffer, reference: string, provider: PaymentProvider = paystack) {
  const digest = createHash("sha256").update(body).digest("hex");
  await db().paymentNotice.createMany({ data: [{ digest, reference }], skipDuplicates: true });
  const notice = await db().paymentNotice.findUniqueOrThrow({ where: { digest } });
  if (notice.processedAt) return;
  const state = await settle(reference, provider);
  if (state === "PENDING" || state === "INCOMPLETE") throw new CheckoutError("Verification pending.", 503);
  await db().paymentNotice.update({ where: { digest }, data: { processedAt: new Date() } });
}
