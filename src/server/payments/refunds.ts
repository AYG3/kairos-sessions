import type { RefundState } from "@prisma/client";
import { db } from "../db";
import { providerRefund } from "./paystack";

// Commit the submission claim before the network call. An uncertain outcome is
// resolved by lookup using the merchant note, never by a second POST.
export async function advanceRefund(reference: string, notification = false) {
  const database = db();
  const row = await database.refundObligation.findUnique({ where: { reference }, include: { payment: { select: { orgId: true, currency: true } } } });
  if (!row || row.state === "SETTLED" || row.state === "FAILED") return;
  const now = new Date();
  if (row.checkedAt && +now - +row.checkedAt < 15000 && !(notification && row.providerId && row.state === "PENDING")) return;
  const submit = row.state === "REQUESTED";
  const claimed = await database.refundObligation.updateMany({
    where: { reference, state: row.state, checkedAt: row.checkedAt },
    data: { checkedAt: now, state: submit ? "SUBMITTING" : row.state },
  });
  if (!claimed.count) return;
  let next: RefundState = "REVIEW";
  let providerId = row.providerId;
  try {
    const record = await providerRefund(reference, row.amount, row.payment.currency, submit ? "create" : "find", providerId);
    if (record) {
      providerId = String(record.id);
      if (record.status === "processed") next = "SETTLED";
      else if (record.status === "failed") next = "FAILED";
      else if (["pending", "processing"].includes(record.status)) next = "PENDING";
    }
  } catch {
    // A timeout or unreadable response can follow an accepted refund.
    // Keep the durable obligation and let reconciliation verify the provider.
  }
  await database.$transaction(async tx => {
    const changed = await tx.refundObligation.updateMany({ where: { reference, checkedAt: now, state: submit ? "SUBMITTING" : row.state }, data: { state: next, providerId } });
    if (changed.count && next !== row.state) await tx.policyAudit.create({ data: {
      orgId: row.payment.orgId, actor: "paystack-test", action: "REFUND_" + next, details: { reference, amount: row.amount, providerId },
    } });
  });
}

export async function reconcileRefunds() {
  const due = await db().refundObligation.findMany({ where: { state: { in: ["REQUESTED", "SUBMITTING", "PENDING", "REVIEW"] },
    OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(Date.now() - 15000) } }] },
    orderBy: [{ checkedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }], take: 10, select: { reference: true } });
  await Promise.all(due.map(row => advanceRefund(row.reference)));
  return due.length;
}
