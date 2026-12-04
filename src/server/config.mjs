export function validateEnvironment(env) {
  const invalid = [];
  for (const key of ["DATABASE_URL", "DIRECT_URL", "NEXT_PUBLIC_SUPABASE_URL", "BETTER_AUTH_URL", "SENTRY_DSN"]) {
    if (!env[key]) continue;
    const url = URL.parse(env[key]);
    const protocols = key === "DATABASE_URL" || key === "DIRECT_URL"
      ? ["postgres:", "postgresql:"] : ["http:", "https:"];
    if (!url?.hostname || !protocols.includes(url.protocol)) invalid.push(key);
  }
  if (env.BETTER_AUTH_SECRET && env.BETTER_AUTH_SECRET.length < 32) invalid.push("BETTER_AUTH_SECRET");
  if (env.PAYSTACK_TEST_SECRET_KEY && !env.PAYSTACK_TEST_SECRET_KEY.startsWith("sk_test_")) invalid.push("PAYSTACK_TEST_SECRET_KEY");
  if (invalid.length) throw new Error("Check environment variables: " + invalid.join(", "));
}
