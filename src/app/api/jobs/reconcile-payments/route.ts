import { authorizeJob } from "@/server/job-auth";
import { reconcilePayments } from "@/server/payments/reconcile";

export async function POST(request: Request) {
  const denied = authorizeJob(request);
  if (denied) return denied;
  const report = await reconcilePayments();
  return Response.json(report, { status: report.failed ? 503 : 200 });
}
