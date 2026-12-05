import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const runtime = globalThis as typeof globalThis & { kairosDatabase?: PrismaClient };

export function db() {
  if (runtime.kairosDatabase) return runtime.kairosDatabase;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Database connection is missing.");
  const ca = process.env.DATABASE_SSL_CA;
  if (ca) {
    const url = new URL(connectionString);
    // node-postgres gives TLS query parameters precedence over the ssl object.
    for (const parameter of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey"]) url.searchParams.delete(parameter);
    return runtime.kairosDatabase = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url.href, connectionTimeoutMillis: 3000, ssl: { ca, rejectUnauthorized: true } }),
    });
  }
  return runtime.kairosDatabase = new PrismaClient({ adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 3000 }) });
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
