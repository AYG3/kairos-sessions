import { auth } from "@/server/auth";
import { connection } from "next/server";

async function handle(request: Request) {
  await connection();
  return auth().handler(request);
}

export { handle as GET, handle as POST };
