import { expect, test } from "@playwright/test";
import { ADMIN, createBranchViaUi, loginAs, uniqueCode } from "./helpers";

// Runs only under `npm run test:ui:cookie`, which builds the web app with
// NEXT_PUBLIC_COOKIE_AUTH=1 and serves it with API_UPSTREAM_URL pointing at
// the embedded API (see e2e/global-setup.ts).
test.describe("Organization screens (cookie mode)", () => {
  test.skip(process.env.UI_COOKIE_MODE !== "1", "cookie-mode run only (npm run test:ui:cookie)");

  test("h. login + create branch keeps the session cookie httpOnly and stores no token", async ({ page, context }) => {
    await loginAs(page, ADMIN);

    const storedToken = await page.evaluate(() => window.localStorage.getItem("northstar-token"));
    expect(storedToken).toBeNull();

    const cookieHeader = await page.evaluate(() => document.cookie);
    expect(cookieHeader).not.toContain("northstar_session");

    const sessionCookies = (await context.cookies()).filter((cookie) => cookie.name.includes("northstar_session"));
    expect(sessionCookies).toHaveLength(1);
    expect(sessionCookies[0].httpOnly).toBe(true);

    const code = uniqueCode("CB");
    await createBranchViaUi(page, code, `Branch ${code}`);
  });
});
