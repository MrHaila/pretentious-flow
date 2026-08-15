# Path rendering prototype

Type: prototype
Status: resolved
Blocked by: 01, 02

## Question

How should Lines be traced and rendered? Prototype bi-directional path tracing from sampled points through the flow field, plus width dynamics (thicker mid, thinner ends) and additive blending. Deliver a real rendered line drawing at preview resolution to react to, and record the initial algorithm + Config knobs (line count, step length, termination conditions). The likeliest area of iteration — favor explorable knobs over fixed choices.

## Answer

Prototyped in [prototypes/path-rendering.html](../prototypes/path-rendering.html) (throwaway; static render at 0.5 preview = 2560×1440, canvas display-scaled to viewport).

**Path Tracing Stage — initial implementation:**

- **Bi-directional tracing, correct join**: both halves follow the *same* field line through the seed — direction only flips travel, not the field vector. Joined polyline, seed vertex mid-sequence, per-vertex widths. (First cut inverted the vector for the reverse half → sharp kink at seed; fixed after human review.)
- **Step length: fixed 0.0015** (normalized) — not a meaningful knob, median value kept.
- **Max steps: fixed 200** per direction — mostly lines exit bounds before hitting it; termination = bounds + max steps.
- **Line count: Config knob, range 50–800**, default ~400 (even 100 feels like a lot; 800 plenty).

**Width dynamics (computed in Path Tracing):**

- **Profile: linear taper** (max at seed vertex → 0 at both ends), cosine-sine alternative available but taper is the default.
- **Max width: 8–20 px @5K** (default 12). **End width: 0.**

**Rasterize knobs (validated en passant):**

- Additive blend (`lighter`) confirmed; opacity knob ~0.1–0.2 range good.

**Perf data point:** 225 lines ≈ 22 ms at preview res, Canvas2D — no perf concern for lines themselves; relevant to Post ticket's perf question.
