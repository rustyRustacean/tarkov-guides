import { defineConfig, devices } from "@playwright/test";

/**
 * The port the e2e server listens on and the specs browse to: `E2E_PORT`,
 * or 3000 when it's unset. Outside CI, Playwright reuses whatever already
 * answers on this port (`reuseExistingServer`), a running `next dev`
 * included, so point it at a free port (`E2E_PORT=3100`) to test a real
 * production build without touching a dev server on 3000.
 */
function e2ePort(): number {
  const raw = process.env.E2E_PORT;
  if (raw === undefined || raw === "") return 3000;
  // Digits only: `Number` alone would also accept "0x0C1C", "3.1e3" or " 3100 ".
  const port = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`E2E_PORT must be a port number from 1 to 65535, got "${raw}"`);
  }
  return port;
}

const port = e2ePort();
const baseURL = `http://localhost:${String(port)}`;
const startCommand = `npm run start -- -p ${String(port)}`;

/**
 * Runs e2e specs against a production build (`next build && next start`)
 * rather than the dev server, so tests exercise the same output users get.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // `exactOptionalPropertyTypes` forbids explicitly assigning `undefined`
  // to an optional property (the key must be omitted entirely to mean
  // "use the default"), so this is spread in conditionally instead of
  // set to `undefined`.
  ...(process.env.CI ? { workers: 1 } : {}),
  reporter: "html",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // CI builds in its own workflow step (`build-and-e2e` in
    // `.github/workflows/ci.yml`), so the server only has to start there.
    // Locally it builds first.
    command: process.env.CI ? startCommand : `npm run build && ${startCommand}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
