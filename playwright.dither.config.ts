import { defineConfig } from "@playwright/test";

// Dither correctness gate — same constraints as the bloom gate: real WebGPU,
// headed local Chrome, dev server, never in CI.
export default defineConfig({
  testDir: "e2e",
  testMatch: /dither\.spec\.ts/,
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
