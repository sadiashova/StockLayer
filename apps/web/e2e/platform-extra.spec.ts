import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { loginAndWait } from "./helpers";

// Remaining work, Part A: large adjustments need a second person; reports download as CSV.
test.describe("Large adjustments and CSV export", () => {
  test("a large adjustment waits until another person approves it", async ({ page }) => {
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/inventory/stock");
    await page.getByRole("button", { name: "Adjust stock" }).click();
    const dialog = page.getByRole("dialog", { name: "Adjust stock" });
    await dialog.getByLabel("Product").selectOption({ label: "SUGAR-1KG — Sugar 1 kg" });
    await dialog.getByLabel("Warehouse").selectOption({ index: 1 });
    await dialog.getByLabel("Quantity change").fill("150");
    await dialog.getByRole("button", { name: "Apply adjustment" }).click();
    await expect(dialog.getByText(/another person must approve\. Write the reason/)).toBeVisible();
    await dialog.getByLabel("Note").fill("Found during cleaning");
    await dialog.getByRole("button", { name: "Apply adjustment" }).click();
    await expect(page.getByText(/sent for approval/)).toBeVisible();

    await page.goto("/approvals");
    const own = page.getByRole("row").filter({ hasText: /Add 150 .* of Sugar 1 kg/ });
    await expect(own.getByText("Someone else must approve")).toBeVisible();
    await expect(own.getByRole("button", { name: /Approve/ })).toHaveCount(0);

    await page.context().clearCookies();
    await loginAndWait(page, "admin@dhakatraders.test");
    await page.goto("/approvals");
    await page.getByRole("row").filter({ hasText: /Add 150 .* of Sugar 1 kg/ }).getByRole("button", { name: /^Approve/ }).click();
    await page.getByRole("dialog", { name: "Approve this request?" }).getByRole("button", { name: "Approve and apply" }).click();
    await expect(page.getByText("Approved and applied.")).toBeVisible();
  });

  test("the valuation report downloads with its time and title", async ({ page }) => {
    await loginAndWait(page, "finance@dhakatraders.test");
    await page.goto("/procurement/finance");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export valuation" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^stocklayer-stock-valuation-\d{4}-\d\d-\d\d\.csv$/);
    const text = await readFile(await download.path(), "utf8");
    expect(text).toContain("Report,Stock valuation (FIFO and WAC)");
    expect(text).toContain("Generated at (Asia/Dhaka)");
    expect(text).toContain("Miniket rice 25 kg");
  });
});
