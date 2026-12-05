import { DateTime } from "luxon";
import { z } from "zod";
import { auth } from "@/server/auth";
import { db } from "@/server/db";

const filters = z.object({ org: z.uuid(), day: z.iso.date().optional(), session: z.uuid().optional() });
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const requestHeaders = request.headers;
  const user = (await auth().api.getSession({ headers: requestHeaders }))?.user;
  if (!user) return new Response(null, { status: 401 });
  const params = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return new Response(null, { status: 400 });
  const { org: orgId, day, session } = params.data;
  const scope = { orgId, userId: user.id };
  const member = await db().membership.findUnique({ where: { orgId_userId: scope }, select: { organization: { select: { zone: true } } } });
  if (!member) return new Response(null, { status: 403 });
  if (session) {
    const block = await db().timeBlock.findFirst({ where: { ...scope, id: session, releasedAt: null },
      select: { bookings: { where: { state: "CONFIRMED" }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true } } } });
    return block ? Response.json(block.bookings, { headers }) : new Response(null, { status: 404 });
  }
  const zone = member.organization.zone;
  const start = (day ? DateTime.fromISO(day, { zone }) : DateTime.now().setZone(zone)).startOf("week");
  if (!start.isValid) return new Response(null, { status: 400 });
  const blocks = await db().timeBlock.findMany({ where: { ...scope, releasedAt: null,
    start: { gte: start.toJSDate(), lt: start.plus({ weeks: 1 }).toJSDate() },
    OR: [{ capacity: { gt: 1 } }, { bookings: { some: { state: "CONFIRMED" } } }] },
    orderBy: [{ start: "asc" }, { id: "asc" }], select: { id: true, start: true, capacity: true, offer: { select: { title: true } },
      googleEvent: { select: { meetUrl: true, error: true, revision: true, syncedRevision: true } },
      _count: { select: { bookings: { where: { state: "CONFIRMED" } } } } } });
  return Response.json({ week: start.toISODate(), asOf: new Date(), sessions: blocks.map(b => ({
    id: b.id, title: b.offer.title, start: b.start, capacity: b.capacity, confirmed: b._count.bookings, google: b.googleEvent,
  })) }, { headers });
}
