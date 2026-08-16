# Spec: Deploy-ready static site

**Status: ready-for-agent** — grilled 2026-08-16, all decisions settled. Bar: any competent agent could build this from the document without asking anything.

## Problem Statement

The app only works as a local dev tool: saving Snapshots depends on a Vite dev-server middleware that does not exist in a production build, so on any deployed URL the Gallery errors out and saving breaks. There is no production build story, no shareable links (Snapshot names only resolve against the local machine's list), no social/embed metadata, and no OG image. I want a polished site at `flow.haila.fi` where a stranger can land, see art immediately, tweak, save, and share — with zero backend.

## Solution

A static production build (HTTPS, subdomain root) where: the Gallery is never empty because the existing curated Snapshots are bundled as default Gallery items; saving persists to localStorage in production (the dev-server snapshot API remains for local dev); sharing works through deep links that carry the whole config in the URL hash; the Export button becomes a popover offering PNG download or "copy link"; and the HTML head carries full metadata (description, theme-color, Open Graph, Twitter card) with a re-runnable script that regenerates the OG image from any Snapshot.

## User Stories

1. As a first-time visitor, I want the Gallery to show art immediately, so that I understand what this site is within seconds.
2. As a first-time visitor, I want no console errors or broken UI caused by a missing backend, so that the site feels finished.
3. As a visitor without WebGPU / on an insecure (HTTP) origin, I want the existing capability warning, so that I understand why the app won't run (existing behavior, unchanged).
4. As a visitor, I want to open a Snapshot from the Gallery, so that I can study and remix it.
5. As a visitor, I want each bundled default Snapshot to look identical to how it looked in dev, so that curation carries over faithfully.
6. As a tinkerer, I want to tweak a Snapshot in the Stage Editor and save it, so that it appears in my Gallery on the next visit.
7. As a tinkerer on a deployed site, I want my saved Snapshots stored in my browser, so that no account or server is needed.
8. As a tinkerer, I want my saved Snapshots to survive page reloads and browser restarts, so that persistence is real.
9. As a tinkerer, I want saving to fail gracefully if localStorage is corrupt or full, so that I get a message instead of a crash.
10. As a tinkerer, I want saved Snapshots merged with (not replacing) the bundled defaults, so that the Gallery only grows.
11. As a tinkerer using the site fresh (empty storage), I want the same default Gallery a first-time visitor sees, so that demos always work.
12. As a developer running the dev server, I want the existing `/api/snapshots` workflow to keep working exactly as today, so that my local loop is unchanged.
13. As a developer, I want dev-mode Gallery to show bundled defaults *plus* my server Snapshots deduped by name, so that there is one source of truth for what "the Gallery" means.
14. As a developer, I want the storage mode decided at build time, so that a prod build never even attempts a server call.
15. As a sharer, I want a "copy link" action in the Export popover, so that I can send my exact artwork to anyone.
16. As a sharer, I want the copied link to carry the full config, so that it renders identically on any browser that opens it.
17. As a sharer, I want the link short enough for chat apps, so that it doesn't get truncated or mangled (target: well under 1KB).
18. As a recipient, I want a deep link to render the shared artwork immediately, so that the link just works.
19. As a recipient, I want an "imported from link" hint in the Viewer, so that I understand this artwork isn't saved in my Gallery yet.
20. As a recipient, I want Save on an imported artwork to mint a name and store it locally, so that it becomes mine.
21. As a recipient, I want the URL to clean itself up to the minted Snapshot name after saving, so that refreshing loads my stored copy.
22. As a recipient of a malformed/truncated deep link, I want a graceful fallback (name lookup, then a friendly not-found state), so that I never see a crash or blank canvas.
23. As a recipient, I want deep-link configs passed through the same normalization/upgrade path as fetched Snapshots, so that old links keep working as the config schema evolves.
24. As an exporter, I want the existing full-res PNG download still available in the popover, so that I lose nothing from the current Export button.
25. As an exporter, I want clear feedback while exporting and while copying (busy state, copied confirmation), so that I trust the actions.
26. As a site owner, I want `og:image`, `og:title`, `og:description` and a Twitter summary_large_image card, so that shared links unfurl beautifully.
27. As a site owner, I want a re-runnable one-command script that renders any Snapshot into a fresh 1200×630 OG image, so that I can update the card without hand-editing images.
28. As a site owner, I want OG/canonical URLs defined in one obvious place as absolute `https://flow.haila.fi/...` values, so that swapping the domain later is a one-line change.
29. As a site owner, I want all other asset URLs relative, so that the static bundle works behind the subdomain root without reconfiguration.
30. As a site owner, I want a prod build command that Just Works (`vue-tsc -b && vp build`), so that deploying is `build` + upload.
31. As a site owner, I want hash-based routing preserved, so that any static host serves deep URLs with zero rewrite rules.
32. As a social scraper / crawler, I want standard Open Graph markup with an absolute image URL, so that unfurls work on Slack, Discord, iMessage, etc.
33. As a maintainer, I want unit tests around the new URL codec and storage adapter, so that regressions are caught without a browser.
34. As a maintainer, I want one preview-mode smoke e2e, so that prod-only breakage (storage switch, bundled defaults, deep links) is caught before deploy.

## Implementation Decisions

### Storage backend (build-time switch)

- The existing snapshot API module keeps its public surface unchanged: list names, fetch by name, save config → name. Views keep calling it; they do not know which backend is active.
- The switch is build-time: dev build → existing dev-server middleware; prod build → localStorage adapter. A prod build never references `/api/snapshots`.
- localStorage schema: single versioned key `pf:snapshots:v1` holding a JSON array of `{ name, createdAt, config }` — the same Snapshot shape the API returns today. No key-per-snapshot, no index key.
- Corrupt/unparseable stored value → treated as an empty list (silent reset), never a crash. Storage-quota errors from save → surfaced as an error message.
- Name minting moves client-side for prod: reuse the existing two-word name generator; on collision with an existing name (defaults, server list, or stored), re-roll. Preserve the existing invariant that a minted Snapshot's name equals its seed.

### Deep links

- Shape: `#/view/<name>?c=<payload>` riding the existing hash router; no new routes.
- Payload: config JSON → gzip via the web-standard `CompressionStream` → base64url. No new dependencies. (~400 chars for a typical config; raw-JSON base64 rejected as the fallback plan only if streaming compression proves unavailable, which it isn't in any WebGPU-capable browser.)
- Resolution precedence in the Viewer: `?c=` payload first → if absent or undecodable, Snapshot name lookup (local storage in prod, server in dev, bundled defaults in both) → if nothing resolves, a friendly not-found state (existing error-path styling).
- Decoded configs pass through the same `normalizeConfig` legacy-upgrade path as fetched Snapshots.
- Viewer shows a subtle "imported from link" hint while the current config came from `?c=` and hasn't been saved.
- Save on an imported config: mint name, persist (prod: localStorage; dev: server), rewrite the URL to the clean `#/view/<name>` form with `?c=` stripped.

### Export popover

- The current Export button opens a small popover/modal with two actions: "Download PNG" (existing full-res export path, unchanged) and "Copy link" (writes the deep link for the *current* config to the clipboard, minting nothing).
- Busy/disabled states for both actions; confirmation feedback on copy. Viewer-only; Gallery cards keep linking by name.

### Default Gallery

- All 7 currently curated Snapshots are copied (not referenced) into a bundled defaults directory under src, loaded via glob-import; the dev-time JSON files remain dev data.
- Defaults render in both dev and prod, merged with the active backend's list (dev: server; prod: localStorage) and deduped by name, defaults losing ties.
- Curation workflow going forward: add/remove/swap JSON files in the defaults directory; no code changes needed.
- The default template's seed file stays as-is; defaults dir is the single source of bundled gallery content.

### OG image script

- One command: `pnpm og [snapshot-name]` (default: the first curated Snapshot). Boots the dev server headlessly via the existing Playwright setup, renders through the existing full-res export path, center-crops 5120×2880 → 1200×630 (40:21), downsamples, writes the PNG into the public directory.
- Art only — no title/text overlay. Deterministic: same snapshot → same image. Re-runnable any time curation changes.

### HTML metadata

- Add to the document head: meta description, theme-color (sampled from the app's default background color), canonical URL, `og:title`/`og:description`/`og:image`/`og:url`/`og:type=website`, Twitter `summary_large_image` card.
- `og:image`, `og:url`, and canonical are absolute `https://flow.haila.fi/...` values kept together in one clearly-marked editable block (OG scrapers require absolute URLs; everything else stays relative). Domain swap later = edit that block.
- OG image path points at the script's output in the public directory; committed once generated.
- Description copy (placeholder, owner-editable): "Generative flow-field art, rendered live in your browser with WebGPU. Sculpt, randomize, and share your own snapshots."

### Build & hosting

- Target: static hosting at a subdomain root (`flow.haila.fi`), HTTPS (required by the existing secure-context/WebGPU capability gate — unchanged behavior, but a deploy constraint).
- Base path stays root-relative; hash router means no server rewrite rules; no env files introduced.
- `build` script already produces the deployable bundle; spec's job is making that bundle actually work (storage, defaults, links, metadata).

## Testing Decisions

- Good tests assert external behavior at the seams, never implementation details.
- Seams (two total, one existing):
  1. **Existing seam — the snapshot API module's public interface** (list/get/save). The localStorage adapter slots behind it; unit tests exercise the adapter through that interface with a stubbed localStorage, covering: save→list→get roundtrip, collision re-roll, corrupt-storage reset, quota-error surfacing.
  2. **New seam — the URL codec** (config ⇄ payload string): pure functions, no DOM. Unit tests: roundtrip, malformed/truncated payload rejection, base64url edge cases, normalize-on-decode.
- Prior art: colocated `*.test.ts` unit specs (e.g. the pipeline's run/normalize tests) and the existing Playwright configs' `webServer` boot pattern.
- One new Playwright **preview-mode smoke spec**: build, serve the prod bundle via the preview server, assert (a) bundled defaults visible in Gallery, (b) a crafted `?c=` deep link decodes and renders, (c) Save persists to localStorage and the cleaned URL survives reload. Dev-mode e2e continues running against the dev server as today.
- OG script is a tool, not a test surface; its smoke coverage is "runs and produces a file with expected dimensions" if cheap, otherwise manual.

## Out of Scope

- Analytics, error tracking (Sentry et al.), sitemap/robots.txt, custom 404 page, any CI/CD deploy pipeline.
- Server-side or cross-device Snapshot sync, accounts, import/export files.
- Gallery-side share buttons (sharing happens in the Viewer popover only).
- Compressing/shrinking the config schema itself (URL payload is already ~400 chars gzipped).
- Any Canvas2D fallback for non-WebGPU browsers (existing capability gate stands).

## Further Notes

- The dev middleware gains nothing new; dev remains the "shared disk" experience, prod is per-browser. This split is intentional and was explicitly chosen.
- Deep links intentionally encode *config*, not identity: two people opening the same link can save under independently minted names.
- OG copy/description is scaffolded placeholder text; the owner edits words in the metadata block without touching code.
- After implementation, README's "Local-only dev tool" framing should gain a short deploy section (build → upload static bundle; HTTPS mandatory).
