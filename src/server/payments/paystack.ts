import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export class CheckoutError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export type Initialization = { reference: string; email: string; amount: number; currency: string; subaccount: string; callback_url: string };
const verification = z.object({ id: z.number().int().positive().optional(), reference: z.string(), amount: z.number().int(), currency: z.string(), status: z.string(), domain: z.string() });
export interface PaymentProvider {
  initialize(input: Initialization): Promise<string>;
  verify(reference: string): Promise<z.infer<typeof verification>>;
}

function secret() {
  const key = process.env.PAYSTACK_TEST_SECRET_KEY;
  if (!key?.startsWith("sk_test_")) throw new CheckoutError("Test checkout has not been configured.", 503);
  return key;
}

export function validSignature(body: Buffer, signature: string | null) {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret()).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

async function request(path: string, payload?: Initialization | { transaction: string; amount: number; currency: string; merchant_note: string }) {
  const response = await fetch("https://api.paystack.co" + path, {
    method: payload ? "POST" : "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    headers: { Authorization: "Bearer " + secret(), "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const envelope = z.object({ status: z.literal(true), data: z.unknown() }).safeParse(await response.json());
  if (!response.ok || !envelope.success) throw new CheckoutError("Paystack could not complete this request. Check your payment status before trying again.", 502);
  return envelope.data.data;
}

export const paystack: PaymentProvider = {
  async initialize(input) {
    const data = z.object({ reference: z.literal(input.reference), authorization_url: z.url() }).parse(await request("/transaction/initialize", input));
    const url = new URL(data.authorization_url);
    if (url.origin !== "https://checkout.paystack.com") throw new CheckoutError("Unexpected checkout destination.", 502);
    return url.href;
  },
  async verify(reference) {
    return verification.parse(await request("/transaction/verify/" + encodeURIComponent(reference)));
  },
};

const refundRecord = z.object({
  id: z.number().int().positive(), status: z.string(), amount: z.number().int(),
  currency: z.string(), merchant_note: z.string(), domain: z.literal("test").optional(),
});
export async function providerRefund(reference: string, amount: number, currency: string, operation: "create" | "find", providerId: string | null) {
  const note = "Kairos refund " + reference;
  let record;
  if (operation === "create") {
    record = refundRecord.parse(await request("/refund", { transaction: reference, amount, currency, merchant_note: note }));
  } else if (providerId) {
    record = refundRecord.parse(await request("/refund/" + encodeURIComponent(providerId)));
    if (String(record.id) !== providerId) throw new CheckoutError("Refund ID mismatch.", 502);
  } else {
    const transaction = await paystack.verify(reference);
    if (!transaction.id || transaction.reference !== reference || transaction.domain !== "test") throw new CheckoutError("Refund lookup unavailable.", 502);
    const list = z.array(refundRecord).parse(await request("/refund?transaction=" + transaction.id));
    const matches = list.filter(row => row.merchant_note === note);
    if (matches.length > 1) throw new CheckoutError("Refund requires manual review.", 502);
    record = matches[0];
    if (!record) return null;
  }
  if (record.merchant_note !== note || record.currency !== currency || record.amount !== amount) throw new CheckoutError("Refund verification mismatch.", 502);
  return record;
}
