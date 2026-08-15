import { describe, expect, it } from "vitest";
import type { Rng } from "../../lib/rng";
import { deriveRng } from "../../lib/rng";
import type { Line } from "../../lib/types";
import type { ColoringConfig } from "../schemas";
import { coloringStage } from "./coloring";

const rng: Rng = deriveRng("test:color", "coloring");

const cfg = (over: Partial<ColoringConfig> = {}): ColoringConfig => ({
  hueBase: 210,
  hueRange: 120,
  mapScale: 2,
  saturation: 70,
  lightness: 60,
  widthBoost: 0,
  turnBoost: 0,
  ...over,
});

/** 4-pt zigzag: straight, then a 90° turn at vertex 2. */
const zigzag = (): Line => ({
  pts: [
    { x: 0.1, y: 0.5 },
    { x: 0.2, y: 0.5 },
    { x: 0.3, y: 0.5 },
    { x: 0.3, y: 0.6 },
  ],
  widths: [0, 6, 12, 6],
  seedIdx: 2,
  index: 0,
  start: { x: 0.3, y: 0.5 },
});

describe("coloringStage glow", () => {
  it("omits glow entirely when both boosts are 0", () => {
    const lines = coloringStage([zigzag()], cfg(), rng);
    expect(lines[0].glow).toBeUndefined();
  });

  it("assigns every line an hsl color", () => {
    for (const line of coloringStage([zigzag()], cfg({ turnBoost: 50 }), rng)) {
      expect(line.color).toMatch(/^hsl\(/);
    }
  });

  it("widthBoost 100 → glow 1 at the max-width vertex, 0 at hairline ends", () => {
    const [line] = coloringStage([zigzag()], cfg({ widthBoost: 100 }), rng);
    expect(line.glow).toHaveLength(4);
    expect(line.glow![0]).toBeCloseTo(0, 10);
    expect(line.glow![1]).toBeCloseTo(0.5, 10);
    expect(line.glow![2]).toBeCloseTo(1, 10);
    expect(line.glow![3]).toBeCloseTo(0.5, 10);
  });

  it("turnBoost → 0 on straight/endpoint vertices, 0.5 at a 90° turn", () => {
    const [line] = coloringStage([zigzag()], cfg({ turnBoost: 100 }), rng);
    expect(line.glow![0]).toBe(0); // endpoint
    expect(line.glow![1]).toBeCloseTo(0, 10); // straight
    expect(line.glow![2]).toBeCloseTo(0.5, 10); // 90° = π/2 → (π/2)/π
    expect(line.glow![3]).toBe(0); // endpoint
  });

  it("normalizes turn angle across the ±π wrap", () => {
    // segment A heading ≈179°, segment B heading ≈−179° → true turn ≈2°
    const t = Math.tan((Math.PI / 180) * 1);
    const line: Line = {
      pts: [
        { x: 0, y: 0 },
        { x: -0.1, y: 0.1 * t },
        { x: -0.2, y: 0 },
      ],
      widths: [1, 1, 1],
      seedIdx: 0,
      index: 0,
      start: { x: 0, y: 0 },
    };
    const [out] = coloringStage([line], cfg({ turnBoost: 100 }), rng);
    expect(out.glow![1]).toBeCloseTo(2 / 180, 3);
  });

  it("combines both terms and clamps to 1", () => {
    const [line] = coloringStage([zigzag()], cfg({ widthBoost: 100, turnBoost: 100 }), rng);
    // vertex 2: width 1 + turn 0.5 → clamped to 1
    expect(line.glow![2]).toBe(1);
    // vertex 1: width 0.5 + turn 0
    expect(line.glow![1]).toBeCloseTo(0.5, 10);
  });

  it("is deterministic for a given rng", () => {
    const a = coloringStage([zigzag()], cfg({ turnBoost: 50 }), deriveRng("s", "coloring"));
    const b = coloringStage([zigzag()], cfg({ turnBoost: 50 }), deriveRng("s", "coloring"));
    expect(a).toEqual(b);
  });
});
