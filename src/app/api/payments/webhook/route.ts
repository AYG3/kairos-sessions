import { z } from "zod";
import { processChargeNotice } from "@/server/payments/checkout";
import { validSignature } from "@/server/payments/paystack";
import { advanceRefund } from "@/server/payments/refunds";

export async function POST(request: Request) {
  const body = Buffer.from(await request.arrayBuffer());
  if (!validSignature(body, request.headers.get("x-paystack-signature"))) return new Response(null, { status: 401 });
  let payload;
  try { payload = JSON.parse(body.toString("utf8")); } catch { return new Response(null, { status: 400 }); }
  if (typeof payload?.event === "string" && payload.event.startsWith("refund.")) {
    const reference = payload.data?.transaction_reference ?? payload.data?.transaction?.reference;
    if (typeof reference === "string" && reference.length <= 200) await advanceRefund(reference, true);
    return new Response(null, { status: 200 });
  }
  if (payload?.event !== "charge.success") return new Response(null, { status: 200 });
  const data = z.object({ reference: z.string().min(1).max(200) }).safeParse(payload.data);
  if (!data.success) return new Response(null, { status: 400 });
  try { await processChargeNotice(body, data.data.reference); }
  catch { return new Response(null, { status: 503 }); }
  return new Response(null, { status: 200 });
}
