import { expect, test, type Page } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

/**
 * Integration (Members 1 + 2 + 3) in the browser, on the demo inventory seed of
 * Dhaka Traders: purchase -> stock, sale -> profit, transfer with two people.
 */
async function logout(page: Page) {
  await page.context().clearCookies();
}

async function confirmIn(page: Page, name: string | RegExp, button: string) {
  const dialog = page.getByRole("dialog", { name });
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe("Integration: full chain in the browser", () => {
  test("purchase -> stock: receive the rest of a partly received purchase order", async ({ page }) => {
    await loginAndWait(page, "procurement@dhakatraders.test");
    await page.goto("/procurement/purchase-orders");
    const row = page.getByRole("row").filter({ hasText: "Fresh Dairy Ltd" });
    await expect(row.getByText("PARTIAL")).toBeVisible();
    await expect(row.getByText("40 / 60")).toBeVisible();
    await row.getByRole("button", { name: "Receive goods" }).click();

    const dialog = page.getByRole("dialog", { name: /Receive goods for PO-/ });
    await expect(dialog.getByLabel("Arrived now")).toHaveValue("20");
    // Milk has batch and expiry: without them the server explains what is missing.
    await dialog.getByRole("button", { name: "Record receipt" }).click();
    await expect(dialog.getByText(/needs a batch number/)).toBeVisible();
    await dialog.getByLabel("Batch number").fill("FD-2612-B");
    await dialog.getByLabel("Expiry date").fill("2027-03-31");
    await dialog.getByRole("button", { name: "Record receipt" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/is now completed/)).toBeVisible();
    await expect(row.getByText("COMPLETED")).toBeVisible();
    await expect(row.getByText("60 / 60")).toBeVisible();
  });

  test("BB-10 + sale -> profit: FIFO and WAC differ, and a new dispatch shows up in profit", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/procurement/finance");
    const rice = page.getByRole("table", { name: "Profit by product" }).getByRole("row").filter({ hasText: "Miniket rice 25 kg" });
    await expect(rice.getByRole("cell", { name: "৳16,000" })).toBeVisible();
    await expect(rice.getByRole("cell", { name: "৳16,500" })).toBeVisible();
    const valuation = page.getByRole("table", { name: "Stock valuation by product and warehouse" }).getByRole("row").filter({ hasText: "Miniket rice 25 kg" });
    await expect(valuation.getByRole("cell", { name: "৳6,000" })).toBeVisible();
    await expect(valuation.getByRole("cell", { name: "৳5,500" })).toBeVisible();

    // New order for sugar (stock was received at ৳110) and dispatch it.
    await page.goto("/inventory/sales");
    await page.getByRole("button", { name: "New order" }).first().click();
    const create = page.getByRole("dialog", { name: "New sales order" });
    await create.getByLabel("Warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await create.getByLabel("Customer name").fill("Browser Test Shop");
    await create.getByLabel("Product").selectOption({ label: "SUGAR-1KG — Sugar 1 kg" });
    await create.getByLabel("Qty").fill("4");
    await create.getByLabel("Unit price").fill("150");
    await create.getByRole("button", { name: "Create order" }).click();
    await expect(create).toBeHidden();

    const order = page.getByRole("row").filter({ hasText: "Browser Test Shop" });
    await order.getByRole("button", { name: "Fulfill" }).click();
    const fulfil = page.getByRole("dialog", { name: /Fulfill order/ });
    await fulfil.getByLabel(/Dispatch quantity/).fill("4");
    await fulfil.getByRole("button", { name: "Record dispatch" }).click();
    await expect(fulfil).toBeHidden();
    await expect(order.getByText("FULFILLED")).toBeVisible();

    await page.goto("/procurement/finance");
    const sugar = page.getByRole("table", { name: "Profit by product" }).getByRole("row").filter({ hasText: "Sugar 1 kg" });
    await expect(sugar.getByRole("cell", { name: "৳600" })).toBeVisible(); // revenue 4 x 150
    await expect(sugar.getByRole("cell", { name: "৳440" }).first()).toBeVisible(); // COGS 4 x 110
  });

  test("BB-06: an order above stock is refused with a clear message unless backorder is allowed", async ({ page }) => {
    await loginAndWait(page, "sales@dhakatraders.test");
    await page.goto("/inventory/sales");
    await page.getByRole("button", { name: "New order" }).first().click();
    const create = page.getByRole("dialog", { name: "New sales order" });
    await create.getByLabel("Warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await create.getByLabel("Customer name").fill("Too Big Order");
    await create.getByLabel("Product").selectOption({ label: "RICE-25KG — Miniket rice 25 kg" });
    await create.getByLabel("Qty").fill("500");
    await create.getByLabel("Unit price").fill("200");
    await create.getByRole("button", { name: "Create order" }).click();
    await expect(create.getByText(/can be reserved, 500 ordered/)).toBeVisible();
    await expect(create.getByText(/can be reserved, 500 ordered/)).toBeInViewport();
    await create.getByLabel("Allow backorder").check();
    await create.getByRole("button", { name: "Create order" }).click();
    await expect(create).toBeHidden();
    await expect(page.getByText(/unit\(s\) are on backorder/)).toBeVisible();
  });

  test("transfer: the requester cannot approve; another manager approves; dispatch and receive", async ({ page }) => {
    await loginAndWait(page, "warehouse@dhakatraders.test");
    await page.goto("/inventory/transfers");
    await page.getByRole("button", { name: "Request transfer" }).click();
    const create = page.getByRole("dialog", { name: "Request transfer" });
    await create.getByLabel("From warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await create.getByLabel("To warehouse").selectOption({ label: "Mirpur Branch Store (MIR)" });
    await create.getByLabel("Product").selectOption({ label: "OIL-5L — Soybean oil 5 L" });
    await create.getByLabel("Quantity").fill("5");
    await create.getByLabel("Note (optional)").fill("browser test transfer");
    await create.getByRole("button", { name: "Request transfer" }).click();
    await expect(create).toBeHidden();
    const mine = page.getByRole("row").filter({ hasText: "Pending approval" }).first();
    await expect(mine.getByText("Needs another approver")).toBeVisible();

    await logout(page);
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/inventory/transfers");
    const pending = page.getByRole("row").filter({ hasText: "Pending approval" }).first();
    await pending.getByRole("button", { name: "Approve" }).click();
    await confirmIn(page, "Approve transfer?", "Approve");
    const approved = page.getByRole("row").filter({ hasText: "Approved" }).first();
    await approved.getByRole("button", { name: "Dispatch" }).click();
    await confirmIn(page, "Dispatch transfer?", "Dispatch");
    const sent = page.getByRole("row").filter({ hasText: "Dispatched" }).first();
    await sent.getByRole("button", { name: "Receive" }).click();
    const receive = page.getByRole("dialog", { name: "Receive transfer" });
    await receive.getByRole("button", { name: "Record receipt" }).click();
    await expect(receive).toBeHidden();
    await expect(page.getByRole("row").filter({ hasText: "Received" }).first()).toBeVisible();
  });

  test("@mobile procurement and finance pages fit the phone screen", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    for (const path of ["/procurement/purchase-orders", "/procurement/finance", "/inventory/transfers"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await hasHorizontalOverflow(page), path).toBe(false);
    }
  });
});
