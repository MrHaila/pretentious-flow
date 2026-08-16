# 04 — Export popover with copy-link

**What to build:** The current Export button becomes a popover/modal with two actions: "Download PNG" (the existing full-res export path, unchanged) and "Copy link", which writes the deep link for the *current* config to the clipboard without minting or saving anything. Both actions show busy/disabled states while working and clear confirmation feedback on success. Lives in the Viewer only; Gallery cards keep linking by name.

**Blocked by:** 03 — copy-link uses the URL codec.

**Status:** ready-for-agent

- [x] Export button opens popover with exactly two actions
- [x] "Download PNG" produces the same full-res PNG as the current single-purpose button
- [x] "Copy link" puts a working `?c=` deep link for the current config on the clipboard
- [x] Busy state disables re-triggering while export/copy is in flight
- [x] Copy success shows confirmation feedback
- [x] Popover dismisses cleanly (outside click / explicit close) without side effects

## Comments

- `src/components/ExportMenu.vue` (presentational; Viewer owns exportPng/copyLink via deepLinkUrl). Busy/disabled states, "link copied" confirmation, outside-click + Escape dismiss. e2e: popover copy→clipboard→renders + export download updated in `app.spec.ts`.
