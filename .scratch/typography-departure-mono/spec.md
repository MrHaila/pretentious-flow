# Spec: Departure Mono typography

Status: ready-for-agent

## Problem Statement

The app uses the generic `ui-monospace, Menlo, monospace` stack. It looks like a default system font and gives the tool no typographic identity — odd for a generative-art dev tool with a retro, technical aesthetic.

## Solution

Switch all app typography to [Departure Mono](https://www.departuremono.com/) — a free pixel-style monospace font — self-hosted, and retune text styling (sizes, weights, letter/line spacing, case) across the Gallery, Viewer, and Stage Editor so UI chrome reads crisp and intentional at the font's native small sizes, taking the Departure Mono website's own styling as the design reference.

## User Stories

1. As an artist using the Gallery, I want the app to use a distinctive pixel monospace font, so that the tool feels like a crafted instrument rather than an unstyled default.
2. As an artist, I want text to render crisp and legible at the font's intended sizes, so that labels and names never look blurry or awkwardly scaled.
3. As an artist browsing the Gallery, I want snapshot names and metadata set in Departure Mono at a size tuned for it, so that card text is easily scannable.
4. As an artist renaming a Snapshot, I want the rename input to use the same font and sizing as the display text, so that editing feels seamless and the text doesn't jump on commit.
5. As an artist in the Viewer, I want buttons and labels styled consistently with the pixel font's character, so that the chrome matches the artwork's technical vibe.
6. As an artist in the Stage Editor, I want stage names, control labels, and numeric inputs legible at small pixel-font sizes, so that I can tweak Config values without squinting.
7. As an artist in the Stage Editor, I want emphasis (stage headers, active states) expressed through ALL CAPS plus the font's bold weight and spacing rather than generic weights and title casing, so that hierarchy looks designed and matches the retro aesthetic.
8. As an artist, I want headers and small muted metadata texts (labels, hints) set in ALL CAPS, so that the retro pixel-font character comes through and small text stays legible.
9. As an artist working offline, I want the font served locally, so that the dev tool never depends on a network fetch for its UI.
10. As an artist, I want no layout regressions from the font swap, so that controls, cards, and panes keep their current layout behavior (wrap, overflow, alignment) with only spacing retuned.
11. As a developer, I want the font declared once as a global `@font-face` with a sensible fallback stack, so that components inherit it without per-component font-family declarations.

## Implementation Decisions

- **Font delivery**: vendor `DepartureMono-Regular.woff2` (and bold weight if available from the official release) into the app's public assets; declare `@font-face` in the global stylesheet. No CDN, no npm package (it isn't on npm). Fallback stack remains `monospace`.
- **Global application**: set Departure Mono on `:root`/`body` in the global stylesheet; all components inherit. Remove any per-component `font-family`/`font: inherit` overrides that become redundant (keep `font: inherit` on form controls since inputs/buttons don't inherit by default).
- **Reference design**: the departuremono.com site's own styling is the design reference — small root size (site uses 11px), unit-based scaling, tight line heights, `font-synthesis: none` so the browser doesn't fake weights, and standard antialiasing settings for crisp pixel-glyph rendering.
- **Size retune**: audit every hardcoded font size in components (currently 10–13px) and re-derive them from a single root size with relative units, keeping sizes near the font's native pixel grid. Component spacing (padding, control sizes) adjusted where the new metrics need it.
- **Case retune**: headers and small muted texts (labels, hints, metadata) switch from title casing to ALL CAPS — fits the retro pixel style and improves small-size legibility. Prefer CSS `text-transform: uppercase` over changing source strings where content is display-only (keep Snapshot names untouched — they are Seeds and must keep their exact casing).
- **Weight/styling retune**: Departure Mono has limited weights; replace `font-weight: 600` faux-bold usage with the font's real bold or with case/letter-spacing/size emphasis per the reference site's approach.
- **Scope of styling changes**: global stylesheet plus the affected component styles in Gallery, Viewer, and Stage Editor chrome only. No canvas/image rendering changes — the font affects UI chrome, not generated artwork.

## Testing Decisions

- Per user decision: **no automated tests** for this change. It is pure styling; verification is manual review in the dev server (Gallery, Viewer, Stage Editor, rename flow, disabled/hover button states).
- Existing e2e tests must continue to pass (they are behavior-based and don't assert styles, so the font swap shouldn't affect them — worth a run to confirm no layout-induced selector breakage).

## Out of Scope

- Any change to the generative pipeline, Config, Snapshot storage, or export.
- Redesigning layout, color palette, or component structure beyond what the font's metrics require.
- Light-mode / color-scheme changes (app stays dark).
- Subsetting or self-hosting format variants beyond woff2 (plus woff fallback only if trivially available).

## Further Notes

- Official font files and license/attribution: https://www.departuremono.com/ — the site distributes the font freely; keep the license file alongside the vendored font if one ships with the download.
- The site's CSS sets `font-feature-settings: "locl"` on its `@font-face`; worth copying verbatim.
- Pixel-style fonts blur when scaled to non-native sizes; prefer integer pixel sizes or the site's em-unit approach over fractional sizes.
