import { defineConfig, devices } from "@playwright/test";

/** Set E2E_PORT when something else already uses this one. */
const PORT = Number(process.env.E2E_PORT ?? 4174);
const desktop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "chrome-desktop", use: { ...devices["Desktop Chrome"], ...desktop } },
    { name: "chrome-phone", use: { ...devices["Desktop Chrome"], ...phone } },
    // Close to Safari, but not Safari.
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], ...desktop } },
    { name: "webkit-phone", use: { ...devices["Desktop Safari"], ...phone } },
  ],
  webServer: {
    // The built app, answered by the sample data in dev/sample-api.ts.
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
