import { z } from "zod";
import { auth } from "@/server/auth";
import { db } from "@/server/db";

export async function GET(request: Request) {
  const requestHeaders = request.headers;
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return new Response(null, { status: 401 });
  const org = z.uuid().safeParse(new URL(request.url).searchParams.get("org"));
  if (!org.success) return new Response(null, { status: 400 });
  const owner = await db().membership.findUnique({ where: { orgId_userId: { orgId: org.data, userId: session.user.id } } });
  if (owner?.role !== "OWNER") return new Response(null, { status: 403 });
  const items = await db().payment.findMany({ where: { orgId: org.data, OR: [{ state: "REVIEW" }, { refund: { is: { state: { not: "SETTLED" } } } }] },
    orderBy: { createdAt: "desc" }, take: 50, select: { reference: true, currency: true, amount: true, reviewReason: true, refund: { select: { amount: true, state: true } } } });
  return Response.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
