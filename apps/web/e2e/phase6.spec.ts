import { expect, test } from "@playwright/test";
import { DEMO_PASSWORD, hasHorizontalOverflow, login, loginAndWait } from "./helpers";

test.describe("Phase 6: admin, approvals, subscription, account in the browser", () => {
  test("BB-15: suspending an organization needs a reason and a confirmation; it blocks its users", async ({ page, browser }) => {
    await loginAndWait(page, "superadmin@stocklayer.test", /\/admin/);
    await expect(page.getByRole("heading", { name: "Platform administration" })).toBeVisible();
    await page.getByLabel("Search organizations").fill("Chattogram");
    await expect(page.getByText(/Showing 1–1 of 1/)).toBeVisible();

    // First attempt: cancel. Nothing changes.
    await page.getByRole("button", { name: "Suspend Chattogram Wholesale" }).click();
    let dialog = page.getByRole("dialog", { name: "Suspend Chattogram Wholesale?" });
    await expect(dialog.getByText(/No data is deleted/)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Suspend Chattogram Wholesale" })).toBeVisible();

    // Second attempt: a reason is required, then confirm.
    await page.getByRole("button", { name: "Suspend Chattogram Wholesale" }).click();
    dialog = page.getByRole("dialog", { name: "Suspend Chattogram Wholesale?" });
    await dialog.getByRole("button", { name: "Suspend organization" }).click();
    await expect(dialog.getByText("Give a reason of at least 5 characters.")).toBeVisible();
    await dialog.getByLabel(/Reason/).fill("Demo: unpaid invoice");
    await dialog.getByRole("button", { name: "Suspend organization" }).click();
    await expect(page.getByText("Chattogram Wholesale is suspended.")).toBeVisible();

    const other = await browser.newContext();
    const ownerPage = await other.newPage();
    await login(ownerPage, "owner@ctgwholesale.test");
    await expect(ownerPage.getByText(/Your organization is suspended/)).toBeVisible();

    await page.getByRole("button", { name: "Reactivate Chattogram Wholesale" }).click();
    await page.getByRole("dialog", { name: "Reactivate Chattogram Wholesale?" }).getByRole("button", { name: "Reactivate organization" }).click();
    await expect(page.getByText("Chattogram Wholesale is active again.")).toBeVisible();
    await login(ownerPage, "owner@ctgwholesale.test");
    await expect(ownerPage).toHaveURL(/\/dashboard/);
    await other.close();
  });

  test("approvals: the requester cannot approve; another approver approves with a note", async ({ page }) => {
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/approvals");
    await page.getByRole("button", { name: "New request" }).click();
    const dialog = page.getByRole("dialog", { name: "New approval request" });
    await dialog.getByLabel("User").selectOption({ label: "Sumon Warehouse (Warehouse Manager)" });
    await dialog.getByLabel("New role").selectOption({ label: "Inventory Manager" });
    await dialog.getByLabel("Reason").fill("Sumon now runs the whole Tejgaon site.");
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.getByText("Request sent for approval.")).toBeVisible();
    await expect(page.getByRole("table", { name: "Approval requests" }).getByText("Someone else must approve")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Approve:/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Log out" }).first().click();
    await loginAndWait(page, "admin@dhakatraders.test");
    await page.goto("/approvals");
    await page.getByRole("button", { name: /^Approve: Change Sumon Warehouse's role/ }).click();
    const decide = page.getByRole("dialog", { name: "Approve this request?" });
    await decide.getByLabel("Note (optional)").fill("Agreed with the owner");
    await decide.getByRole("button", { name: "Approve and apply" }).click();
    await expect(page.getByText("Approved and applied.")).toBeVisible();
  });

  test("Owner pays for a plan with the clearly labelled demo payment", async ({ page }) => {
    await loginAndWait(page, "owner@ctgwholesale.test");
    await expect(page.getByText(/Your trial ends in/)).toBeVisible();
    await page.goto("/subscription");
    await page.getByRole("button", { name: "Choose Growth (demo payment)" }).click();
    const dialog = page.getByRole("dialog", { name: "Pay for the Growth plan (demo)?" });
    await expect(dialog.getByText(/DEMO PAYMENT: no money is charged/)).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm demo payment" }).click();
    await expect(page.getByText("Demo payment done: you are on the Growth plan.")).toBeVisible();
    await expect(page.getByText(/Your trial ends in/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Upgrade now" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Downgrade at period end" })).toBeVisible();
  });

  test("forgot password gives the same answer for any email", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
    await page.getByLabel("Email").fill("nobody@nowhere.test");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(/If an active account uses this address/)).toBeVisible();
  });

  test("account page shows login history and checks the new password", async ({ page }) => {
    await loginAndWait(page, "procurement@dhakatraders.test");
    await page.getByRole("link", { name: "My account" }).first().click();
    await expect(page.getByRole("heading", { name: "Login history" })).toBeVisible();
    await expect(page.getByText("Success").first()).toBeVisible();
    await page.getByLabel("Current password").fill(DEMO_PASSWORD);
    await page.getByRole("textbox", { name: "New password", exact: true }).fill("Another-pass-123");
    await page.getByLabel("Confirm new password").fill("Different-pass-123");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("The passwords do not match.")).toBeVisible();
  });

  test("reports page shows user activity", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/reports");
    await expect(page.getByRole("heading", { name: "User activity" })).toBeVisible();
    await expect(page.getByRole("table", { name: "User activity" }).getByText("owner@dhakatraders.test")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Subscription usage" })).toBeVisible();
  });

  test("@mobile BB-14: approvals, subscription and admin pages fit a phone screen", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    for (const path of ["/approvals", "/subscription", "/audit", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await hasHorizontalOverflow(page), path).toBe(false);
    }
    await page.getByRole("banner").getByRole("button", { name: "Log out" }).click();
    await loginAndWait(page, "superadmin@stocklayer.test", /\/admin/);
    await expect(page.getByRole("heading", { name: "Platform administration" })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
