import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const runtime = globalThis as typeof globalThis & { kairosDatabase?: PrismaClient };

export function db() {
  if (!process.env.DATABASE_URL) throw new Error("Database connection is missing.");
  return runtime.kairosDatabase ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 }),
  });
}

export async function checkDatabase() {
  if (!process.env.DATABASE_URL) return false;
  const database = db();
  await Promise.all([
    database.organization.findFirst({ select: { id: true } }),
    database.user.findFirst({ select: { id: true } }),
    database.account.findFirst({ select: { id: true } }),
    database.session.findFirst({ select: { id: true } }),
  ]);
  return true;
}
