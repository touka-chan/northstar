import { defineConfig } from "@playwright/test";

const webPort = process.env.UI_WEB_PORT ?? "3100";

/**
 * Organization screen tests run against a locally built web app + the
 * embedded-Postgres API booted in e2e/global-setup.ts (ports come from the
 * launcher in scripts/test-ui.mjs). Serial execution: tests share one seeded
 * database (each creates its own uniquely-coded records).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "test-results",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: `http://localhost:${webPort}`,
    screenshot: "only-on-failure",
    trace: "off",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
  },
});
