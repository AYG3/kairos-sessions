import { test, expect } from "@playwright/test";

test("learner changes zone and recovers from a contested slot", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/booking/demo");
  await expect(page.getByText("₦15,000", {exact: true})).toBeVisible();
  await page.getByLabel("Your time zone", { exact: true }).click();
  await page.getByLabel("Search your time zone").fill("Europe/London");
  await page.getByRole("option", { name: "Europe/London", exact: true }).click();
  await page.getByRole("button", { name: /09:00/ }).click();
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.locator('[data-sonner-toast][data-type="warning"]')).toContainText("already taken");
  await page.getByRole("button", { name: /15:00/ }).click();
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByRole("heading", { name: "Booking reviewed" })).toBeVisible();
});
