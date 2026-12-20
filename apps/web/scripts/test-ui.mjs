/**
 * Launcher for the Playwright organization UI tests.
 *
 * Picks free local ports (never the dev stack on 3010/3011), exports them to
 * the Playwright run (global setup + tests read the same env), and forwards
 * the exit code. The embedded API / built web app lifecycle itself lives in
 * e2e/global-setup.ts + e2e/global-teardown.ts, mirroring the API jest
 * harness in apps/api/test/global-setup.ts.
 *
 * Usage:
 *   npm run test:ui          bearer-token mode (full org suite)
 *   npm run test:ui:cookie   cookie-mode spec only (NEXT_PUBLIC_COOKIE_AUTH=1 build)
 */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cookieMode = process.argv.includes("--cookie");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

const [pgPort, apiPort, webPort] = await Promise.all([freePort(), freePort(), freePort()]);
const env = {
  ...process.env,
  UI_PG_PORT: String(pgPort),
  UI_API_PORT: String(apiPort),
  UI_WEB_PORT: String(webPort),
  UI_COOKIE_MODE: cookieMode ? "1" : "0",
};

const cli = path.join(webRoot, "node_modules", "@playwright", "test", "cli.js");
const args = ["test", "--config", "playwright.config.ts"];
if (cookieMode) args.push("e2e/org-cookie.spec.ts");

const child = spawn(process.execPath, [cli, ...args], { cwd: webRoot, env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
