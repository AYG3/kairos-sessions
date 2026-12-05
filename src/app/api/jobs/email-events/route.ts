import { authorizeJob } from "@/server/job-auth";
import { db } from "@/server/db";
import { z } from "zod";

const event = z.object({ event: z.string(), "message-id": z.string().optional(),
  tags: z.array(z.string()).optional(), tag: z.string().optional() });

export async function POST(request: Request) {
  const denied = authorizeJob(request, process.env.BREVO_WEBHOOK_SECRET ?? "");
  if (denied) return denied;
  const parsed = event.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const value = parsed.data;
  const status = value.event === "delivered" ? "delivered" :
    ["hard_bounce", "blocked", "invalid", "error"].includes(value.event) ? "bounced" : null;
  const id = (value.tags ?? [value.tag ?? ""]).find(tag => z.uuid().safeParse(tag).success);
  const providerId = value["message-id"]?.replace(/^<|>$/g, "");
  if (status && providerId) {
    await db().notificationJob.updateMany({ where: {
      status: { in: ["accepted", "review", "leased"] },
      OR: [{ providerId }, ...(id ? [{ id, providerId: null, submissionStartedAt: { not: null } }] : [])],
    }, data: { providerId, status, lease: null, leaseUntil: null } });
  }
  return new Response(null, { status: 204 });
}
