# 02 — Bundled default gallery

**What to build:** A first-time visitor on any build sees a full Gallery immediately — all 7 currently curated Snapshots bundled into the app and merged with the active backend's list (dev: server snapshots; prod: localStorage), deduped by name with defaults losing ties. The Gallery is never empty and never errors on a missing backend. Going forward, curation is just adding/removing/swapping JSON files in the bundled defaults directory — no code changes. Dev-time snapshot JSON files remain dev data, untouched.

**Blocked by:** 01 — defaults merge into the unified list seam that exists only after the build-time switch lands.

**Status:** ready-for-agent

- [x] All 7 curated Snapshots copied into a bundled defaults directory, loaded via glob-import
- [x] Prod build with empty storage: gallery shows all 7 defaults, no errors
- [x] Dev build: gallery shows defaults + server snapshots, deduped by name (defaults lose ties)
- [x] Prod build with a saved local snapshot: gallery shows defaults + saved item
- [x] Snapshot cards render identically to how they looked in dev (deterministic thumbnails)
- [x] Removing/adding a JSON file in the defaults dir changes the gallery with no other edits

## Comments

- `src/snapshots/defaults/` (7 JSONs, copied) + `defaults.ts` glob-import; merge in `api.listSnapshots`, fallback lookup in `api.getSnapshot` (backend wins ties). Tests: `defaults.test.ts`. "Empty storage"/"saved item" cases asserted by preview smoke spec (ticket 06).
