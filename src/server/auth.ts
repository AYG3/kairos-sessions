import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { db } from "./db";

function configure() {
  return betterAuth({
    database: prismaAdapter(db(), { provider: "postgresql" }),
    emailAndPassword: { enabled: true },
    socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? {
      google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET },
    } : {},
    account: { encryptOAuthTokens: true, accountLinking: { disableImplicitLinking: true } },
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
  });
}

let instance: ReturnType<typeof configure> | undefined;
export function auth() {
  return instance ??= configure();
}
