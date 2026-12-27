import { expect, test } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

test.describe("Phase 3: users, roles and settings in the browser", () => {
  test("Admin searches, invites and deactivates users with a confirmation dialog", async ({ page }) => {
    await loginAndWait(page, "admin@dhakatraders.test");
    await page.getByRole("link", { name: "Users" }).first().click();
    await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
    await expect(page.getByText(/Showing 1–8 of 8/)).toBeVisible();

    await page.getByLabel("Search users").fill("finance");
    await expect(page.getByText(/Showing 1–1 of 1/)).toBeVisible();
    await page.getByLabel("Search users").fill("");

    // Add a user with an invitation.
    await page.getByRole("button", { name: "Add user" }).click();
    const dialog = page.getByRole("dialog", { name: "Add user" });
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await expect(dialog.getByText("Use at least 2 characters.")).toBeVisible(); // client-side check
    await dialog.getByLabel("Full name").fill("Browser Invitee");
    await dialog.getByLabel("Email").fill("browser.invitee@dhakatraders.test");
    // The Owner role is more powerful than Admin, so it is not offered.
    await expect(dialog.getByLabel("Role").locator("option", { hasText: "Organization Owner" })).toHaveCount(0);
    await dialog.getByLabel("Role").selectOption({ label: "Sales Manager" });
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await expect(page.getByText("Invitation sent to browser.invitee@dhakatraders.test.")).toBeVisible();
    await expect(page.getByText(/of 9/)).toBeVisible();

    // Add with a password, then deactivate through the confirm dialog.
    await page.getByRole("button", { name: "Add user" }).click();
    const d2 = page.getByRole("dialog", { name: "Add user" });
    await d2.getByLabel("Set a starting password now").check();
    await d2.getByLabel("Full name").fill("Temp Packer");
    await d2.getByLabel("Email").fill("temp.packer@dhakatraders.test");
    await d2.getByLabel("Role").selectOption({ label: "Warehouse Manager" });
    await d2.getByRole("textbox", { name: "Starting password", exact: true }).fill("Packer-pass-123");
    await d2.getByRole("button", { name: "Create user" }).click();
    await expect(page.getByText("Temp Packer can now log in.")).toBeVisible();

    await page.getByLabel("Search users").fill("temp.packer");
    await expect(page.getByText(/Showing 1–1 of 1/)).toBeVisible();
    await page.getByRole("button", { name: "Deactivate Temp Packer" }).click();
    const confirm = page.getByRole("dialog", { name: "Deactivate Temp Packer?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Deactivate user" }).click();
    await expect(page.getByText("Temp Packer is now deactivated.")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Deactivated" })).toBeVisible();
  });

  test("Sales Manager does not see Users in the menu and the page shows a permission error", async ({ page }) => {
    await loginAndWait(page, "sales@dhakatraders.test");
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
    await page.goto("/users");
    await expect(page.getByText("You do not have permission to do this.").first()).toBeVisible();
  });

  test("Roles page shows the permission matrix", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/roles");
    await expect(page.getByRole("table", { name: "Permissions by role" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Viewer / Auditor" })).toBeVisible();
  });

  test("Owner changes settings; a Viewer can only read them", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/settings");
    await page.getByLabel("Timezone").selectOption("UTC");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Timezone")).toHaveValue("UTC");
    await page.getByLabel("Timezone").selectOption("Asia/Dhaka");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved.")).toBeVisible();

    await page.getByRole("button", { name: /log out/i }).first().click();
    await loginAndWait(page, "auditor@dhakatraders.test");
    await page.goto("/settings");
    await expect(page.getByLabel("Timezone")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  });

  test("Accept-invite page explains an invalid link", async ({ page }) => {
    await page.goto("/accept-invite?token=this-token-does-not-exist-123");
    await page.getByLabel("New password").fill("Valid-pass-123");
    await page.getByLabel("Confirm password").fill("Valid-pass-123");
    await page.getByRole("button", { name: "Set password and log in" }).click();
    await expect(page.getByText(/invitation link is invalid, already used or expired/)).toBeVisible();
  });

  test("@mobile users page has no sideways scrolling and shows cards", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/users");
    await expect(page.getByRole("list", { name: "Users" })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
