import * as Sentry from "@sentry/node";

let initialized = false;

export async function reportDatabaseFailure() {
  if (!process.env.SENTRY_DSN) return;
  if (!initialized) {
    Sentry.init({ dsn: process.env.SENTRY_DSN, defaultIntegrations: false });
    initialized = true;
  }
  Sentry.captureMessage("Kairos database readiness check failed", "error");
  await Sentry.flush(1500);
}
