import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: 0,
  reporter: "line",
  webServer: {
    command: "node scripts/serve-dist.mjs",
    env: { PORT: "4180" },
    url: "http://127.0.0.1:4180",
    // Nunca reaproveitar: um servidor antigo nessa porta testaria um build diferente.
    reuseExistingServer: false,
  },
  use: {
    baseURL: "http://127.0.0.1:4180",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1200 } } },
    { name: "mobile", use: { ...devices["iPhone 13"], browserName: "chromium" } },
  ],
});
