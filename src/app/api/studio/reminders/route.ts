import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { z } from "zod";

export async function GET(request: Request) {
  const requestHeaders = request.headers;
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return new Response(null, { status: 401 });
  const org = z.uuid().safeParse(new URL(request.url).searchParams.get("orgId"));
  if (!org.success) return new Response(null, { status: 400 });
  const scope = { booking: { orgId: org.data, block: { userId: session.user.id } } };
  const rows = await db().notificationJob.findMany({ where: scope, orderBy: [{ dueAt: "desc" }, { id: "desc" }], take: 30,
    select: { id: true, kind: true, dueAt: true, status: true, capture: { select: { text: true } }, booking: { select: { name: true } } } });
  const dead = await db().notificationJob.count({ where: { ...scope, status: "dead" } });
  return Response.json({ rows, dead }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL ?? request.url).origin)
    return new Response(null, { status: 403 });
  const id = z.uuid().safeParse((await request.json().catch(() => null))?.id);
  if (!id.success) return new Response(null, { status: 400 });
  const queued = await db().$executeRaw`
    UPDATE "NotificationJob" j SET status = 'queued', attempts = 0, "dueAt" = now(),
      "submissionStartedAt" = NULL
    FROM "Booking" b JOIN "TimeBlock" t ON t.id = b."blockId"
    WHERE j.id = ${id.data}::uuid AND j."bookingId" = b.id AND t."userId" = ${session.user.id}
      AND b.state = 'CONFIRMED' AND j.kind IN ('confirmation','moved')
      AND j."sessionStart" = t.start AND t.start > now() AND j."providerId" IS NULL
      AND j.status IN ('dead','queued','paused','captured')
  `;
  return queued ? new Response(null, { status: 204 }) :
    Response.json({ error: "This confirmation is already processing, accepted, or no longer current." }, { status: 409 });
}
