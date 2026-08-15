# Coloring prototype

Type: prototype
Status: resolved
Blocked by: 01, 03

## Question

Where does color enter: inline during line drawing, as a post-process pass, or both? Prototype a 2D color map over the field (sampling line color by start position and/or where the line ends up) in both placements on top of the traced lines, compare, and decide. The decision affects Stage interfaces (post-coloring may need per-line buffers), so it must land before the spec.

## Answer

Prototyped in [prototypes/coloring.html](../prototypes/coloring.html) (throwaway; identical traced lines in every mode, only color placement varies).

**Decision: per-line uniform color sampled at the line's START position.**

Interface consequences (resolves the open slot from Pipeline decomposition):

- Coloring is a **post-pass over Lines** — no per-vertex color arrays, no intermediate raster input needed. Line gains one field: `color` (assigned by the Coloring Stage, between Mask and Rasterize).
- Color map = 2D hue field over position from its own noise (sub-seed `:color`, color category), not from the flow field itself.

**Coloring Stage Config knobs (validated):** hue base, hue range, map scale, saturation, lightness. Rasterize consumes `line.color` as stroke style — no per-vertex gradient machinery.
