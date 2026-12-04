import { validateEnvironment } from "../src/server/config.mjs";

validateEnvironment(process.env);
console.log("Configured environment values passed format checks.");
for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DATABASE_URL", "DIRECT_URL", "SENTRY_DSN"]) {
  console.log(key + (process.env[key] ? " configured" : " pending"));
}
