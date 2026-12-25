import { expect, test } from "@playwright/test";
import { loginAndWait } from "./helpers";

test.describe("Phase 4: plan limits, subscription and audit log in the browser", () => {
  test("BB-09: the Starter plan blocks a 4th user with a clear message", async ({ page }) => {
    await loginAndWait(page, "owner@rajshahimart.test");
    await page.goto("/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const dialog = page.getByRole("dialog", { name: "Add user" });
    await dialog.getByLabel("Full name").fill("Fourth Person");
    await dialog.getByLabel("Email").fill("fourth@rajshahimart.test");
    await dialog.getByLabel("Role").selectOption({ label: "Sales Manager" });
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await expect(dialog.getByText("Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users.")).toBeVisible();
  });

  test("subscription page shows usage against limits and the plan comparison", async ({ page }) => {
    await loginAndWait(page, "owner@rajshahimart.test");
    await page.goto("/subscription");
    await expect(page.getByRole("heading", { name: "Starter plan" })).toBeVisible();
    await expect(page.getByText("3 of 3")).toBeVisible();
    await expect(page.getByText("Limit reached: upgrade to add more.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Business", level: 3 })).toBeVisible();
    await expect(page.getByText("৳8,000")).toBeVisible();
  });

  test("audit log lists the failed attempt and filters by result", async ({ page }) => {
    await loginAndWait(page, "owner@rajshahimart.test");
    await page.goto("/audit");
    await expect(page.getByRole("heading", { name: "Audit log", level: 1 })).toBeVisible();
    await page.getByLabel("Result").selectOption("FAILURE");
    await expect(page.getByRole("cell", { name: "user.create" }).first()).toBeVisible();
    await expect(page.getByRole("cell", { name: "Success" })).toHaveCount(0);
    await page.getByRole("button", { name: /Details of user.create/ }).first().click();
    await expect(page.getByRole("dialog").getByText(/PLAN_LIMIT_REACHED/)).toBeVisible();
  });
});
