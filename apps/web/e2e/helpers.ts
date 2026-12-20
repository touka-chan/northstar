import { expect, type Page } from "@playwright/test";

/**
 * Seeded demo accounts from the API seed (apps/api/prisma/seed.ts), the same
 * users the API e2e fixtures log in with. Values can be overridden through
 * the environment; they are never printed by the suite.
 */
export const ADMIN = {
  email: process.env.UI_ADMIN_EMAIL ?? "paolo.lim@northstar.ph",
  password: process.env.UI_ADMIN_PASSWORD ?? "Northstar123!",
};

export const SCOPED_USER = {
  email: process.env.UI_SCOPED_EMAIL ?? "ana.alvarez@northstar.ph",
  password: process.env.UI_SCOPED_PASSWORD ?? "Northstar123!",
};

const RUN = `${Date.now()}`.slice(-6);

/** Unique org codes per test (DTO allows 2-10 letters/digits/hyphens). */
export function uniqueCode(prefix: string): string {
  return `${prefix}${RUN}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 10).toUpperCase();
}

export async function loginAs(page: Page, user: { email: string; password: string }): Promise<void> {
  await page.goto("/login");
  await page.locator("#login-email").fill(user.email);
  await page.locator("#login-password").fill(user.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/$/, { timeout: 30_000 });
}

/** Creates a branch through the Branches dialog and returns its code. */
export async function createBranchViaUi(page: Page, code: string, name: string): Promise<void> {
  await page.goto("/branches");
  await page.getByRole("button", { name: "New branch" }).click();
  await page.locator("#branch-code").fill(code);
  await page.locator("#branch-name").fill(name);
  await page.getByRole("button", { name: "Create branch" }).click();
  await expect(page.locator("tr", { hasText: code }).first()).toBeVisible();
}

/** Creates a warehouse through the Warehouses dialog (branch picked by label). */
export async function createWarehouseViaUi(
  page: Page,
  input: { code: string; name: string; branchCode: string; branchName: string }
): Promise<void> {
  await page.goto("/warehouses");
  await page.getByRole("button", { name: "New warehouse" }).click();
  await page.locator("#warehouse-code").fill(input.code);
  await page.locator("#warehouse-name").fill(input.name);
  await page.locator("#warehouse-branch").selectOption({ label: `${input.branchCode} — ${input.branchName}` });
  await page.getByRole("button", { name: "Create warehouse" }).click();
  await expect(page.locator("tr", { hasText: input.code }).first()).toBeVisible();
}

export function tableRow(page: Page, text: string) {
  return page.locator("tr", { hasText: text }).first();
}
