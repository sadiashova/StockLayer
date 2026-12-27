import { expect, test } from "@playwright/test";
import { DEMO_PASSWORD, login, loginAndWait } from "./helpers";

test.describe("Phase 2: onboarding and login in the browser", () => {
  test("BB-01: register a new organization through the 3-step wizard", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Organization" })).toBeVisible();

    // Step 1: client-side validation shows field messages.
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Use at least 2 characters.")).toBeVisible();

    await page.getByLabel("Organization name").fill("Sylhet Retail House");
    await page.getByLabel("Organization email").fill("hello@sylhetretail.test");
    await page.getByLabel("Business type").selectOption("RETAILER");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: owner account.
    await expect(page.getByRole("heading", { name: "Owner account" })).toBeVisible();
    await page.getByLabel("Your name").fill("Sylhet Owner");
    await page.getByLabel("Your email").fill("owner@sylhetretail.test");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("Sylhet-pass-2026");
    await page.getByLabel("Confirm password").fill("Sylhet-pass-2026");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 3: settings with the team defaults pre-filled.
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByLabel("Currency")).toHaveValue("BDT");
    await expect(page.getByLabel("Timezone")).toHaveValue("Asia/Dhaka");
    await expect(page.getByLabel("Date format")).toHaveValue("DD/MM/YYYY");
    await page.getByLabel("Charge tax (VAT)").check();
    await page.getByLabel("Tax rate (%)").fill("15");
    await page.getByRole("button", { name: "Create organization" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Your organization is ready")).toBeVisible();
    await expect(page.getByText("Sylhet Retail House").first()).toBeVisible();
  });

  test("BB-02: a duplicate organization email is rejected with a helpful message", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Organization name").fill("Copy of Dhaka Traders");
    await page.getByLabel("Organization email").fill("info@dhakatraders.test");
    await page.getByLabel("Business type").selectOption("DISTRIBUTOR");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your name").fill("Copy Owner");
    await page.getByLabel("Your email").fill("copy-owner@x.test");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("Copy-pass-2026");
    await page.getByLabel("Confirm password").fill("Copy-pass-2026");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Create organization" }).click();

    // The wizard jumps back to step 1 and marks the email field.
    await expect(page.getByRole("heading", { name: "Organization" })).toBeVisible();
    await expect(page.getByText(/already registered/).first()).toBeVisible();
    await expect(page.getByLabel("Organization email")).toHaveAttribute("aria-invalid", "true");
  });

  test("BB-03: invalid credentials are refused without revealing which part was wrong", async ({ page }) => {
    await login(page, "owner@dhakatraders.test", "Wrong-password-1");
    await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password." })).toBeVisible();
    await login(page, "nobody@nowhere.test", "Wrong-password-1");
    await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password." })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("login, see the organization, log out, and protected pages redirect to login", async ({ page }) => {
    await loginAndWait(page, "admin@dhakatraders.test");
    await expect(page.getByText("Dhaka Traders Ltd").first()).toBeVisible();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
  });

  test("the session cookie is httpOnly (JavaScript cannot read it)", async ({ page, context }) => {
    await loginAndWait(page, "auditor@dhakatraders.test");
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === "sl_session")?.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain("sl_session");
  });

  test("the trial reminder shows 3 days or less before the trial ends", async ({ page }) => {
    await loginAndWait(page, "owner@ctgwholesale.test");
    await expect(page.getByText(/Your trial ends in 2 days/)).toBeVisible();
  });

  test("a direct API call with the session cookie but without the CSRF token is refused", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    const status = await page.evaluate(async (pw) => {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "owner@dhakatraders.test", password: pw }),
      });
      return res.status;
    }, DEMO_PASSWORD);
    expect(status).toBe(403);
  });
});
