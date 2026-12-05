import { authorizeJob } from "@/server/job-auth";
import { drainNotifications } from "@/server/notifications/queue";

export async function POST(request: Request) {
  const denied = authorizeJob(request);
  if (denied) return denied;
  const mode = process.env.REMINDER_MODE;
  if (mode !== "capture" && (mode !== "send" || !process.env.BREVO_FROM_EMAIL || !process.env.BREVO_API_KEY))
    return Response.json({ error: "Reminder delivery is not configured." }, { status: 503 });
  return Response.json(await drainNotifications(mode));
}
