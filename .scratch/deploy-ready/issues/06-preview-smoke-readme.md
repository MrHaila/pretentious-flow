# 06 — Preview-mode smoke e2e + README deploy section

**What to build:** Prod-only breakage is caught before deploy: a Playwright spec that builds the app, serves the prod bundle via the preview server, and verifies the deploy-critical paths end-to-end — bundled defaults visible in the Gallery, a crafted `?c=` deep link decodes and renders, Save persists to localStorage with the cleaned URL surviving reload. Dev-mode e2e keeps running against the dev server as today. The README drops its "local-only" framing with a short deploy section: build → upload the static bundle; HTTPS mandatory (WebGPU secure-context gate).

**Blocked by:** 01, 02, 03 — smoke spec asserts the adapter, defaults, and deep-link behaviors in preview mode.

**Status:** ready-for-agent

- [x] New Playwright project boots the prod build via preview server, separate from dev-mode projects
- [x] Spec asserts: Gallery shows bundled defaults on empty storage
- [x] Spec asserts: crafted `?c=` link decodes and renders the expected artwork
- [x] Spec asserts: Save persists to localStorage; cleaned `#/view/<name>` URL survives reload
- [x] Existing dev-mode e2e suite unchanged and green
- [x] README has a deploy section: build → upload static bundle, HTTPS mandatory, hash routing needs no rewrite rules

## Comments

- `playwright.preview.config.ts` (own config file, like bloom/render): webServer runs `pnpm build && vp preview --port 4173`, reuseExistingServer:false so every run tests a fresh build. `e2e/preview.spec.ts`: defaults-on-empty-storage + zero /api/snapshots calls, crafted ?c= render + hint, save→localStorage→cleaned-URL-reload→gallery growth. README: deploy section, "local-only" framing dropped. Dev-mode e2e still runs against the dev server and is green; its export test was updated for the new popover and gained deep-link/popover tests.
