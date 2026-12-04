import { expect, test } from "vitest";
import { validateEnvironment } from "../../src/server/config.mjs";

test("a local prototype runs without paid integrations", () => {
  expect(() => validateEnvironment({})).not.toThrow();
});

test("validation identifies fields without disclosing their values", () => {
  expect(() => validateEnvironment({ DATABASE_URL: "https://private", PAYSTACK_TEST_SECRET_KEY: "private" }))
    .toThrow(/^Check environment variables: DATABASE_URL, PAYSTACK_TEST_SECRET_KEY$/);
});
