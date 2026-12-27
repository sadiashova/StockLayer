import { expect, test } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

// Final gaps: date filter on the dashboard, tax on orders. Dhaka Traders has 15% tax in the demo data.
test.describe("Dashboard period and order tax", () => {
  test("the period changes sales, profit and activity, not the stock", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    const profit = page.getByRole("region", { name: "Sales and gross profit (FIFO)" });
    const stock = page.getByRole("region", { name: "Stock value by warehouse (FIFO cost)" });
    await expect(profit.getByText(/Dispatched sales ৳[1-9]/)).toBeVisible();
    await expect(stock.getByText("As of now")).toBeVisible();
    await stock.getByRole("button", { name: "View as table" }).click();
    const before = await stock.getByRole("table").innerText();

    await page.getByLabel("Period").selectOption("custom");
    await page.getByLabel("From", { exact: true }).fill("2020-01-31");
    await page.getByLabel("To", { exact: true }).fill("2020-01-01");
    await expect(page.getByText('"To" must be on or after "From".')).toBeVisible();
    await page.getByLabel("From", { exact: true }).fill("2020-01-01");
    await page.getByLabel("To", { exact: true }).fill("2020-01-31");
    await expect(page.getByText("Showing 1 Jan 2020 to 31 Jan 2020 (Asia/Dhaka)")).toBeVisible();
    await expect(profit.getByText("Dispatched sales ৳0, gross profit ৳0")).toBeVisible();
    await expect(page.getByText("No activity in this period")).toBeVisible();
    expect(await stock.getByRole("table").innerText()).toBe(before);

    for (const range of ["today", "7d", "month"]) {
      await page.getByLabel("Period").selectOption(range);
      await expect(page.getByText("No activity in this period")).toHaveCount(0);
      await expect(page.getByLabel("From", { exact: true })).toHaveCount(0);
    }
  });

  test("a sales order shows subtotal, tax and total before and after saving", async ({ page }) => {
    await loginAndWait(page, "sales@dhakatraders.test");
    await page.goto("/inventory/sales");
    await page.getByRole("button", { name: "New order" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New sales order" });
    await dialog.getByLabel("Warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await dialog.getByLabel("Customer name").fill("Tax Test Shop");
    await dialog.getByLabel("Product", { exact: true }).selectOption({ label: "VERM-200G — Vermicelli 200 g" });
    await dialog.getByLabel("Qty").fill("3");
    await dialog.getByLabel("Unit price").fill("70.50");
    const totals = dialog.getByLabel("Order totals");
    await expect(totals).toContainText("Subtotal৳211.50");
    await expect(totals).toContainText("Tax (15%)৳31.73");
    await expect(totals).toContainText("Total৳243.23");
    await dialog.getByRole("button", { name: "Create order" }).click();
    await expect(dialog).toBeHidden();
    const row = page.getByRole("table", { name: "Sales orders" }).getByRole("row").filter({ hasText: "Tax Test Shop" });
    await expect(row).toContainText("৳243.23");
    await expect(row).toContainText("incl. ৳31.73 tax");
    // Leave the stock as it was for the other test files.
    await row.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
    await expect(row).toContainText("CANCELLED");
  });

  test("a purchase order keeps its tax when the setting changes later", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/procurement/purchase-orders");
    await page.getByRole("button", { name: "New purchase order" }).click();
    const dialog = page.getByRole("dialog", { name: "New purchase order" });
    await dialog.getByLabel("Supplier").selectOption({ label: "Bengal Rice Mills" });
    await dialog.getByLabel("Deliver to").selectOption({ label: "Mirpur Branch Store (MIR)" });
    await dialog.getByLabel("Product", { exact: true }).selectOption({ label: "VERM-200G — Vermicelli 200 g" });
    await dialog.getByLabel("Quantity").fill("10");
    await dialog.getByLabel(/Unit cost/).fill("45");
    await expect(dialog.getByLabel("Order totals")).toContainText("Total৳517.50");
    await dialog.getByRole("button", { name: "Save draft" }).click();
    await expect(dialog).toBeHidden();

    const setRate = async (rate: string) => {
      await page.goto("/settings");
      await page.getByLabel("Tax rate (%)").fill(rate);
      await page.getByRole("button", { name: "Save settings" }).click();
      await expect(page.getByText("Settings saved.")).toBeVisible();
    };
    await setRate("5");
    await page.goto("/procurement/purchase-orders");
    const row = page.getByRole("table", { name: "Purchase orders" }).getByRole("row").filter({ hasText: "৳517.50" });
    await row.getByRole("button", { name: "View" }).click();
    const view = page.getByRole("dialog", { name: /^PO-/ });
    await expect(view.getByLabel("Order totals")).toContainText("Tax (15%)৳67.50");
    await view.getByRole("button", { name: "Close" }).last().click();
    await setRate("15");
    await page.goto("/procurement/purchase-orders");
    await row.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
    await expect(row).toContainText("CANCELLED");
  });

  test("@mobile the period filter and the order totals fit a phone", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.getByLabel("Period").selectOption("custom");
    await expect(page.getByLabel("From", { exact: true })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    await page.goto("/inventory/sales");
    await page.getByRole("button", { name: "New order" }).first().click();
    await expect(page.getByLabel("Order totals")).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
