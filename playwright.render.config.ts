import { defineConfig } from "@playwright/test";

// Manual pre-release perf gate (render-perf ticket 10) — headed Chrome:
// runners lack reliable WebGPU, so this is run by hand before a release,
// never in CI.
export default defineConfig({
  testDir: "e2e",
  testMatch: /render\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:5173",
    channel: "chrome",
    headless: false,
  },
  webServer: {
    command: "pnpm exec vp dev --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    stdout: "ignore",
  },
});
