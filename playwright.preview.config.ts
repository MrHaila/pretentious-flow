import { defineConfig } from "@playwright/test";

// Preview-mode smoke gate (deploy-ready ticket 06): builds the prod bundle
// and serves it via the preview server, catching prod-only breakage
// (localStorage switch, bundled defaults, deep links) before deploy.
export default defineConfig({
  testDir: "e2e",
  testMatch: /preview\.spec\.ts/,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:4173",
    // WebGPU: run against installed Chrome (local-only tool)
    channel: "chrome",
  },
  // always a fresh build+serve — a reused stale preview could false-pass
  webServer: {
    command: "pnpm build && pnpm exec vp preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "ignore",
  },
});
