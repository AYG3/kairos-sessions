import { createHash, timingSafeEqual } from "node:crypto";

export function authorizeJob(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return new Response(null, { status: 503 });
  const hash = (text: string) => createHash("sha256").update(text).digest();
  if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash("Bearer " + secret))) return new Response(null, { status: 401 });
}
