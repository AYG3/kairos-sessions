import { db } from "../db";
import { settle } from "./checkout";
import { reconcileRefunds } from "./refunds";

// Lease a small batch by advancing its check time before contacting Paystack.
// Failed or interrupted checks become eligible again on a later invocation.
export async function reconcilePayments() {
  const rows = await db().$queryRaw<{ reference: string }[]>`
    WITH due AS (
      SELECT reference FROM "Payment"
      WHERE state = 'PENDING'
        AND ("lastCheckedAt" IS NULL OR "lastCheckedAt" < now() - interval '15 minutes')
      ORDER BY "lastCheckedAt" NULLS FIRST, "createdAt"
      LIMIT 10 FOR UPDATE SKIP LOCKED
    )
    UPDATE "Payment" p SET "lastCheckedAt" = now()
    FROM due WHERE p.reference = due.reference RETURNING p.reference
  `;
  const outcomes = await Promise.allSettled(rows.map(row => settle(row.reference)));
  const refundsChecked = await reconcileRefunds();
  return { checked: rows.length, refundsChecked, failed: outcomes.filter(outcome => outcome.status === "rejected").length };
}
