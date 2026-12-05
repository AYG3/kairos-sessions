import { randomUUID } from "node:crypto";
import { db } from "../db";

type Claim = { id: string; lease: string; attempts: number };
const maxAttempts = 5;
const subjects: Record<string, string> = { confirmation: "Booking confirmed", moved: "Session rescheduled",
  cancelled: "Booking cancelled", meeting_link: "Your Google Meet link" };

function eligible(job: { kind: string; sessionStart: Date; booking: { state: string; block: { start: Date } } }) {
  return job.booking.state === (job.kind === "cancelled" ? "CANCELLED" : "CONFIRMED") &&
    +job.sessionStart === +job.booking.block.start && +job.sessionStart > Date.now();
}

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
    if (!eligible(job)) return "superseded" as const;
    if (claim.attempts > maxAttempts) return "dead" as const;
    const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: booking.zone }).format(job.sessionStart);
    const subject = subjects[job.kind] ?? "Session reminder";
    await tx.notificationCapture.create({ data: { jobId: job.id, text: subject + " · " + booking.block.offer.title + " · " + time + " (" + booking.zone + ")" } });
    return "captured" as const;
  });
}

async function deliver(claim: Claim) {
  const database = db();
  const job = await database.notificationJob.findUniqueOrThrow({ where: { id: claim.id }, include: {
    booking: { include: { block: { include: { offer: true, googleEvent: true } } } },
  } });
  if (job.providerId) return "accepted" as const;
  if (job.submissionStartedAt) return "review" as const;
  if (!eligible(job)) return "superseded" as const;
  const { booking } = job;
  const { googleEvent } = booking.block;
  if (job.kind !== "cancelled" && googleEvent && !googleEvent.meetUrl && !googleEvent.error &&
      claim.attempts < 3) return "retry" as const;
  const now = new Date();
  const where = { id: claim.id, lease: claim.lease, status: "leased", leaseUntil: { gt: now } };
  const marked = await database.notificationJob.updateMany({ where: { ...where, submissionStartedAt: null }, data: { submissionStartedAt: now } });
  if (!marked.count) return "stale" as const;
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: booking.zone }).format(job.sessionStart);
  const subject = subjects[job.kind] ?? "Session reminder";
  const textContent = subject + "\n" + booking.block.offer.title + "\n" + time + " (" + booking.zone + ")" +
    (job.kind !== "cancelled" && googleEvent?.meetUrl ? "\nJoin on Google Meet: " + googleEvent.meetUrl : "");
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ sender: { name: "Kairos Sessions", email: process.env.BREVO_FROM_EMAIL }, to: [{ email: booking.email }],
        subject, textContent, tags: [job.id] }) });
    if (response.status === 429) {
      await database.notificationJob.updateMany({ where, data: { submissionStartedAt: null } });
      return "retry" as const;
    }
    if (response.status >= 500) return "review" as const;
    if (!response.ok) return "dead" as const;
    const data = await response.json();
    if (typeof data.messageId !== "string") return "review" as const;
    await database.notificationJob.updateMany({ where: { id: job.id, providerId: null }, data: { providerId: data.messageId.replace(/^<|>$/g, "") } });
    return "accepted" as const;
  } catch { return "review" as const; }
}

export async function finishClaim(claim: Claim, outcome: "captured" | "accepted" | "review" | "superseded" | "dead" | "retry") {
  const retry = outcome === "retry" && claim.attempts < maxAttempts;
  return db().notificationJob.updateMany({ where: { id: claim.id, status: "leased", lease: claim.lease, leaseUntil: { gt: new Date() } },
    data: { lease: null, leaseUntil: null, status: retry ? "queued" : outcome === "retry" ? "dead" : outcome,
      ...(retry && { dueAt: new Date(Date.now() + 30000 * 2 ** (claim.attempts - 1)) }) } });
}

export async function drainNotifications(mode: "capture" | "send" = "capture") {
  const claims = await claimDue();
  for (const claim of claims) {
    let outcome;
    try { outcome = await (mode === "send" ? deliver(claim) : capture(claim)); }
    catch { await finishClaim(claim, "retry"); continue; }
    if (outcome !== "stale") await finishClaim(claim, outcome);
  }
  return { claimed: claims.length };
}
