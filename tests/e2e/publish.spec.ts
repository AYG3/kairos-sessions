import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

const origin = "http://127.0.0.1:3100";
test.skip(process.env.REQUIRE_DATABASE !== "1", "Uses real accounts in a disposable migrated database.");

test("a mentor publishes from a fresh workspace and a learner sees the same instant in two zones", async ({ page, browser }) => {
  const slug = "pilot-" + randomUUID();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/studio");
  await page.getByRole("button", { name: "New mentor account" }).click();
  await page.getByLabel("Your name").fill("Ada Mentor");
  await page.getByLabel("Email", { exact: true }).fill(slug + "@example.com");
  await page.getByLabel("Password", { exact: true }).fill(randomUUID());
  await page.route("**/api/auth/sign-up/email", route => route.fulfill({ status: 500, json: { message: "Unavailable" } }), { times: 1 });
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).toContainText("Account creation is temporarily unavailable");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.locator('[data-sonner-toast][data-type="success"][data-rich-colors="true"]')).toContainText("Your mentor account is ready.");
  const welcome = page.locator('[data-sonner-toast][data-type="success"]').filter({ hasText: "Your mentor account is ready." });
  await expect(welcome).toBeInViewport();
  await expect(welcome).toHaveCSS("background-color", "rgb(20, 99, 61)");
  await expect(page.locator("[data-sonner-toaster]")).toHaveAttribute("data-sonner-theme", "dark");
  await page.goto("/studio?mode=signup");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByLabel("Organization name").fill("Pilot studio");
  const address = page.getByLabel("Booking link address");
  await expect(address).toHaveValue("pilot-studio");
  await address.fill("Street address, Lagos");
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await address.fill(slug);
  await page.getByLabel("Schedule time zone", { exact: true }).click();
  await page.getByLabel("Search schedule time zone").fill("Lagos");
  await page.getByLabel("Search schedule time zone").press("Enter");
  await page.getByRole("button", { name: "Create workspace", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Sunday" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Monday", exact: true }).check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect.poll(async () => (await (await page.request.get("/api/studio")).json()).spaces[0].mentor.rules.length).toBe(1);
  await page.getByRole("link", { name: "Session offers" }).click();
  await expect(page.getByLabel("Booking horizon (days)")).toBeHidden();
  await page.getByText("Booking rules", { exact: true }).click();
  await expect(page.getByLabel("Booking horizon (days)")).toHaveValue("30");
  await page.getByText("Booking rules", { exact: true }).click();
  await page.getByLabel("Session name").fill("Career review");
  await page.getByLabel("Price in NGN").fill("1200.75");
  await expect(page.getByLabel("Price in NGN")).toHaveValue("1,200.75");
  await page.getByRole("button", { name: "Publish offer" }).click();
  await expect(page.getByRole("link", { name: "View shareable booking page" })).toHaveAttribute("href", "/" + slug);
  await page.getByRole("link", { name: "Workspace settings" }).click();
  await page.getByLabel("Currency for new offers", { exact: true }).click();
  await page.getByRole("option", { name: "US dollar (USD)" }).click();
  await page.getByRole("button", { name: "Save currency" }).click();
  await expect.poll(async () => (await (await page.request.get("/api/studio")).json()).spaces[0].organization.currency).toBe("USD");
  await page.getByRole("link", { name: "Session offers" }).click();
  await expect(page.getByLabel("Price in USD")).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("button", { name: "Publish offer" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const learner = await browser.newContext();
  try {
    const publicPage = await learner.newPage();
    await publicPage.goto(origin + "/" + slug);
    await expect(publicPage.getByRole("heading", {name: "Career review"})).toBeVisible();
    await expect(publicPage.getByText(/₦\s*1,200\.75/)).toBeVisible();
    await publicPage.getByLabel("Your time zone", { exact: true }).click();
    await publicPage.getByLabel("Search your time zone").fill("Africa/Lagos");
    await publicPage.getByRole("option", { name: "Africa/Lagos", exact: true }).click();
    const slot = publicPage.locator("time").first();
    const instant = await slot.getAttribute("datetime");
    const localTime = await slot.textContent();
    await publicPage.getByLabel("Your time zone", { exact: true }).click();
    await publicPage.getByLabel("Search your time zone").fill("UTC");
    await publicPage.getByRole("option", { name: "UTC", exact: true }).click();
    await expect(slot).toHaveAttribute("datetime", instant!);
    await expect(slot).not.toHaveText(localTime!);
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByRole("navigation", { name: "Studio sections" })).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Studio menu" }).click();
    await page.getByRole("dialog").getByLabel("Workspace", { exact: true }).click();
    await page.getByRole("option", { name: "Pilot studio" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Availability" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Availability", exact: true })).toBeInViewport();
    await page.reload();
    await expect(page.getByRole("button", { name: "Remove interval" })).toBeVisible();
    await page.getByRole("button", { name: "Remove interval" }).click();
    await page.getByRole("button", { name: "Save availability" }).click();
    await expect.poll(async () => (await (await page.request.get("/api/studio")).json()).spaces[0].mentor.rules.length).toBe(0);
    await publicPage.reload();
    await expect(publicPage.getByText(/No dates are available/)).toBeVisible();
  } finally { await learner.close(); }
});

test("members can only read their workspaces and act within their role", async ({ playwright }) => {
  const accounts = await Promise.all([1, 2].map(() => playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } })));
  try {
    const [owner, other] = accounts;
    const ids = [];
    const orgs = [];
    for (const client of accounts) {
      const slug = "team-" + randomUUID();
      const signup = await client.post("/api/auth/sign-up/email", { data: { name: "Mentor", email: slug + "@example.com", password: randomUUID() } });
      expect(signup.ok()).toBeTruthy();
      ids.push((await signup.json()).user.id);
      const response = await client.post("/api/studio", { data: { action: "create", name: slug, slug, zone: "Africa/Lagos" } });
      expect(response.ok()).toBeTruthy();
      orgs.push((await response.json()).orgId);
    }
    const view = await (await other.get("/api/studio")).json();
    expect(view.spaces.map((s: { organization: { id: string } }) => s.organization.id)).toEqual([orgs[1]]);
    const offer = { action: "publish", orgId: orgs[0], title: "Review", duration: 30, priceMinor: 10000, buffer: 0, notice: 60, horizon: 7 };
    expect((await other.post("/api/studio", { data: offer })).status()).toBe(403);
    expect((await other.post("/api/studio", { data: { action: "schedule", orgId: orgs[0], displayName: "Foreign", rules: [], timeOff: [] } })).status()).toBe(403);
    expect((await owner.post("/api/studio", { data: { action: "member", orgId: orgs[0], memberId: ids[1] } })).ok()).toBeTruthy();
    expect((await other.post("/api/studio", { data: offer })).ok()).toBeTruthy();
    expect((await other.post("/api/studio", { data: { action: "member", orgId: orgs[0], memberId: ids[0] } })).status()).toBe(403);
  } finally { await Promise.all(accounts.map(client => client.dispose())); }
});
