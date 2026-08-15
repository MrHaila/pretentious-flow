# Flow field prototype

Type: prototype
Status: resolved
Blocked by: 01

## Question

How should the Flow Field Stage behave? Prototype a noise-driven 2D vector field with parameterized scale, bend strength, and octaves; sample seed points from it. Deliver a rough interactive artifact to react to (cheap Canvas2D, arrows/particles fine) and record the Config knobs that feel necessary. This stage sets the mood of the whole image — prioritize exploring the parameter space over polish.

## Answer

Prototyped in [prototypes/flow-field.html](../prototypes/flow-field.html) (throwaway, self-contained Canvas2D; arrows/particles/seeds/streamline-trace views over a seeded fBm field). Verdict from human reaction:

**Flow Field Stage — initial implementation + Config knobs:**

- **Noise type: value noise** (smoother, rounder features; subjectively better than perlin here). Keep noise type as a Config knob — the selector earned its place.
- **Octaves: 2** default; 1–4 sensible range.
- **Scale: range 2–5** (lower bound ~2, upper ~5 — outside that is dead space).
- **Bend strength: 0.4–2.0** (below 0.4 uninteresting, above 2 too much).
- **Persistence: keep, high-biased** — interesting at high values; default ~0.6–0.7, range maybe 0.4–0.9.
- Angle offset: harmless, cheap, keep as knob.

**Seed Points Stage — initial implementation:**

- **Distribution: uniform random** (seeded). Poisson/grid rejected for v1 default.
- Count matters little interactively but stays relevant for the static image — a Config knob, judged again during Path Rendering.

**Notes for later tickets:**

- Particle animation = prototype tooling only, not app behavior (and confirms no real-time concern). Static streamline trace was the useful proxy for the final image.
- Field velocity at sample points (mentioned in Pipeline decomposition as width input) is available from the sampler.
