import { z } from "zod";
import { initializeCheckout, paymentStatus } from "@/server/payments/checkout";
import { CheckoutError } from "@/server/payments/paystack";

export async function POST(request: Request) {
  const input = z.object({ action: z.enum(["checkout", "status"]), key: z.uuidv4(), bundle: z.boolean().optional(),
    accepted: z.object({ amount: z.number().int().positive(), units: z.number().int().min(2) }).optional(),
  }).safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Invalid booking request." }, { status: 400 });
  try {
    const data = input.data.action === "checkout" ? await initializeCheckout(input.data.key, input.data.bundle, input.data.accepted) : await paymentStatus(input.data.key);
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const known = error instanceof CheckoutError;
    return Response.json({ error: known ? error.message : "Could not verify checkout. Try again shortly." }, { status: known ? error.status : 503 });
  }
}
