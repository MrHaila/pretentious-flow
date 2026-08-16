#!/usr/bin/env node
// `pnpm og [snapshot-name]` — forwards the name to e2e/og.spec.ts via env
// (Playwright's CLI treats bare positionals as test filters).
import { spawnSync } from "node:child_process";

const name = process.argv[2];
if (process.argv.length > 3) {
  console.error("usage: pnpm og [snapshot-name]");
  process.exit(2);
}

const result = spawnSync("pnpm", ["exec", "playwright", "test", "-c", "playwright.og.config.ts"], {
  stdio: "inherit",
  env: { ...process.env, OG_SNAPSHOT: name ?? "" },
});
process.exit(result.status ?? 1);
