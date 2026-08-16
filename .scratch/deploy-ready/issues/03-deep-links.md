# 03 — Deep links: codec, viewer resolution, save-rewrites-URL

**What to build:** Sharing works with zero backend. A config can be encoded into a URL as `#/view/<name>?c=<payload>` (gzip via the web-standard CompressionStream + base64url, no new deps, ~400 chars); anyone opening the link sees the exact artwork rendered immediately — in any browser, dev or prod. The Viewer resolves in precedence: `?c=` payload first → Snapshot name lookup → friendly not-found state; undecodable/truncated payloads fall down the chain instead of crashing. Decoded configs pass through the same legacy-upgrade normalization as fetched Snapshots. While viewing an unsaved imported config, the Viewer shows a subtle "imported from link" hint; pressing Save mints a name, persists (prod: localStorage, dev: server), and rewrites the URL to the clean `#/view/<name>` form so refresh loads the stored copy.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [x] Codec roundtrips any config; payload is base64url of gzipped JSON; no new dependencies
- [x] Opening a `?c=` link renders the shared artwork identically in a fresh browser (dev and prod)
- [x] Malformed/truncated payload → name-lookup fallback, then friendly not-found state; never a crash or blank canvas
- [x] Decoded config passes through the same normalize/upgrade path as fetched Snapshots
- [x] "Imported from link" hint visible while current config came from `?c=` and is unsaved
- [x] Save on imported config: mints name, persists, URL cleaned to `#/view/<name>`; reload after save loads stored copy
- [x] Unit tests on the codec seam: roundtrip, malformed rejection, base64url edge cases, normalize-on-decode

## Comments

- Codec: `src/snapshots/link.ts` (gzip via CompressionStream + base64url, no deps; normalize-on-decode; null on any malformed input). Tests `link.test.ts` (9). Viewer precedence + imported hint + save→URL rewrite in `ViewerView.vue`. Dev e2e: deep-link render, malformed→name-lookup, not-found state (`app.spec.ts`). Prod leg asserted by preview smoke (ticket 06).
