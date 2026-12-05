import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://127.0.0.1:3100", channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: {
    command: "node --import ./tests/fixtures/paystack.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100", url: "http://127.0.0.1:3100",
    env: { BETTER_AUTH_URL: "http://127.0.0.1:3100", BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      PAYSTACK_TEST_SECRET_KEY: "sk_test_kairos_fixture", CRON_SECRET: "disposable-local-scheduler-fixture",
      BREVO_WEBHOOK_SECRET: "disposable-email-webhook-fixture", REMINDER_MODE: "capture" },
  },
});
