import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, SCOPED_USER, createBranchViaUi, createWarehouseViaUi, loginAs, tableRow, uniqueCode } from "./helpers";

test.describe("Organization screens (bearer mode)", () => {
  test("a. login and open Organization -> Branches lists the seeded branches", async ({ page }) => {
    await loginAs(page, ADMIN);
    await page.getByRole("button", { name: "Organization" }).click();
    await page.getByRole("link", { name: "Branches" }).click();
    await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible();
    // Guards against silently landing on the demo fallback page.
    await expect(page.getByText("Live API", { exact: true })).toBeVisible();
    for (const code of ["MNL", "QC", "CV"]) {
      await expect(tableRow(page, code)).toBeVisible();
    }
  });

  test("b. created branch appears in the list, the sidebar switcher and the audit filter", async ({ page }) => {
    const code = uniqueCode("BT");
    const name = `Branch ${code}`;
    await loginAs(page, ADMIN);
    await createBranchViaUi(page, code, name);

    // Sidebar switcher picks the new branch up without a page reload.
    await page.getByRole("button", { name: /Branch context/ }).click();
    await expect(page.locator('[role="option"]', { hasText: code }).first()).toBeVisible();
    await page.keyboard.press("Escape");

    // Audit-log branch filter offers the new branch code from the API list.
    await page.goto("/audit-log");
    const filter = page.locator('select[aria-label="Filter by branch"]');
    await expect(filter.locator(`option[value="${code}"]`)).toHaveCount(1);
    await filter.selectOption(code);
    await expect(page.getByText("branch.created", { exact: true }).first()).toBeVisible();
  });

  test("c. duplicate branch code shows the 409 in the dialog", async ({ page }) => {
    const code = uniqueCode("DP");
    await loginAs(page, ADMIN);
    await createBranchViaUi(page, code, `Branch ${code}`);

    await page.getByRole("button", { name: "New branch" }).click();
    await page.locator("#branch-code").fill(code);
    await page.locator("#branch-name").fill("Duplicate Branch");
    await page.getByRole("button", { name: "Create branch" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("409");
    await expect(dialog).toContainText("already exists");
  });

  test("d. invalid code and empty name fail client-side without calling the API", async ({ page }) => {
    await loginAs(page, ADMIN);
    await page.goto("/branches");

    let branchPosts = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/branches")) {
        branchPosts += 1;
      }
    });

    await page.getByRole("button", { name: "New branch" }).click();
    await page.locator("#branch-code").fill("bad code!");
    await page.locator("#branch-name").fill("");
    await page.getByRole("button", { name: "Create branch" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("2-10 letters, digits or hyphens");
    await expect(dialog).toContainText("at least 2 characters");
    expect(branchPosts).toBe(0);
  });

  test("e. create a warehouse under a new branch, list it and edit its name", async ({ page }) => {
    const branchCode = uniqueCode("WB");
    const branchName = `Branch ${branchCode}`;
    const warehouseCode = uniqueCode("WW");
    await loginAs(page, ADMIN);
    await createBranchViaUi(page, branchCode, branchName);
    await createWarehouseViaUi(page, {
      code: warehouseCode,
      name: "Original Warehouse",
      branchCode,
      branchName,
    });

    const row = tableRow(page, warehouseCode);
    await expect(row).toContainText(branchCode);
    await row.getByRole("button", { name: "Edit" }).click();
    await page.locator("#warehouse-name").fill("Renamed Warehouse");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(tableRow(page, warehouseCode)).toContainText("Renamed Warehouse");
  });

  test("f. blocked branch deactivation, then deactivate/reactivate warehouse and branch", async ({ page }) => {
    const branchCode = uniqueCode("FB");
    const branchName = `Branch ${branchCode}`;
    const warehouseCode = uniqueCode("FW");
    await loginAs(page, ADMIN);
    await createBranchViaUi(page, branchCode, branchName);
    await createWarehouseViaUi(page, { code: warehouseCode, name: "Guard Warehouse", branchCode, branchName });

    // Branch cannot deactivate while its warehouse is active.
    await page.goto("/branches");
    await tableRow(page, branchCode).getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "active warehouse" }).first()).toBeVisible();
    await expect(tableRow(page, branchCode)).toContainText("Active");

    // Warehouse deactivates (with confirmation), then the branch can too.
    await page.goto("/warehouses");
    await tableRow(page, warehouseCode).getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(tableRow(page, warehouseCode).getByText("Inactive", { exact: true })).toBeVisible();

    await page.goto("/branches");
    await tableRow(page, branchCode).getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(tableRow(page, branchCode).getByText("Inactive", { exact: true })).toBeVisible();

    // Reactivate both.
    await tableRow(page, branchCode).getByRole("button", { name: "Reactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reactivate" }).click();
    await expect(tableRow(page, branchCode).getByText("Active", { exact: true })).toBeVisible();

    await page.goto("/warehouses");
    await tableRow(page, warehouseCode).getByRole("button", { name: "Reactivate" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reactivate" }).click();
    await expect(tableRow(page, warehouseCode).getByText("Active", { exact: true })).toBeVisible();
  });

  test("i. demo viewer sees read-only screens with no write actions", async ({ page }) => {
    // Created by global-setup.ts at runtime (no committed user or password).
    const { email } = JSON.parse(
      readFileSync(path.join(__dirname, "..", ".tmp-uitest", "demo-viewer.json"), "utf8")
    ) as { email: string };
    await loginAs(page, { email, password: ADMIN.password });

    // Organization screens: lists visible, every manage action hidden.
    await page.goto("/branches");
    await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible();
    await expect(tableRow(page, "MNL")).toBeVisible();
    for (const name of ["New branch", "Edit", "Deactivate", "Reactivate"]) {
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
    await page.goto("/warehouses");
    await expect(page.getByRole("heading", { name: "Warehouses" })).toBeVisible();
    for (const name of ["New warehouse", "Edit", "Deactivate", "Reactivate"]) {
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }

    // A sales and a purchasing screen plus stock counts: no write entry points.
    await page.goto("/sales-orders");
    await expect(page.getByRole("heading", { name: "Sales Orders" })).toBeVisible();
    await expect(page.getByRole("link", { name: "New sales order" })).toHaveCount(0);
    await page.goto("/purchase-orders");
    await expect(page.getByRole("link", { name: "New purchase order" })).toHaveCount(0);
    await page.goto("/stock-counts");
    await expect(page.getByRole("button", { name: "New count" })).toHaveCount(0);

    // Administration is not navigable for this role.
    await expect(page.getByRole("link", { name: "Audit Log" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Users & Roles" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  });

  test("g. scoped non-admin user sees read-only pages and not the unassigned test branch", async ({ browser }) => {
    const branchCode = uniqueCode("GB");
    const branchName = `Branch ${branchCode}`;

    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await loginAs(adminPage, ADMIN);
    await createBranchViaUi(adminPage, branchCode, branchName);
    await adminContext.close();

    const scopedContext = await browser.newContext();
    const scopedPage: Page = await scopedContext.newPage();
    await loginAs(scopedPage, SCOPED_USER);

    await scopedPage.goto("/branches");
    await expect(scopedPage.getByRole("heading", { name: "Branches" })).toBeVisible();
    await expect(tableRow(scopedPage, "MNL")).toBeVisible();
    await expect(scopedPage.locator("table")).not.toContainText(branchCode);
    await expect(scopedPage.getByRole("button", { name: "New branch" })).toHaveCount(0);
    await expect(scopedPage.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(scopedPage.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
    await expect(scopedPage.getByRole("button", { name: "Reactivate" })).toHaveCount(0);

    await scopedPage.goto("/warehouses");
    await expect(scopedPage.getByRole("button", { name: "New warehouse" })).toHaveCount(0);
    await expect(scopedPage.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(scopedPage.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
    await scopedContext.close();
  });
});
