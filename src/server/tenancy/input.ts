import { DateTime, IANAZone } from "luxon";
import { addressError } from "../../lib/workspace-address";
import { z } from "zod";
import { policySchema } from "../../lib/cancellation-policy";

const label = z.string().trim().min(1).max(80);
const orgId = z.uuid();
const quarter = z.number().int().multipleOf(15);
const zone = z.string().max(80).refine(value => IANAZone.isValidZone(value), "Choose an IANA time zone.");
const day = z.iso.date().refine(value => DateTime.fromISO(value).isValid);
const rule = z.object({
  weekday: z.number().int().min(1).max(7),
  startMinute: quarter.min(0).max(1425),
  endMinute: quarter.min(0).max(1440),
  isBreak: z.boolean(),
}).refine(value => value.startMinute !== value.endMinute, "Choose distinct start and end times.");

export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skipAvailability"), orgId }),
  z.object({ action: z.literal("currency"), orgId, currency: z.enum(["NGN", "USD"]) }),
  z.object({ action: z.literal("policy"), orgId, policy: policySchema }),
  z.object({ action: z.literal("package"), orgId, offerId: z.uuid(), size: z.number().int().min(2).max(100), price: z.number().int().positive().max(2147483647), acceptTerms: z.literal(true) }),
  z.object({ action: z.literal("payout"), orgId, code: z.string().trim().regex(/^ACCT_[a-zA-Z0-9]{4,64}$/, "Enter the Paystack test subaccount code.") }),
  z.object({ action: z.literal("create"), name: label, zone,
    slug: z.string().superRefine((value, ctx) => {
      const message = addressError(value);
      if (message) ctx.addIssue({ code: "custom", message });
    }),
  }),
  z.object({ action: z.literal("member"), orgId, memberId: z.string().min(1).max(128) }),
  z.object({ action: z.literal("schedule"), orgId, displayName: label,
    rules: z.array(rule).max(60),
    timeOff: z.array(z.object({ first: day, last: day }).refine(value => value.last >= value.first, "Check the time-off dates.")).max(32),
  }),
  z.object({ action: z.literal("publish"), orgId, title: label, currency: z.enum(["NGN", "USD"]).default("NGN"),
    capacity: z.number().int().min(1).max(200).optional(),
    priceMinor: z.number().int().min(0).max(2147483647), duration: quarter.min(15).max(480),
    buffer: quarter.min(0).max(120), notice: z.number().int().min(0).max(43200), horizon: z.number().int().min(1).max(90),
  }),
]);

export type StudioCommand = z.infer<typeof commandSchema>;
