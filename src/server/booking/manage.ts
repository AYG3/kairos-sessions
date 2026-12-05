import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { cancellationQuote, policySchema } from "../../lib/cancellation-policy";
import { BookingError, lockMentor, takeSeat } from "./reservations";
import { advanceRefund } from "../payments/refunds";
import { matchesCode, packageCode } from "../payments/package-code";

const identity = z.object({ key: z.uuidv4().optional(), id: z.uuid().optional() });
export const managementSchema = z.discriminatedUnion("action", [
  identity.extend({ action: z.literal("quote") }),
  identity.extend({ action: z.literal("cancel"), amount: z.number().int().nonnegative(), credits: z.number().int().min(0).max(1), original: z.iso.datetime() }),
  identity.extend({ action: z.literal("move"), start: z.iso.datetime(), original: z.iso.datetime() }),
  z.object({ action: z.literal("redeem"), key: z.uuidv4(), packageKey: z.string().regex(/^ks-[a-f0-9-]{36}\.[a-f0-9]{64}$/) }),
]);
type Command = z.infer<typeof managementSchema>;
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export async function manageBooking(input: Command, actor?: string) {
  const mentor = "id" in input && !!input.id;
  const where = mentor ? { id: input.id } : { keyHash: hash(input.key || "") };
  const result = await db().$transaction(async tx => {
    const target = await tx.booking.findUnique({ where, select: { block: { select: { userId: true } } } });
    if (!target || (mentor && target.block.userId !== actor)) throw new BookingError("Booking unavailable.", 404);
    await lockMentor(tx, target.block.userId);
    const booking = await tx.booking.findUniqueOrThrow({ where, include: {
      block: { include: { offer: true } }, payment: { include: { refund: true } }, credits: { where: { kind: "REDEEM" } },
    } });
    const now = new Date();
    const { block, payment } = booking;
    const debit = booking.credits[0];
    if (input.action === "redeem") {
      const purchase = await tx.payment.findUnique({ where: { reference: input.packageKey.split(".")[0] }, include: { wallet: true, booking: { include: { block: true } } } });
      const wallet = purchase?.wallet, source = purchase?.booking;
      if (!wallet || !source || !matchesCode(input.packageKey, packageCode(wallet.reference, source.keyHash)) || source.orgId !== booking.orgId || source.block.offerId !== block.offerId ||
          source.email.toLowerCase() !== booking.email.toLowerCase()) throw new BookingError("Package does not apply to this booking.");
      if (debit?.reference === wallet.reference && booking.state === "CONFIRMED") return { state: booking.state, balance: wallet.balance };
      if (payment || booking.state !== "HELD" || !booking.expiresAt || booking.expiresAt <= now) throw new BookingError("Use a current hold without an existing checkout.");
      const spent = await tx.creditWallet.updateMany({ where: { reference: wallet.reference, balance: { gt: 0 } }, data: { balance: { decrement: 1 } } });
      if (!spent.count) throw new BookingError("No package credits remain.");
      await tx.creditEntry.create({ data: { reference: wallet.reference, bookingId: booking.id, kind: "REDEEM", delta: -1 } });
      await tx.booking.update({ where, data: { state: "CONFIRMED", expiresAt: null, events: { create: { state: "CONFIRMED" } } } });
      return { state: "CONFIRMED", balance: wallet.balance - 1 };
    }
    if (booking.state === "CANCELLED" && input.action === "cancel") return { state: booking.state, refundRef: payment?.refund?.reference };
    if (booking.state !== "CONFIRMED" || (!mentor && +block.start <= +now)) throw new BookingError("This booking is no longer eligible for changes.");
    const policy = policySchema.parse(booking.policy);
    const quote = cancellationQuote(policy, payment?.amount ?? 0, !!debit, mentor, +block.start, +now);
    const canMove = +block.start > +now && (mentor || (booking.moves < policy.maxMoves && +block.start - +now >= policy.moveHours * 3600000));
    if (input.action === "quote") return { ...quote, currency: payment?.currency ?? block.offer.currency, state: booking.state, original: block.start.toISOString(), canMove, policy };
    if (input.action === "move" && Date.parse(input.start) === +block.start) return { state: booking.state };
    if (Date.parse(input.original) !== +block.start) throw new BookingError("The booking has changed. Review it again.");
    if (input.action === "move" && !canMove) throw new BookingError("The reschedule limit or cutoff has been reached.");
    if (input.action === "cancel" && (input.amount !== quote.amount || input.credits !== quote.credits)) throw new BookingError("The cancellation amount changed. Request a new quote.");
    // Releasing first also permits overlapping moves. A failed claim rolls back the release.
    await tx.timeBlock.update({ where: { id: block.id }, data: { taken: { decrement: 1 }, ...(block.capacity === 1 && { releasedAt: now }) } });
    const audit = { orgId: booking.orgId, actor: mentor ? actor! : "learner", details: { bookingId: booking.id, original: input.original } };
    if (input.action === "move") {
      const newBlock = await takeSeat(tx, block.offer, new Date(input.start), now);
      await tx.booking.update({ where, data: { blockId: newBlock.id, moves: { increment: mentor ? 0 : 1 } } });
      await tx.policyAudit.create({ data: { ...audit, action: "RESCHEDULE", details: { ...audit.details, start: input.start } } });
      return { state: booking.state };
    }
    if (quote.credits && debit) {
      await tx.creditWallet.update({ where: { reference: debit.reference }, data: { balance: { increment: 1 },
        entries: { create: { bookingId: booking.id, kind: "REVERSE", delta: 1 } } } });
    }
    if (quote.amount && payment) {
      await tx.refundObligation.create({ data: { reference: payment.reference, amount: quote.amount, reason: mentor ? "Mentor cancellation" : "Learner cancellation" } });
    }
    await tx.booking.update({ where, data: { state: "CANCELLED", events: { create: { state: "CANCELLED" } } } });
    await tx.policyAudit.create({ data: { ...audit, action: "CANCELLATION", details: { ...audit.details, ...quote, reference: payment?.reference ?? null } } });
    return { state: "CANCELLED", refundRef: quote.amount ? payment?.reference : undefined };
  });
  if ("refundRef" in result && result.refundRef) await advanceRefund(result.refundRef);
  return result;
}
