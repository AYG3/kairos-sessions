import { authorizeJob } from "@/server/job-auth";
import { drainNotifications } from "@/server/notifications/queue";

export async function POST(request: Request) {
  const denied = authorizeJob(request);
  if (denied) return denied;
  if (process.env.REMINDER_MODE !== "capture") return Response.json({ error: "Reminder capture is disabled." }, { status: 503 });
  return Response.json(await drainNotifications());
}
