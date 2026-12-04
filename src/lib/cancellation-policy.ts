import { z } from "zod";

const hours = z.number().int().min(0).max(8760);
export const policySchema = z.object({
  fullHours: hours, partialHours: hours, partialPercent: z.number().int().min(0).max(100),
  moveHours: hours, maxMoves: z.number().int().min(0).max(20),
}).refine(p => p.fullHours > p.partialHours, "Full refund cutoff must precede the partial refund cutoff.");
export type Policy = z.infer<typeof policySchema>;

export function cancellationTerms(policy: Policy) {
  return `Full refund at least ${policy.fullHours} hours before start; ${policy.partialPercent}% at least ${policy.partialHours} hours before; otherwise zero. Up to ${policy.maxMoves} free moves at least ${policy.moveHours} hours before start.`;
}

export function cancellationQuote(policy: Policy, amount: number, credit: boolean, mentor: boolean, start: number, now: number) {
  const remaining = start - now;
  const full = mentor || remaining >= policy.fullHours * 3600000;
  const percent = full ? 100 : remaining >= policy.partialHours * 3600000 ? policy.partialPercent : 0;
  return { amount: credit ? 0 : Math.round(amount * percent / 100), credits: credit && full ? 1 : 0 };
}
