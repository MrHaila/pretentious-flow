# 06 — Preview-mode smoke e2e + README deploy section

**What to build:** Prod-only breakage is caught before deploy: a Playwright spec that builds the app, serves the prod bundle via the preview server, and verifies the deploy-critical paths end-to-end — bundled defaults visible in the Gallery, a crafted `?c=` deep link decodes and renders, Save persists to localStorage with the cleaned URL surviving reload. Dev-mode e2e keeps running against the dev server as today. The README drops its "local-only" framing with a short deploy section: build → upload the static bundle; HTTPS mandatory (WebGPU secure-context gate).

**Blocked by:** 01, 02, 03 — smoke spec asserts the adapter, defaults, and deep-link behaviors in preview mode.

**Status:** ready-for-agent

- [ ] New Playwright project boots the prod build via preview server, separate from dev-mode projects
- [ ] Spec asserts: Gallery shows bundled defaults on empty storage
- [ ] Spec asserts: crafted `?c=` link decodes and renders the expected artwork
- [ ] Spec asserts: Save persists to localStorage; cleaned `#/view/<name>` URL survives reload
- [ ] Existing dev-mode e2e suite unchanged and green
- [ ] README has a deploy section: build → upload static bundle, HTTPS mandatory, hash routing needs no rewrite rules

## Comments
