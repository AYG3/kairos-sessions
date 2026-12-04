import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { z } from "zod";

export async function GET(request: Request) {
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const org = z.uuid().safeParse(new URL(request.url).searchParams.get("orgId"));
  if (!org.success) return new Response(null, { status: 400 });
  const scope = { booking: { orgId: org.data, block: { userId: session.user.id } } };
  const rows = await db().notificationJob.findMany({ where: scope, orderBy: [{ dueAt: "desc" }, { id: "desc" }], take: 30,
    select: { id: true, kind: true, dueAt: true, status: true, capture: { select: { text: true } }, booking: { select: { name: true } } } });
  const dead = await db().notificationJob.count({ where: { ...scope, status: "dead" } });
  return Response.json({ rows, dead }, { headers: { "Cache-Control": "private, no-store" } });
}
