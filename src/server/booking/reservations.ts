import { createHash } from "node:crypto";
import type { Booking, Prisma, Offer } from "@prisma/client";
import { z } from "zod";
import { IANAZone } from "luxon";
import { db } from "../db";
import { availableStarts } from "../scheduling/availability";
import { policySchema } from "../../lib/cancellation-policy";

const selection = z.object({ offerId: z.uuid(), start: z.iso.datetime() });
const contact = selection.extend({
  key: z.uuidv4(), name: z.string().trim().min(1).max(120), email: z.email().max(254),
  zone: z.string().max(80).refine(value => IANAZone.isValidZone(value) || value === "UTC"),
});
export const requestSchema = z.discriminatedUnion("action", [
  contact.extend({ action: z.literal("hold"), acceptedPolicy: policySchema.optional() }), contact.extend({ action: z.literal("manual") }),
  selection.extend({ action: z.literal("schedule") }),
  z.object({ action: z.literal("cancel"), key: z.uuidv4() }),
  z.object({ action: z.literal("status"), key: z.uuidv4() }),
]);
type Command = z.infer<typeof requestSchema>;
type Tx = Prisma.TransactionClient;
const minute = 60000;
const options = { maxWait: 15000, timeout: 15000 };

export class BookingError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

export async function lockMentor(tx: Tx, userId: string) {
  // One ordering across organizations for the same person's time.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

async function finish(tx: Tx, booking: Booking, state: "EXPIRED" | "CANCELLED", now: Date) {
  // Caller holds the mentor lock and loaded this row after acquiring it.
  if (booking.state !== "HELD") return booking;
  const block = await tx.timeBlock.update({ where: { id: booking.blockId }, data: { taken: { decrement: 1 } } });
  if (block.capacity === 1) await tx.timeBlock.update({ where: { id: block.id }, data: { releasedAt: now } });
  return tx.booking.update({ where: { id: booking.id }, data: { state, events: { create: { state } } } });
}

function receipt(booking: Booking) {
  return { id: booking.id, state: booking.state, expiresAt: booking.expiresAt };
}

async function lockSchedule(tx: Tx, offer: Offer) {
  // Coordinate the schedule snapshot with availability edits in the studio.
  await tx.$queryRaw`SELECT "userId" FROM "Mentor" WHERE "orgId" = ${offer.orgId}::uuid AND "userId" = ${offer.userId} FOR SHARE`;
}

async function clearExpired(tx: Tx, overlap: Prisma.TimeBlockWhereInput, now: Date) {
  const expired = await tx.booking.findMany({ where: { state: "HELD", expiresAt: { lte: now }, block: overlap } });
  for (const booking of expired) await finish(tx, booking, "EXPIRED", now);
}

async function fitsSchedule(tx: Tx, offer: Offer, start: Date, now: Date) {
  const { busyStart, busyEnd } = occupiedRange(offer, start);
  const mentor = await tx.mentor.findUniqueOrThrow({ where: { orgId_userId: { orgId: offer.orgId, userId: offer.userId } },
    include: { membership: { include: { organization: true } }, rules: true, timeOff: { where: { start: { lt: busyEnd }, end: { gt: busyStart } } } } });
  const valid = availableStarts({ ...offer, now: +now, zone: mentor.membership.organization.zone, rules: mentor.rules,
    busy: mentor.timeOff.map(range => ({ start: +range.start, end: +range.end })) }, +start);
  return valid.length > 0;
}

function occupiedRange(offer: Offer, start: Date) {
  return { busyStart: new Date(+start - offer.buffer * minute), busyEnd: new Date(+start + (offer.duration + offer.buffer) * minute) };
}

export async function takeSeat(tx: Tx, offer: Offer, start: Date, now: Date, schedule = false) {
  await lockSchedule(tx, offer);
  const { busyStart, busyEnd } = occupiedRange(offer, start);
  const overlap = { userId: offer.userId, releasedAt: null, busyStart: { lt: busyEnd }, busyEnd: { gt: busyStart } };
  await clearExpired(tx, overlap, now);
  let block = await tx.timeBlock.findFirst({ where: { offerId: offer.id, start, releasedAt: null } });
  if (schedule && block && block.capacity > 1) return block;
  if (!await fitsSchedule(tx, offer, start, now)) throw new BookingError("This time is unavailable. Choose another time.");
  if (schedule && offer.capacity === 1) throw new BookingError("Choose a group offer.", 400);
  if (offer.capacity > 1 && !schedule && !block) throw new BookingError("This group session is unavailable.");
  if (offer.capacity === 1 || schedule) {
    if (await tx.timeBlock.findFirst({ where: overlap, select: { id: true } })) throw new BookingError("This time was taken. Choose another time.");
    block = await tx.timeBlock.create({ data: { orgId: offer.orgId, userId: offer.userId, offerId: offer.id, start, busyStart, busyEnd, capacity: offer.capacity } });
  }
  if (!block) throw new BookingError("Session unavailable.");
  if (schedule) return block;
  const seat = await tx.timeBlock.updateMany({ where: { id: block.id, taken: { lt: block.capacity }, releasedAt: null }, data: { taken: { increment: 1 } } });
  if (!seat.count) throw new BookingError("This session is full. Choose another time.");
  return block;
}

export async function reserve(input: Command, actor?: string) {
  const keyHash = "key" in input ? createHash("sha256").update(input.key).digest("hex") : "";
  return db().$transaction(async tx => {
    if (input.action === "status" || input.action === "cancel") {
      const found = await tx.booking.findUnique({ where: { keyHash }, select: { block: { select: { userId: true } } } });
      if (!found) throw new BookingError("Hold unavailable.", 404);
      await lockMentor(tx, found.block.userId);
      const booking = await tx.booking.findUniqueOrThrow({ where: { keyHash } });
      const now = new Date();
      if (booking.state === "HELD" && booking.expiresAt && booking.expiresAt <= now) return receipt(await finish(tx, booking, "EXPIRED", now));
      if (input.action === "cancel") return receipt(await finish(tx, booking, "CANCELLED", now));
      return receipt(booking);
    }

    const offer = await tx.offer.findUnique({ where: { id: input.offerId } });
    if (!offer) throw new BookingError("Offer unavailable.", 404);
    if (input.action !== "hold" && actor !== offer.userId) throw new BookingError("Mentor access required.", 403);
    await lockMentor(tx, offer.userId);
    const now = new Date();
    const start = new Date(input.start);

    if (input.action !== "schedule") {
      const replay = await tx.booking.findUnique({ where: { keyHash }, include: { block: true } });
      if (replay) {
        if (replay.block.offerId !== offer.id || +replay.block.start !== +start || replay.name !== input.name ||
          replay.email !== input.email || replay.zone !== input.zone || replay.manual !== (input.action === "manual")) throw new BookingError("Use a fresh reservation request.");
        if (replay.state === "HELD" && replay.expiresAt && replay.expiresAt <= now) return receipt(await finish(tx, replay, "EXPIRED", now));
        return receipt(replay);
      }
    }
    const block = await takeSeat(tx, offer, start, now, input.action === "schedule");
    if (input.action === "schedule") return { id: block.id, state: "SCHEDULED", expiresAt: null };
    const org = await tx.organization.findUniqueOrThrow({ where: { id: offer.orgId }, select: { policy: true } });
    const policy = policySchema.parse(org.policy);
    if (input.action === "hold" && input.acceptedPolicy && JSON.stringify(input.acceptedPolicy) !== JSON.stringify(policy)) throw new BookingError("Cancellation terms changed. Refresh and review the updated policy.");
    const manual = input.action === "manual";
    const state = manual ? "CONFIRMED" : "HELD";
    const booking = await tx.booking.create({ data: { orgId: offer.orgId, blockId: block.id, manual, state, policy,
      keyHash, name: input.name, email: input.email, zone: input.zone, expiresAt: manual ? null : new Date(Math.min(+now + 10 * minute, +start)),
      events: { create: { state } } } });
    return receipt(booking);
  }, options);
}

// Payment settlement holds the same mentor lock as reserve().
export async function confirmPaidSeat(tx: Tx, bookingId: string, now: Date) {
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { block: { include: { offer: true } } } });
  const { block } = booking;
  if (booking.state === "CONFIRMED") return true;
  if (booking.state === "CANCELLED") return false;
  if (booking.state === "EXPIRED" || !booking.expiresAt || booking.expiresAt <= now) {
    const overlap = { userId: block.userId, releasedAt: null, busyStart: { lt: block.busyEnd }, busyEnd: { gt: block.busyStart } };
    await clearExpired(tx, overlap, now);
    await lockSchedule(tx, block.offer);
    if (!await fitsSchedule(tx, block.offer, block.start, now)) return false;
    if (block.capacity === 1) {
      if (await tx.timeBlock.findFirst({ where: overlap, select: { id: true } })) return false;
      await tx.timeBlock.update({ where: { id: block.id }, data: { releasedAt: null, taken: 1 } });
    } else {
      const seat = await tx.timeBlock.updateMany({ where: { id: block.id, releasedAt: null, taken: { lt: block.capacity } }, data: { taken: { increment: 1 } } });
      if (!seat.count) return false;
    }
  }
  await tx.booking.update({ where: { id: booking.id }, data: { state: "CONFIRMED", expiresAt: null, events: { create: { state: "CONFIRMED" } } } });
  return true;
}

// Bounded cleanup entry point for the Phase 4 job runner. Claim and status
// paths enforce expiry independently of this sweep.
export async function expireDueHolds(limit = 100) {
  const candidates = await db().booking.findMany({ where: { state: "HELD", expiresAt: { lte: new Date() } }, take: limit,
    orderBy: { expiresAt: "asc" }, select: { id: true, block: { select: { userId: true } } } });
  for (const candidate of candidates) {
    await db().$transaction(async tx => {
      await lockMentor(tx, candidate.block.userId);
      const booking = await tx.booking.findUniqueOrThrow({ where: { id: candidate.id } });
      const now = new Date();
      if (booking.expiresAt && booking.expiresAt <= now) await finish(tx, booking, "EXPIRED", now);
    });
  }
}
