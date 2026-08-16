# 01 — localStorage snapshot adapter + build-time switch

**What to build:** On a deployed (prod) build, a visitor can tweak a Snapshot in the Stage Editor and save it; it persists in their browser across reloads and appears in their Gallery on the next visit. Saving mints a two-word name client-side (re-rolling on collision, name==seed invariant preserved), and a corrupt or full localStorage degrades gracefully — corrupt data resets to empty, quota errors surface as a message instead of a crash. Dev builds keep the existing dev-server snapshot workflow byte-for-byte; the mode is decided at build time so a prod build never references the server API. Views keep consuming the existing snapshot-API interface (list/get/save) and stay ignorant of which backend is active.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [x] Dev build (`vp dev`): server-backed save/list/get behaves exactly as before
- [x] Prod build: save→reload→gallery roundtrip works with no network calls to `/api/snapshots`
- [x] Stored shape: single versioned key holding the Snapshot array; same `{name, createdAt, config}` shape the API returns
- [x] Name minting client-side: two-word generator, collision re-roll, minted name equals seed
- [x] Corrupt stored value → treated as empty list, app does not crash
- [x] Storage-quota failure → user-visible error, no crash
- [x] Unit tests through the snapshot-API seam with stubbed storage: roundtrip, collision re-roll, corrupt reset, quota surfacing

## Comments

- Implemented in `src/snapshots/{backend,local,server,api}.ts`. Build-time switch via `import.meta.env.PROD` ternary — verified tree-shaken (grep of dist/ finds no `api/snapshots`). Adapter unit tests: `src/snapshots/local.test.ts`; seam-level tests (merge, defaults fallback, reserved-name re-roll) in `api.test.ts` — minting re-rolls past bundled default names too (spec: "defaults, server list, or stored"); numeric-suffix tail mirrors the dev server's pathological-collision behavior. Review follow-up: backend failures other than not-found now surface instead of falling back to defaults.
