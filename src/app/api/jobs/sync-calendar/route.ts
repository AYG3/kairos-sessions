import { calendarConfigured, drainCalendar } from "@/server/google-calendar";
import { authorizeJob } from "@/server/job-auth";

export async function POST(request: Request) {
  const denied = authorizeJob(request);
  if (denied) return denied;
  if (!calendarConfigured()) return new Response(null, { status: 503 });
  return Response.json(await drainCalendar());
}
