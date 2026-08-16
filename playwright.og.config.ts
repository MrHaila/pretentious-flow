import { defineConfig } from "@playwright/test";

// `pnpm og [snapshot-name]` — renders the share card (e2e/og.spec.ts).
// Headless Chrome via the dev server: the existing full-res export path
// needs a real WebGPU adapter.
export default defineConfig({
  testDir: "e2e",
  testMatch: /og\.spec\.ts/,
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:5173",
    channel: "chrome",
  },
  webServer: {
    command: "pnpm exec vp dev --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    stdout: "ignore",
  },
});
