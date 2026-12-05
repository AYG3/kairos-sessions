import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { calendarConfigured, calendarRedirect, calendarScope, seal } from "@/server/google-calendar";

export async function POST(request: Request) {
  if (!calendarConfigured()) return new Response(null, { status: 503 });
  const base = new URL(process.env.BETTER_AUTH_URL!);
  if (request.headers.get("origin") !== base.origin) return new Response(null, { status: 403 });
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const form = await request.formData();
  if (form.get("intent") === "disconnect") {
    await db().googleCalendarConnection.deleteMany({ where: { userId: session.user.id } });
    return NextResponse.redirect(new URL("/studio?section=workspace&calendar=disconnected", base), 303);
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: calendarRedirect(),
    response_type: "code", scope: calendarScope, access_type: "offline", prompt: "consent", state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
  const result = NextResponse.redirect(url, 303);
  result.cookies.set("kairos-calendar", seal(JSON.stringify({ user: session.user.id, state, verifier, expires: Date.now() + 600000 })),
    { httpOnly: true, secure: base.protocol === "https:", path: "/api/studio/google-calendar/callback", sameSite: "lax", maxAge: 600 });
  return result;
}
