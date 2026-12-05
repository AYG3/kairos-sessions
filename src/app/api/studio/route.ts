import { auth } from "@/server/auth";
import { commandSchema } from "@/server/tenancy/input";
import { applyCommand, isConflict, StudioError, workspaces } from "@/server/tenancy/studio";

export async function GET(request: Request) {
  const requestHeaders = request.headers;
  const session = await auth().api.getSession({ headers: requestHeaders });
  if (!session) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  return Response.json({ user: { id: session.user.id, name: session.user.name }, spaces: await workspaces(session.user.id) },
    { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const studioOrigin = new URL(process.env.BETTER_AUTH_URL || request.url).origin;
  if (request.headers.get("origin") !== studioOrigin || !request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Invalid request origin or content type." }, { status: 403 });
  }
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  const parsed = commandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  try {
    return Response.json({ orgId: await applyCommand(session.user, parsed.data) });
  } catch (error) {
    if (error instanceof StudioError) return Response.json({ error: error.message }, { status: error.status });
    if (isConflict(error)) return Response.json({ error: "That address or membership already exists." }, { status: 409 });
    throw error;
  }
}
