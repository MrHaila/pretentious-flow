# 05 — HTML metadata + re-runnable OG image script

**What to build:** The site unfurls beautifully when shared: the document head carries meta description, theme-color (sampled from the app's default background), canonical URL, full Open Graph set (`og:title`/`og:description`/`og:image`/`og:url`/`og:type=website`) and a Twitter `summary_large_image` card. OG/canonical use absolute `https://flow.haila.fi/...` values kept in one clearly-marked editable block (scrapers require absolute URLs); all other asset URLs stay relative. A re-runnable one-command script (`pnpm og [snapshot-name]`, defaulting to the first curated Snapshot) renders any Snapshot through the existing full-res export path, center-crops 5120×2880 → 1200×630, and writes the PNG into the public directory — so refreshing the share card after re-curating is one command, no hand-editing.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [x] Head contains description, theme-color, canonical, full OG set, Twitter summary_large_image card
- [x] `og:image`, `og:url`, canonical are absolute `flow.haila.fi` URLs in one marked, easily-editable block; everything else relative
- [x] `pnpm og` runs the default snapshot end-to-end and writes a 1200×630 PNG into public/
- [x] `pnpm og <name>` works for any bundled/server snapshot name
- [x] Output is deterministic (same snapshot → same image), art only, no text overlay
- [x] Generated OG image referenced by the metadata and committed

## Comments

- index.html: description, theme-color #0a0b12 (hsl 230 30% 5.5% = default Background), canonical + full OG set + twitter card in one marked absolute-URL block. `pnpm og [name]` = scripts/og.mjs → playwright.og.config.ts → e2e/og.spec.ts: dev server + headless Chrome, window.__pf.exportPng (existing full-res path), in-page center-crop 5120×2688 → stepped halving → 1200×630, writes public/og-image.png. Verified deterministic on this machine's Chrome (byte-identical hashes per snapshot). Default = first-light (the app's canonical seed Snapshot); review switched it from alphabetical-first.
