import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { hasHorizontalOverflow, loginAndWait } from "./helpers";

// Remaining work, Part B: automatic SKU, units, goods in transit, inventory reports.
test.describe.serial("Inventory extras", () => {
  test("product without a SKU, with a carton unit; stock typed in cartons is saved in pieces", async ({ page }) => {
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/inventory/products");
    await page.getByRole("button", { name: "Add product" }).first().click();
    const add = page.getByRole("dialog", { name: "Add product" });
    await add.getByRole("textbox", { name: "Name", exact: true }).fill("Tea biscuit");
    await add.getByLabel("Category").selectOption({ label: "Grocery" });
    await add.getByRole("button", { name: "+ Add unit" }).click();
    await add.getByLabel("Bigger unit 1 name").fill("carton");
    await add.getByLabel("Bigger unit 1 size").fill("24");
    await add.getByRole("button", { name: "Add product" }).click();
    await expect(add).toBeHidden();
    const row = page.getByRole("row").filter({ hasText: "Tea biscuit" });
    await expect(row.getByText("GRO-TEA-0001")).toBeVisible();
    await expect(row.getByText("carton = 24 pcs")).toBeVisible();

    await page.goto("/inventory/stock");
    await page.getByRole("button", { name: "Adjust stock" }).click();
    const adjust = page.getByRole("dialog", { name: "Adjust stock" });
    await adjust.getByRole("searchbox").fill("biscuit");
    await expect(adjust.getByLabel("Product").getByRole("option")).toHaveCount(2); // placeholder + the match
    await adjust.getByLabel("Product").selectOption({ label: "GRO-TEA-0001 — Tea biscuit" });
    await adjust.getByLabel("Warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await adjust.getByLabel("Quantity change").fill("2");
    await adjust.getByLabel("Unit").selectOption({ label: "carton (24 pcs)" });
    await expect(adjust.getByText(/= 48 pcs/)).toBeVisible();
    await adjust.getByRole("button", { name: "Apply adjustment" }).click();
    await expect(adjust).toBeHidden();
    const stock = page.getByRole("row").filter({ hasText: "Tea biscuit" });
    await expect(stock.getByText("48 pcs")).toBeVisible();
    await expect(stock.getByText("2 carton")).toBeVisible();
  });

  test("editing a product keeps its expiry and batch settings", async ({ page }) => {
    await loginAndWait(page, "inventory@dhakatraders.test");
    await page.goto("/inventory/products");
    await page.getByRole("row").filter({ hasText: "UHT milk 1 L" }).getByRole("button", { name: "Edit" }).click();
    const edit = page.getByRole("dialog", { name: "Edit product" });
    await expect(edit.getByLabel("Track expiry dates")).toBeChecked();
    await expect(edit.getByLabel("Track batch / lot numbers")).toBeChecked();
  });

  test("dispatched goods are shown as in transit, and in the inventory report", async ({ page }) => {
    await loginAndWait(page, "warehouse@dhakatraders.test");
    await page.goto("/inventory/transfers");
    await page.getByRole("button", { name: "Request transfer" }).first().click();
    const create = page.getByRole("dialog", { name: "Request transfer" });
    await create.getByLabel("From warehouse").selectOption({ label: "Tejgaon Main Warehouse (TEJ)" });
    await create.getByLabel("To warehouse").selectOption({ label: "Mirpur Branch Store (MIR)" });
    await create.getByLabel("Product").selectOption({ label: "GRO-TEA-0001 — Tea biscuit" });
    await create.getByLabel("Quantity").fill("1");
    await create.getByLabel("Unit").selectOption({ label: "carton (24 pcs)" });
    await create.getByRole("button", { name: "Request transfer" }).click();
    await expect(create).toBeHidden();

    // Another manager approves and dispatches it (through the API of the same session cookies).
    await page.context().clearCookies();
    await loginAndWait(page, "inventory@dhakatraders.test");
    const list = (await (await page.request.get("/api/v1/inventory/transfers")).json()) as { id: string }[];
    const { csrfToken } = (await (await page.request.get("/api/v1/auth/csrf")).json()) as { csrfToken: string };
    for (const step of ["approve", "dispatch"]) {
      const res = await page.request.patch(`/api/v1/inventory/transfers/${list[0]!.id}/${step}`, { headers: { "x-csrf-token": csrfToken } });
      expect(res.status()).toBe(200);
    }

    await page.goto("/inventory/stock");
    await page.getByRole("button", { name: "In transit" }).click();
    await expect(page.getByRole("table", { name: "Goods in transit" }).getByRole("row").filter({ hasText: "Tea biscuit" }).getByText("24 pcs")).toBeVisible();

    await page.goto("/inventory/reports");
    const table = page.getByRole("table", { name: "Inventory summary" });
    await expect(table.getByRole("row").filter({ hasText: "Tea biscuit" }).filter({ hasText: "Mirpur" }).getByRole("cell", { name: "24" })).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    expect(await readFile(await download.path(), "utf8")).toContain("GRO-TEA-0001,Tea biscuit");
  });

  test("sales and expiry reports work, also on a phone", async ({ page }) => {
    await loginAndWait(page, "owner@dhakatraders.test");
    await page.goto("/reports");
    await page.getByRole("link", { name: /Inventory reports/ }).click();
    await page.getByRole("button", { name: "Sales", exact: true }).click();
    await expect(page.getByRole("table", { name: "Sales" }).getByRole("row").filter({ hasText: "Miniket rice 25 kg" }).getByText("৳30,000").first()).toBeVisible();
    await page.getByLabel("Group by").selectOption("customer");
    await expect(page.getByRole("table", { name: "Sales" }).getByText("Karwan Bazar Traders")).toBeVisible();
    await page.getByRole("button", { name: "Expiry", exact: true }).click();
    await expect(page.getByRole("table", { name: "Expiry" }).getByRole("row").filter({ hasText: "FD-2612-A" }).getByText("Near expiry")).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    await expect(page.getByRole("list", { name: "Expiry" })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
