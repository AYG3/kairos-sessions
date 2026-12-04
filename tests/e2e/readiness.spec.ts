import { test, expect } from "@playwright/test";

test("the preview can read the migrated organizations table", async ({ request }) => {
  test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires an isolated, migrated PostgreSQL database");
  const response = await request.get("/api/ready");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ready: true });
});
