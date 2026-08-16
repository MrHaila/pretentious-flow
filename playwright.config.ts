import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // render.spec.ts belongs to the manual perf gate (playwright.render.config.ts)
  testMatch: /(app|reflow)\.spec\.ts/,
  // fast failure: nothing here legitimately needs >10s (export ≈ 2.5s worst case)
  timeout: 10_000,
  expect: { timeout: 2_000 },
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:5173",
    // WebGPU: the bundled Playwright Chromium cannot get an adapter on this
    // machine — run against installed Chrome instead (local-only tool)
    channel: "chrome",
  },
  webServer: {
    command: "pnpm exec vp dev --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    stdout: "ignore",
  },
});
