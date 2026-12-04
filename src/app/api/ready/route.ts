import { connection } from "next/server";
import { checkDatabase } from "@/server/db";
import { reportDatabaseFailure } from "@/server/monitoring";

export async function GET() {
  await connection();
  let ready = false;
  try {
    ready = await checkDatabase();
  } catch {
    await reportDatabaseFailure();
  }
  return Response.json({ ready }, {
    status: ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
