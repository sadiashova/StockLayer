import { expect, test } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

// Remaining work, Part C: payments, returns to supplier, warehouse limits, reports.
test.describe("Procurement and finance extras", () => {
  test("a payment cannot be more than what is owed; a correct one lowers it", async ({ page }) => {
    await loginAndWait(page, "finance@dhakatraders.test");
    await page.goto("/procurement/payments");
    // Fresh Dairy: 40 cartons of milk at ৳90 in the demo data (and 20 more if another test received them).
    const row = page.getByRole("table", { name: "Owed per supplier" }).getByRole("row").filter({ hasText: "Fresh Dairy Ltd" });
    await row.getByRole("button", { name: "Record payment" }).click();
    const dialog = page.getByRole("dialog", { name: "Pay Fresh Dairy Ltd" });
    await dialog.getByLabel(/Amount/).fill("99999");
    await dialog.getByRole("button", { name: "Save payment" }).click();
    await expect(dialog.getByText(/Not more than ৳/)).toBeVisible();
    await dialog.getByLabel(/Amount/).fill("1000");
    await dialog.getByRole("button", { name: "Save payment" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("cell", { name: "৳1,000", exact: true })).toBeVisible();
    await expect(page.getByRole("table", { name: "Payment history" }).getByRole("row").filter({ hasText: "Fresh Dairy Ltd" }).getByText("৳1,000")).toBeVisible();

    await row.getByRole("button", { name: "Statement" }).click();
    const statement = page.getByRole("dialog", { name: "Statement: Fresh Dairy Ltd" });
    await expect(statement.getByRole("cell", { name: "−৳1,000" })).toBeVisible();
  });

  test("goods go back to the supplier from a goods receipt", async ({ page }) => {
    await loginAndWait(page, "procurement@dhakatraders.test");
    await page.goto("/procurement/returns");
    await page.getByRole("button", { name: "Send goods back" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Send goods back" });
    await dialog.getByLabel("Supplier").selectOption({ label: "Bengal Rice Mills" });
    const receipt = dialog.getByLabel("Goods receipt");
    const label = await receipt.getByRole("option").filter({ hasText: "GRN-" }).last().textContent();
    await receipt.selectOption({ label: label! }); // the oldest one: vermicelli
    await dialog.getByLabel("Send back Vermicelli 200 g").fill("25");
    await dialog.getByLabel("Reason").fill("Old packaging");
    await dialog.getByRole("button", { name: "Send back" }).click();
    await expect(dialog.getByText(/Only 24 units of this receipt/)).toBeVisible();
    await dialog.getByLabel("Send back Vermicelli 200 g").fill("4");
    await dialog.getByRole("button", { name: "Send back" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("table", { name: "Returns to supplier" }).getByText("4 pack Vermicelli 200 g")).toBeVisible();
  });

  test("a limit for one warehouse gives its own suggestion", async ({ page }) => {
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/procurement/reorder");
    await page.getByRole("button", { name: "Set a limit" }).click();
    const dialog = page.getByRole("dialog", { name: "Set a limit" });
    await dialog.getByLabel("Product").selectOption({ label: "SUGAR-1KG — Sugar 1 kg" });
    await dialog.getByLabel("Warehouse").selectOption({ label: "Mirpur Branch Store (MIR)" });
    // High on purpose: another test file adds 150 sugar to this warehouse.
    await dialog.getByLabel("Minimum").fill("400");
    await dialog.getByLabel("Maximum").fill("500");
    await dialog.getByRole("button", { name: "Save limit" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("table", { name: "Reorder suggestions" }).getByRole("row").filter({ hasText: "Sugar 1 kg" }).filter({ hasText: "Mirpur" })).toBeVisible();
    const rule = page.getByRole("table", { name: "Limits per warehouse" }).getByRole("row").filter({ hasText: "Sugar 1 kg" });
    await rule.getByRole("button", { name: "Remove" }).click();
    await page.getByRole("dialog", { name: "Remove this limit?" }).getByRole("button", { name: "Remove" }).click();
    await expect(rule).toHaveCount(0);
  });

  test("every report opens, and fits a phone", async ({ page }) => {
    await loginAndWait(page, "finance@dhakatraders.test");
    await page.goto("/procurement/reports");
    const open = async (name: string) => page.getByRole("button", { name, exact: true }).click();
    const table = (name: string) => page.getByRole("table", { name });
    await expect(table("Purchases").getByText("Bengal Rice Mills")).toBeVisible();
    await open("Suppliers");
    await expect(table("Suppliers").getByRole("columnheader", { name: "Owed now" })).toBeVisible();
    await open("Low stock");
    // Rice is low in every order of the test files.
    await expect(table("Low stock").getByText("Miniket rice 25 kg")).toBeVisible();
    await open("Stock analysis");
    await expect(table("Stock analysis").getByRole("row").filter({ hasText: "Vermicelli" }).getByText("Dead")).toBeVisible();
    await open("Stock aging");
    await expect(table("Stock aging").getByRole("row").filter({ hasText: "Vermicelli" })).toBeVisible();
    await open("Dead stock");
    await expect(table("Dead stock").getByRole("row").filter({ hasText: "Vermicelli" }).getByText("120")).toBeVisible();
    await open("Profitability");
    await expect(table("Profitability").getByRole("row").filter({ hasText: "Miniket rice 25 kg" }).getByText("৳16,000")).toBeVisible();
    await open("Financial summary");
    await expect(table("Financial summary").getByText("Owed to suppliers")).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    await expect(page.getByRole("list", { name: "Financial summary" })).toBeVisible();
    for (const path of ["/procurement/reports", "/procurement/payments", "/procurement/returns", "/procurement/reorder"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await hasHorizontalOverflow(page), path).toBe(false);
    }
  });
});
