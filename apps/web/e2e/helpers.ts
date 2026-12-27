import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "Demo@StockLayer1";

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

export async function loginAndWait(page: Page, email: string, landing = /\/dashboard/) {
  await login(page, email);
  await expect(page).toHaveURL(landing);
}

/** True if the page is wider than the viewport (horizontal scrolling = layout overflow). */
export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
