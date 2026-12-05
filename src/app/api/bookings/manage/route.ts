import { z } from "zod";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { BookingError } from "@/server/booking/reservations";
import { manageBooking, managementSchema } from "@/server/booking/manage";

export async function GET(request: Request) {
  const requestHeaders = request.headers;
  const user = (await auth().api.getSession({ headers: requestHeaders }))?.user;
  if (!user) return new Response(null, { status: 401 });
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("org"));
  if (!id.success) return new Response(null, { status: 400 });
  const items = await db().booking.findMany({ where: { orgId: id.data, state: "CONFIRMED", block: { userId: user.id, start: { gt: new Date() } } },
    select: { id: true, name: true, block: { select: { start: true, offer: { select: { title: true } } } } }, orderBy: { block: { start: "asc" } }, take: 100 });
  return Response.json(items, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const parsed = managementSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Check the booking details." }, { status: 400 });
  let actor;
  if ("id" in parsed.data && parsed.data.id) {
    if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL || request.url).origin) return new Response(null, { status: 403 });
    actor = (await auth().api.getSession({ headers: request.headers }))?.user.id;
    if (!actor) return new Response(null, { status: 401 });
  }
  try { return Response.json(await manageBooking(parsed.data, actor), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) {
    if (error instanceof BookingError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
