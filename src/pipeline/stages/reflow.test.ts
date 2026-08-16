import { describe, expect, it } from "vitest";
import type { ReflowAttractor, ReflowConfig } from "../schemas";
import type { Line, Pt } from "../../lib/types";
import { TRACE_STEP } from "./path-tracing";
import { reflowStage } from "./reflow";

/** Flat field pointing +x — the simplest backdrop for hand-worked vector expectations. */
const flatField = () => 0;

function makeLine(pts: { x: number; y: number }[]): Line {
  return {
    pts: pts.map((p) => ({ ...p })),
    widths: pts.map((_, i) => (i === 0 ? 5 : 1)),
    seedIdx: 0,
    index: 7,
    start: { ...pts[0]! },
  };
}

/** Straight horizontal line of n points at y, starting at x0. */
function hLine(n: number, x0 = 0.2, y = 0.5): Line {
  return makeLine(Array.from({ length: n }, (_, i) => ({ x: x0 + i * TRACE_STEP, y })));
}

/** Curved field — any anchor/convention error compounds visibly along it. */
const curvedField = (_x: number, y: number): number => 0.8 * Math.sin(6 * y) + 0.3;

/**
 * Line traced bi-directionally outward from a middle seed, exactly like Path
 * Tracing: forward and backward halves follow the field line through the seed.
 */
function tracedLine(
  field: (x: number, y: number) => number,
  seed: Pt,
  forwardSteps: number,
  backwardSteps: number,
): Line {
  const forward: Pt[] = [{ ...seed }];
  const backward: Pt[] = [];
  for (const dir of [1, -1] as const) {
    let x = seed.x;
    let y = seed.y;
    const pts = dir === 1 ? forward : backward;
    const steps = dir === 1 ? forwardSteps : backwardSteps;
    for (let i = 0; i < steps; i++) {
      const angle = field(x, y);
      x += Math.cos(angle) * TRACE_STEP * dir;
      y += Math.sin(angle) * TRACE_STEP * dir;
      pts.push({ x, y });
    }
  }
  backward.reverse();
  const pts = backward.concat(forward);
  return {
    pts,
    widths: pts.map(() => 1),
    seedIdx: backward.length,
    index: 0,
    start: pts[0]!,
  };
}

const pathLength = (line: Line): number => {
  let sum = 0;
  for (let i = 0; i < line.pts.length - 1; i++) {
    sum += Math.hypot(line.pts[i + 1]!.x - line.pts[i]!.x, line.pts[i + 1]!.y - line.pts[i]!.y);
  }
  return sum;
};

describe("reflowStage: empty attractor list", () => {
  it("passes lines through unchanged (new array, same Line objects)", () => {
    const lines = [hLine(4), hLine(5)];
    const out = reflowStage(flatField, lines, { attractors: [] });
    expect(out).not.toBe(lines);
    expect(out.length).toBe(2);
    expect(out[0]).toBe(lines[0]);
    expect(out[1]).toBe(lines[1]);
  });
});

describe("reflowStage: field math", () => {
  it("strict cutoff: no influence at or beyond the radius", () => {
    // attractor 0.2 above the line (radius 0.15 in min-dim units): the line's
    // distance is 0.2 > 0.15 → straight pass-through of the traced shape
    const attractor: ReflowAttractor = { x: 0.5, y: 0.3, radius: 0.15, strength: 3, swirl: 0.6 };
    const line = hLine(6);
    const out = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    for (let i = 0; i < line.pts.length; i++) {
      expect(out.pts[i]!.y).toBeCloseTo(line.pts[i]!.y, 12);
    }
  });

  it("pulls the line toward an attracting center inside the radius", () => {
    // attractor above the line, inside its radius: passing points must bend up (−y)
    const attractor: ReflowAttractor = { x: 0.2, y: 0.42, radius: 0.1, strength: 2, swirl: 0 };
    const line = hLine(6);
    const out = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    const dy = out.pts[1]!.y - out.pts[0]!.y;
    expect(dy).toBeLessThan(0);
  });

  it("negative strength repels instead of attracting", () => {
    // same geometry, sign flipped: the bend must point away from the center
    const attractor: ReflowAttractor = { x: 0.2, y: 0.42, radius: 0.1, strength: 2, swirl: 0 };
    const repeller: ReflowAttractor = { ...attractor, strength: -2 };
    const line = hLine(6);
    const pulled = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    const pushed = reflowStage(flatField, [line], { attractors: [repeller] })[0]!;
    const pulledDy = pulled.pts[1]!.y - pulled.pts[0]!.y;
    const pushedDy = pushed.pts[1]!.y - pushed.pts[0]!.y;
    expect(pushedDy).toBeGreaterThan(0);
    expect(pushedDy).toBeCloseTo(-pulledDy, 12);
  });

  it("swirl sign selects circulation chirality", () => {
    // point due east of the center: tangential = ±y depending on chirality,
    // radial share 0 at |swirl| = 1; strong vortex dominates the flat flow
    const cw: ReflowAttractor = { x: 0.21, y: 0.5, radius: 0.1, strength: 10, swirl: 1 };
    const ccw: ReflowAttractor = { ...cw, swirl: -1 };
    const line = hLine(2, 0.25, 0.5);
    const a = reflowStage(flatField, [line], { attractors: [cw] })[0]!;
    const b = reflowStage(flatField, [line], { attractors: [ccw] })[0]!;
    const dyA = a.pts[1]!.y - a.pts[0]!.y;
    const dyB = b.pts[1]!.y - b.pts[0]!.y;
    expect(Math.abs(dyA)).toBeGreaterThan(0.5 * TRACE_STEP); // clearly circulating
    expect(dyB).toBeCloseTo(-dyA, 12);
  });

  it("d = 0 uses the tangential fallback (no NaN, defined unit direction)", () => {
    // line starts exactly at the center: flow +x, fallback vortex +y (scaled
    // space) → first step heads normalize((1,0) + (0,1)) = diagonal
    const attractor: ReflowAttractor = { x: 0.2, y: 0.5, radius: 0.1, strength: 1, swirl: 0.6 };
    const line = hLine(2, 0.2, 0.5);
    const out = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    const step = { x: out.pts[1]!.x - out.pts[0]!.x, y: out.pts[1]!.y - out.pts[0]!.y };
    expect(Number.isFinite(step.x)).toBe(true);
    expect(Number.isFinite(step.y)).toBe(true);
    expect(Math.hypot(step.x, step.y)).toBeCloseTo(TRACE_STEP, 12);
    expect(step.x).toBeCloseTo(TRACE_STEP / Math.SQRT2, 12);
    expect(step.y).toBeCloseTo(TRACE_STEP / Math.SQRT2, 12);
  });
});

describe("reflowStage: shape moves, everything else is preserved", () => {
  const attractor: ReflowAttractor = { x: 0.5, y: 0.5, radius: 0.2, strength: 1.5, swirl: 0.7 };
  const cfg: ReflowConfig = { attractors: [attractor] };
  const line = hLine(60, 0.42, 0.5);

  it("keeps the point count and the total path length exactly", () => {
    const out = reflowStage(flatField, [line], cfg)[0]!;
    expect(out.pts.length).toBe(line.pts.length);
    expect(pathLength(out)).toBeCloseTo(pathLength(line), 10);
    expect(pathLength(out)).toBeCloseTo((line.pts.length - 1) * TRACE_STEP, 10);
  });

  it("anchors the seed point, moves the shape, recomputes start", () => {
    const out = reflowStage(flatField, [line], cfg)[0]!;
    expect(out.pts[out.seedIdx]).toEqual(line.pts[line.seedIdx]);
    expect(out.start).toBe(out.pts[0]);
    const moved = out.pts.some(
      (p, i) => Math.hypot(p.x - line.pts[i]!.x, p.y - line.pts[i]!.y) > 1e-9,
    );
    expect(moved).toBe(true);
  });

  it("keeps count and length exactly for a middle-seeded line bent through in both halves", () => {
    const line = tracedLine(curvedField, { x: 0.5, y: 0.5 }, 70, 50);
    const out = reflowStage(curvedField, [line], cfg)[0]!;
    expect(out.pts.length).toBe(line.pts.length);
    expect(out.seedIdx).toBe(line.seedIdx);
    expect(pathLength(out)).toBeCloseTo((line.pts.length - 1) * TRACE_STEP, 10);
    // both halves pass the attractor near the seed — both must move
    expect(out.pts[0]!.y).not.toBe(line.pts[0]!.y);
    expect(out.pts[out.pts.length - 1]!.y).not.toBe(line.pts[line.pts.length - 1]!.y);
  });

  it("passes widths, seedIdx and index through untouched on a new object", () => {
    const out = reflowStage(flatField, [line], cfg)[0]!;
    expect(out).not.toBe(line);
    expect(out.widths).toBe(line.widths);
    expect(out.seedIdx).toBe(line.seedIdx);
    expect(out.index).toBe(line.index);
  });

  it("keeps stepping outside [0,1]² — no bounds truncation", () => {
    // strong attractor just past the right edge drags the line out of canvas
    const edge: ReflowAttractor = { x: 1.02, y: 0.5, radius: 0.2, strength: 3, swirl: 0 };
    const near = hLine(80, 0.9, 0.5);
    const out = reflowStage(flatField, [near], { attractors: [edge] })[0]!;
    expect(Math.max(...out.pts.map((p) => p.x))).toBeGreaterThan(1);
    expect(out.pts.length).toBe(near.pts.length);
  });
});

describe("reflowStage: locality — areas without attractors are untouched", () => {
  it("a line that never enters an influence circle re-integrates to itself exactly", () => {
    const line = tracedLine(curvedField, { x: 0.5, y: 0.8 }, 80, 60);
    const attractor: ReflowAttractor = { x: 0.5, y: 0.15, radius: 0.1, strength: 3, swirl: 0.8 };
    const out = reflowStage(curvedField, [line], { attractors: [attractor] })[0]!;
    expect(out.pts).toEqual(line.pts);
  });

  it("bends only the half that crosses the vortex; the other half stays exact", () => {
    // straight line, seed at (0.4, 0.5): forward half heads +x under the
    // attractor, backward half (x < 0.4) never comes near it
    const line = tracedLine(flatField, { x: 0.4, y: 0.5 }, 40, 30);
    const attractor: ReflowAttractor = { x: 0.45, y: 0.48, radius: 0.05, strength: 2, swirl: 0 };
    const out = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    const seedIdx = out.seedIdx;
    // backward half + seed: untouched, bit-exact
    expect(out.pts.slice(0, seedIdx + 1)).toEqual(line.pts.slice(0, seedIdx + 1));
    // forward half entered the influence circle from ~x 0.425 on — bent upward
    const tail = out.pts.slice(seedIdx + 20);
    expect(tail.length).toBeGreaterThan(0);
    for (let i = seedIdx + 20; i < out.pts.length; i++) {
      expect(out.pts[i]!.y).toBeLessThan(line.pts[i]!.y);
    }
  });

  it("an attractor over the backward half leaves the forward half exact", () => {
    const line = tracedLine(flatField, { x: 0.4, y: 0.5 }, 40, 30);
    const attractor: ReflowAttractor = { x: 0.37, y: 0.47, radius: 0.05, strength: 2, swirl: 0 };
    const out = reflowStage(flatField, [line], { attractors: [attractor] })[0]!;
    const seedIdx = out.seedIdx;
    expect(out.pts.slice(seedIdx)).toEqual(line.pts.slice(seedIdx));
    // the backward arm follows its upstream streamline, which skirts the
    // inflow region from below (forward arms wind in; backward arms diverge out)
    expect(out.pts[0]!.y).toBeGreaterThan(line.pts[0]!.y);
    expect(out.start).toBe(out.pts[0]);
  });
});

describe("reflowStage: determinism", () => {
  it("same field, lines and config → identical output", () => {
    const lines = [hLine(30, 0.3, 0.4), hLine(20, 0.6, 0.7)];
    const cfg: ReflowConfig = {
      attractors: [
        { x: 0.5, y: 0.5, radius: 0.2, strength: 1, swirl: 0.6 },
        { x: 0.3, y: 0.4, radius: 0.1, strength: -1.5, swirl: -0.8 },
      ],
    };
    expect(reflowStage(flatField, lines, cfg)).toEqual(reflowStage(flatField, lines, cfg));
  });
});
