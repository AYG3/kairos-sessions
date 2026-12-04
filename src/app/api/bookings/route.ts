import { auth } from "@/server/auth";
import { Prisma } from "@prisma/client";
import { BookingError, requestSchema, reserve } from "@/server/booking/reservations";

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "JSON required." }, { status: 415 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Check the session time and contact details." }, { status: 400 });
  let actor: string | undefined;
  if (parsed.data.action === "manual" || parsed.data.action === "schedule") {
    if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL || request.url).origin) return Response.json({ error: "Invalid origin." }, { status: 403 });
    actor = (await auth().api.getSession({ headers: request.headers }))?.user.id;
    if (!actor) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  }
  try {
    return Response.json(await reserve(parsed.data, actor), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof BookingError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return Response.json({ error: "This reservation request was already used." }, { status: 409 });
    }
    throw error;
  }
}
