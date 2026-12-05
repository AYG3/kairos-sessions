import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { hashPassword } from "better-auth/crypto";
import { db } from "../../src/server/db";

test.skip(process.env.REQUIRE_DATABASE !== "1", "Requires disposable PostgreSQL");

test("returning mentor sees one green sign-in toast after a slow Studio refresh", async ({ page }) => {
  const id = randomUUID(), password = randomUUID(), email = id + "@example.com";
  await db().user.create({ data: { id, name: "Returning mentor", email, accounts: { create: {
    id: randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(password),
  } } } });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.63" });
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("Storage unavailable", "SecurityError"); } });
  });
  await page.goto("/studio");
  const title = page.getByRole("heading", { name: "Sign in", exact: true });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(title).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(page.getByRole("link", { name: "Kairos Sessions home" })).toHaveAttribute("href", "/");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const notifications = page.locator('[data-sonner-toaster]');
  const error = notifications.locator('[data-type="error"]').filter({ hasText: /invalid email or password/i });
  await expect(error).toBeInViewport();
  await expect(error).toHaveCSS("background-color", "rgb(165, 38, 39)");
  await expect(notifications).toHaveCSS("position", "fixed");
  await expect(page.locator("form")).not.toContainText(/invalid email or password/i);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.route("**/studio?*", async route => {
    const response = await route.fetch();
    // The workspace arrives after a toast emitted on the login form would expire.
    await delay(8000);
    await route.fulfill({ response });
  }, { times: 1 });
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 15000 });
  const notice = page.locator('[data-sonner-toast][data-rich-colors="true"][data-type="success"]').filter({ hasText: "Signed in successfully." });
  await expect(notice).toBeInViewport();
  await expect(notice).toHaveCSS("background-color", "rgb(20, 99, 61)");
  await expect(notice).toHaveCSS("opacity", "1");
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});
