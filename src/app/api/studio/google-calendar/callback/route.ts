import { connection, NextRequest, NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { calendarConfigured, calendarRedirect, calendarScope, googleToken, seal, unseal } from "@/server/google-calendar";

export async function GET(request: NextRequest) {
  await connection();
  if (!calendarConfigured()) return new Response(null, { status: 503 });
  const destination = new URL("/studio?section=workspace", process.env.BETTER_AUTH_URL);
  try {
    const session = await auth().api.getSession({ headers: request.headers });
    const payload = JSON.parse(unseal(request.cookies.get("kairos-calendar")?.value ?? ""));
    const code = request.nextUrl.searchParams.get("code");
    if (!session || payload.user !== session.user.id || payload.expires <= Date.now() ||
        payload.state !== request.nextUrl.searchParams.get("state") || !code) throw new Error("Invalid consent response");
    const token = await googleToken({ grant_type: "authorization_code", code, code_verifier: payload.verifier, redirect_uri: calendarRedirect() });
    if (typeof token.refresh_token !== "string" || !token.scope?.split(" ").includes(calendarScope)) throw new Error("Calendar authorization missing");
    const refreshToken = seal(token.refresh_token);
    await db().$transaction(async tx => {
      await tx.googleCalendarConnection.upsert({ where: { userId: session.user.id }, create: { userId: session.user.id, refreshToken }, update: { refreshToken } });
      await tx.$executeRaw`
        INSERT INTO "GoogleCalendarEvent" ("blockId")
        SELECT t.id FROM "TimeBlock" t WHERE t."userId" = ${session.user.id} AND t.start > now() AND t."releasedAt" IS NULL
        AND (t.capacity > 1 OR EXISTS (SELECT 1 FROM "Booking" b WHERE b."blockId" = t.id AND b.state = 'CONFIRMED'))
        ON CONFLICT ("blockId") DO UPDATE SET revision = "GoogleCalendarEvent".revision + 1, "dueAt" = now(), attempts = 0,
          error = NULL, "meetUrl" = NULL`;
    });
    destination.searchParams.set("calendar", "connected");
  } catch { destination.searchParams.set("calendar", "error"); }
  const response = NextResponse.redirect(destination);
  response.cookies.set("kairos-calendar", "", { path: "/api/studio/google-calendar/callback", maxAge: 0 });
  return response;
}
