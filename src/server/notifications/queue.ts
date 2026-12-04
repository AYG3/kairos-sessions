import { randomUUID } from "node:crypto";
import { db } from "../db";

type Claim = { id: string; lease: string; attempts: number };
const maxAttempts = 5;

export async function claimDue(): Promise<Claim[]> {
  const token = randomUUID();
  return db().$queryRaw`
    WITH due AS (
      SELECT id FROM "NotificationJob"
      WHERE (status = 'queued' AND "dueAt" <= now()) OR (status = 'leased' AND "leaseUntil" <= now())
      ORDER BY "dueAt", id LIMIT 20 FOR UPDATE SKIP LOCKED
    )
    UPDATE "NotificationJob" j SET status = 'leased', lease = ${token}::uuid,
      "leaseUntil" = now() + interval '2 minutes', attempts = attempts + 1
    FROM due WHERE j.id = due.id RETURNING j.id, j.lease, j.attempts`;
}

// A capture stands in for an idempotent provider. Its stable key survives a
// crash after acceptance and before the separate queue acknowledgement.
export async function capture(claim: Claim) {
  return db().$transaction(async tx => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "NotificationJob" WHERE id = ${claim.id}::uuid AND lease = ${claim.lease}::uuid
      AND status = 'leased' AND "leaseUntil" > now() FOR UPDATE`;
    if (!locked.length) return "stale" as const;
    const job = await tx.notificationJob.findUniqueOrThrow({ where: { id: claim.id },
      include: { capture: true, booking: { include: { block: { include: { offer: true } } } } } });
    if (job.capture) return "captured" as const;
    const { booking } = job;
    if (booking.state !== "CONFIRMED" || +job.sessionStart !== +booking.block.start || +job.sessionStart <= Date.now()) return "superseded" as const;
    if (claim.attempts > maxAttempts) return "dead" as const;
    const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: booking.zone }).format(job.sessionStart);
    const subject = job.kind === "confirmation" ? "Booking confirmed" : "Session reminder";
    await tx.notificationCapture.create({ data: { jobId: job.id, text: subject + " · " + booking.block.offer.title + " · " + time + " (" + booking.zone + ")" } });
    return "captured" as const;
  });
}

export async function finishClaim(claim: Claim, outcome: "captured" | "superseded" | "dead" | "retry") {
  const retry = outcome === "retry" && claim.attempts < maxAttempts;
  return db().notificationJob.updateMany({ where: { id: claim.id, status: "leased", lease: claim.lease, leaseUntil: { gt: new Date() } },
    data: { lease: null, leaseUntil: null, status: retry ? "queued" : outcome === "retry" ? "dead" : outcome,
      ...(retry && { dueAt: new Date(Date.now() + 30000 * 2 ** (claim.attempts - 1)) }) } });
}

export async function drainNotifications() {
  const claims = await claimDue();
  for (const claim of claims) {
    let outcome;
    try { outcome = await capture(claim); }
    catch { await finishClaim(claim, "retry"); continue; }
    if (outcome !== "stale") await finishClaim(claim, outcome);
  }
  return { claimed: claims.length };
}
