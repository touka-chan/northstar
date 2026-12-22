/**
 * The public demo (bearer mode): the Demo Viewer role sees no write actions
 * and no editable write forms anywhere, the role label and page titles are
 * right, and a company admin still gets the write actions (regression).
 *
 * The Demo Viewer account is created by e2e/global-setup.ts at runtime; its
 * email is read from the gitignored temp file (no user or password in the repo).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { ADMIN, loginAs } from "./helpers";

const API = `http://localhost:${process.env.UI_API_PORT ?? "3101"}/api`;

function demoViewerEmail(): string {
  return (JSON.parse(readFileSync(path.join(__dirname, "..", ".tmp-uitest", "demo-viewer.json"), "utf8")) as { email: string }).email;
}

/** Logs in through the API (no UI) and returns a bearer token for fixture ids. */
async function apiToken(request: APIRequestContext): Promise<string> {
  const response = await request.post(`${API}/auth/login`, { data: ADMIN });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { accessToken: string }).accessToken;
}

async function firstId(request: APIRequestContext, token: string, resource: string): Promise<string> {
  const response = await request.get(`${API}/${resource}`, { headers: { authorization: `Bearer ${token}` } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { id?: string }[] | { items: { id: string }[] };
  return Array.isArray(body) ? body[0].id : body.items[0].id;
}

async function expectNoWriteForm(page: Page, permission: string): Promise<void> {
  await expect(page.getByRole("heading", { name: "You do not have permission" })).toBeVisible();
  await expect(page.getByText(permission, { exact: false }).first()).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
  await expect(page.locator("input, select, textarea")).toHaveCount(0);
}

test.describe("Demo UI is read-only (bearer mode)", () => {
  test("login page of an API-connected build shows no account emails or passwords", async ({ page }) => {
    await page.goto("/login");
    const body = await page.locator("body").innerText();
    for (const leaked of ["Northstar123", "paolo.lim", "ben.tan"]) {
      expect(body).not.toContain(leaked);
    }
    await expect(page.getByText("Multi-branch inventory, purchasing and sales")).toBeVisible();
  });

  test("login errors distinguish rejected credentials from an unavailable server", async ({ page }) => {
    const loginRoute = "**/api/auth/login";
    const wrongPassword = page.getByText("Wrong email or password");
    const wakingUp = page.getByText(/server may be waking up/i);
    const submit = async () => {
      await page.fill("#login-email", ADMIN.email);
      await page.fill("#login-password", ADMIN.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    };

    await page.goto("/login");

    // (a) 401: the wrong-password/lockout banner, and nothing about the server.
    await page.route(loginRoute, (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Invalid email or password" }) })
    );
    await submit();
    await expect(wrongPassword).toBeVisible();
    await expect(wakingUp).toHaveCount(0);

    // (b) 502: only the friendly waking-up message.
    await page.unroute(loginRoute);
    await page.route(loginRoute, (route) =>
      route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ message: "Bad Gateway" }) })
    );
    await submit();
    await expect(wakingUp).toBeVisible();
    await expect(wrongPassword).toHaveCount(0);

    // (c) network abort: only the friendly message.
    await page.unroute(loginRoute);
    await page.route(loginRoute, (route) => route.abort("connectionrefused"));
    await submit();
    await expect(wakingUp).toBeVisible();
    await expect(wrongPassword).toHaveCount(0);

    // The button stays usable: a retry against the real API signs in.
    await page.unroute(loginRoute);
    await submit();
    await page.getByRole("button", { name: "Account menu" }).waitFor({ timeout: 30_000 });
  });

  test("a 429 shows the friendly too-many-attempts message", async ({ page }) => {
    await page.route("**/api/auth/login", (route) =>
      route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ message: "ThrottlerException: Too Many Requests" }) })
    );
    await page.goto("/login");
    await page.fill("#login-email", ADMIN.email);
    await page.fill("#login-password", ADMIN.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Too many attempts. Please wait a minute and try again.")).toBeVisible();
    await expect(page.getByText("Wrong email or password")).toHaveCount(0);
  });

  test("demo viewer: role label, read-only lists and no write actions", async ({ page }) => {
    await loginAs(page, { email: demoViewerEmail(), password: ADMIN.password });

    // The user card shows the real API role, not a demo persona fallback.
    const sidebar = page.getByRole("complementary", { name: "Main navigation" });
    await expect(sidebar.getByText("Demo Viewer", { exact: true }).first()).toBeVisible();
    await expect(sidebar.getByText("Purchasing Officer")).toHaveCount(0);

    // Organization: lists visible, no manage actions.
    for (const route of ["/branches", "/warehouses"]) {
      await page.goto(route);
      await expect(page.getByText("Live API", { exact: true })).toBeVisible();
      for (const name of ["New branch", "New warehouse", "Edit", "Deactivate", "Reactivate"]) {
        await expect(page.getByRole("button", { name })).toHaveCount(0);
      }
    }

    // Business list pages: no write entry points.
    const lists: [string, string[]][] = [
      ["/products", ["New product"]],
      ["/suppliers", ["New supplier"]],
      ["/customers", ["New customer"]],
      ["/purchase-orders", ["New purchase order"]],
      ["/sales-orders", ["New sales order"]],
      ["/quotations", ["New quotation"]],
      ["/stock-counts", ["New count"]],
    ];
    for (const [route, actions] of lists) {
      await page.goto(route);
      for (const name of actions) {
        await expect(page.getByRole("link", { name })).toHaveCount(0);
        await expect(page.getByRole("button", { name })).toHaveCount(0);
      }
    }

    // The dashboard shortcut is hidden too.
    await page.goto("/");
    await expect(page.getByRole("link", { name: /New Purchase Order/ })).toHaveCount(0);
  });

  test("demo viewer: dedicated new/edit routes render a permission state, not a form", async ({ page, request }) => {
    const token = await apiToken(request);
    const supplierId = await firstId(request, token, "suppliers");
    const customerId = await firstId(request, token, "customers");
    const productId = await firstId(request, token, "products");

    await loginAs(page, { email: demoViewerEmail(), password: ADMIN.password });

    await page.goto("/products/new");
    await expectNoWriteForm(page, "product.create");
    await page.goto(`/products/${productId}/edit`);
    await expectNoWriteForm(page, "product.create");

    await page.goto("/suppliers/new");
    await expectNoWriteForm(page, "supplier.create");
    await page.goto(`/suppliers/${supplierId}/edit`);
    await expectNoWriteForm(page, "supplier.create");

    await page.goto("/customers/new");
    await expectNoWriteForm(page, "customer.create");
    await page.goto(`/customers/${customerId}/edit`);
    await expectNoWriteForm(page, "customer.create");

    await page.goto("/purchase-orders/new");
    await expectNoWriteForm(page, "purchase_order.create");
    await page.goto("/sales-orders/new");
    await expectNoWriteForm(page, "sales_order.create");
    await page.goto("/quotations/new");
    await expectNoWriteForm(page, "sales_order.create");
    await page.goto("/inventory/new");
    await expectNoWriteForm(page, "inventory.adjust");
    await page.goto("/goods-receipts/new");
    await expectNoWriteForm(page, "goods_receipt.post");
  });

  test("demo viewer: detail pages have no edit actions and titles are correct", async ({ page, request }) => {
    const token = await apiToken(request);
    const supplierId = await firstId(request, token, "suppliers");
    const productId = await firstId(request, token, "products");

    await loginAs(page, { email: demoViewerEmail(), password: ADMIN.password });

    await page.goto(`/suppliers/${supplierId}`);
    await expect(page.getByRole("link", { name: /Edit supplier/ })).toHaveCount(0);

    await page.goto(`/products/${productId}`);
    await expect(page.getByRole("link", { name: /Edit product/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Archive" })).toHaveCount(0);

    // The edit route used to be titled "Not found" while rendering.
    await page.goto(`/suppliers/${supplierId}/edit`);
    await expect(page).toHaveTitle(/^Suppliers — Northstar ERP$/);
    await page.goto(`/products/${productId}/edit`);
    await expect(page).toHaveTitle(/^Products — Northstar ERP$/);
  });

  test("demo viewer: administration routes stay behind their permission gates", async ({ page }) => {
    await loginAs(page, { email: demoViewerEmail(), password: ADMIN.password });
    for (const route of ["/users", "/audit-log", "/settings"]) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
    }
    // Employees read is not granted to the demo role either.
    await page.goto("/employees");
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  });

  test("welcome panel shows once, links all render, and dismissal is remembered", async ({ page }) => {
    await loginAs(page, ADMIN);
    const welcome = page.getByRole("region", { name: "Welcome" });
    await expect(welcome).toBeVisible();
    const hrefs = await welcome.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) {
      await page.goto(href);
      await expect(page.getByRole("heading", { name: /Access denied/ })).toHaveCount(0);
      await expect(page.getByText(/page could not be found|404/i)).toHaveCount(0);
    }
    await page.goto("/");
    await page.getByRole("button", { name: "Dismiss welcome panel" }).click();
    await expect(welcome).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("region", { name: "Welcome" })).toHaveCount(0);
  });

  test("demo viewer: the approvals widget offers no actions", async ({ page }) => {
    await loginAs(page, { email: demoViewerEmail(), password: ADMIN.password });
    await page.goto("/");
    await expect(page.getByText(/Sample data · the figures below are illustrative/)).toBeVisible();
    // The whole widget is hidden for a role without approval.read, not just its buttons.
    await expect(page.getByRole("heading", { name: /Pending Approvals/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /View all approvals/ })).toHaveCount(0);
  });

  test("a 502 shows a friendly waking-up message with a retry button", async ({ page }) => {
    await page.route("**/api/inventory/balances**", (route) =>
      route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ message: "Bad Gateway" }) })
    );
    await loginAs(page, ADMIN);
    await page.goto("/inventory");
    await expect(page.getByText(/server may be waking up/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("no horizontal scrolling at 390 px on the main screens", async ({ page }) => {
    await loginAs(page, ADMIN);
    await page.setViewportSize({ width: 390, height: 844 });
    const routes = ["/", "/inventory", "/purchase-orders", "/sales-orders", "/invoices", "/payments", "/products", "/branches"];
    const overflowing: { route: string; px: number }[] = [];
    for (const route of routes) {
      await page.goto(route);
      await page.waitForTimeout(1200);
      const px = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (px > 1) overflowing.push({ route, px });
    }
    await page.goto("/login");
    await page.waitForTimeout(600);
    const loginPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (loginPx > 1) overflowing.push({ route: "/login", px: loginPx });
    expect(overflowing).toEqual([]);
  });

  test("a permitted gated route never shows Access denied while reloading", async ({ page }) => {
    const users = [
      { label: "admin", user: ADMIN },
      { label: "demo viewer", user: { email: demoViewerEmail(), password: ADMIN.password } },
    ];
    for (const { label, user } of users) {
      await loginAs(page, user);
      await page.addInitScript(() => {
        (window as unknown as { __denied?: boolean }).__denied = false;
        new MutationObserver(() => {
          if (document.body?.innerText?.includes("Access denied")) (window as unknown as { __denied?: boolean }).__denied = true;
        }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
      });
      await page.goto("/transfers");
      await page.waitForTimeout(2500);
      const denied = await page.evaluate(() => (window as unknown as { __denied?: boolean }).__denied);
      expect({ user: label, denied }).toEqual({ user: label, denied: false });
      await expect(page.getByRole("heading", { name: "Transfers" })).toBeVisible();
    }
  });

  test("the branch selector filters the API lists, carries branch= and All restores them", async ({ page }) => {
    await loginAs(page, ADMIN);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/")) requests.push(request.url());
    });

    for (const route of ["/inventory", "/purchase-orders", "/sales-orders", "/invoices"]) {
      await page.goto(route);
      // Wait until the rows are loaded and stable before capturing the All count.
      await expect.poll(async () => page.locator("main table tbody tr").count(), { timeout: 20_000 }).toBeGreaterThan(0);
      await page.waitForTimeout(500);
      const allRows = await page.locator("main table tbody tr").count();
      expect(allRows).toBeGreaterThan(0);

      const trigger = page.getByRole("button", { name: /Branch context/ });
      await trigger.click();
      await page.locator('[role="option"]').filter({ hasText: "MNL" }).first().click();

      await expect
        .poll(async () => page.locator("main table tbody tr").count(), { timeout: 20_000 })
        .toBeLessThan(allRows);
      // The request really carried the server-side filter.
      expect({ route, requested: requests.some((url) => url.includes("branch=MNL")) }).toEqual({ route, requested: true });
      if (route === "/inventory") {
        const rowTexts = await page.locator("main table tbody tr").evaluateAll((rows) => rows.map((row) => row.textContent ?? ""));
        expect(rowTexts.length).toBeGreaterThan(0);
        expect(rowTexts.every((text) => text.includes("MNL"))).toBe(true);
      }

      await trigger.click();
      await page.locator('[role="option"]').filter({ hasText: "ALL" }).first().click();
      await expect.poll(async () => page.locator("main table tbody tr").count(), { timeout: 20_000 }).toBe(allRows);
    }
  });

  test("a branch-scoped user only sees its branch in the selector and lists", async ({ page }) => {
    await loginAs(page, { email: "ben.tan@northstar.ph", password: ADMIN.password });
    await page.goto("/inventory");
    await expect(page.locator("main table tbody tr").first()).toBeVisible();
    const rowTexts = await page.locator("main table tbody tr").evaluateAll((rows) => rows.map((row) => row.textContent ?? ""));
    expect(rowTexts.every((text) => text.includes("MNL"))).toBe(true);
    // A single-branch user has no dropdown at all: the context is just MNL.
    await expect(page.getByRole("button", { name: /Branch context/ })).toHaveAccessibleName(/MNL/);
    expect(await page.locator('[role="option"]').count()).toBe(0);
  });

  test("regression: an admin still sees and can open the write actions", async ({ page }) => {
    await loginAs(page, ADMIN);

    await page.goto("/products");
    await expect(page.getByRole("link", { name: "New product" })).toBeVisible();
    await page.goto("/suppliers");
    await expect(page.getByRole("link", { name: "New supplier" })).toBeVisible();
    await page.goto("/purchase-orders");
    await expect(page.getByRole("link", { name: "New purchase order" })).toBeVisible();
    await page.goto("/sales-orders");
    await expect(page.getByRole("link", { name: "New sales order" })).toBeVisible();

    await page.goto("/branches");
    await page.getByRole("button", { name: "New branch" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    await page.goto("/purchase-orders/new");
    await expect(page.getByRole("heading", { name: "New purchase order" })).toBeVisible();
  });
});
