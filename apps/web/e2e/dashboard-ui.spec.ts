import { expect, test } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

test.describe("Phase 5: dashboard and shared UI", () => {
  test("dashboard shows real platform numbers and clearly labelled sample widgets", async ({ page }) => {
    await loginAndWait(page, "owner@ctgwholesale.test");
    await expect(page.getByText("Team members")).toBeVisible();
    await expect(page.getByText("User seats used")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
    const sample = page.getByRole("region", { name: "Stock value by warehouse (sample data)" });
    await expect(sample.getByText("Sample data", { exact: true })).toBeVisible();
    await expect(sample.getByText(/not real/)).toBeVisible();
    await sample.getByRole("button", { name: "View as table" }).click();
    await expect(sample.getByRole("cell", { name: "Tejgaon" })).toBeVisible();
  });

  test("widgets follow permissions: Sales Manager sees inventory widgets but not profit or activity", async ({ page }) => {
    await loginAndWait(page, "sales@dhakatraders.test");
    await expect(page.getByRole("region", { name: "Low stock items (sample data)" })).toBeVisible();
    await expect(page.getByRole("region", { name: /Gross profit/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Recent activity" })).toHaveCount(0);
  });

  test("keyboard: sort a table and open/close a dialog without a mouse", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/users");
    await expect(page.getByText(/Showing 1–/)).toBeVisible();
    const nameHeader = page.getByRole("columnheader", { name: /Name/ });
    await expect(nameHeader).toHaveAttribute("aria-sort", "ascending");
    await nameHeader.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(nameHeader).toHaveAttribute("aria-sort", "descending");

    const add = page.getByRole("button", { name: "Add user" });
    await add.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Add user" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Full name")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(add).toBeFocused();
  });

  test("module pages of teammates explain who builds them", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.getByRole("link", { name: "Inventory" }).first().click();
    await expect(page.getByText("This module is being built by Member 2")).toBeVisible();
  });

  test("@mobile dashboard fits the phone screen and the menu opens", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await expect(page.getByText("Team members")).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    await page.getByRole("button", { name: /menu/i }).first().click();
    await expect(page.getByRole("link", { name: "Users" }).first()).toBeVisible();
  });
});
