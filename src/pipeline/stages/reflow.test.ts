import { describe, expect, it } from "vitest";
import type { ReflowAttractor, ReflowConfig } from "../schemas";
import type { Line } from "../../lib/types";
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

  it("anchors the start point, moves the shape, recomputes start", () => {
    const out = reflowStage(flatField, [line], cfg)[0]!;
    expect(out.pts[0]).toEqual(line.pts[0]);
    expect(out.start).toBe(out.pts[0]);
    const moved = out.pts.some(
      (p, i) => Math.hypot(p.x - line.pts[i]!.x, p.y - line.pts[i]!.y) > 1e-9,
    );
    expect(moved).toBe(true);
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
