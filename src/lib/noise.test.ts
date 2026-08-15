import { describe, expect, it } from "vitest";
import { makeValueNoise, makePerlin, fbm } from "./noise";
import { mulberry32 } from "./rng";

const rand = mulberry32(1234);

describe("makeValueNoise", () => {
  it("is deterministic for the same seed", () => {
    const a = makeValueNoise(mulberry32(7));
    const b = makeValueNoise(mulberry32(7));
    expect(a(0.3, 0.7)).toBe(b(0.3, 0.7));
    expect(a(1.2, 4.5)).toBe(b(1.2, 4.5));
  });

  it("differs across seeds", () => {
    const a = makeValueNoise(mulberry32(7));
    const b = makeValueNoise(mulberry32(8));
    expect(a(0.3, 0.7)).not.toBe(b(0.3, 0.7));
  });

  it("returns values within [-1, 1]", () => {
    const n = makeValueNoise(mulberry32(99));
    for (let i = 0; i < 500; i++) {
      const v = n(rand() * 10, rand() * 10);
      expect(v).toBeGreaterThanOrEqual(-1.0001);
      expect(v).toBeLessThanOrEqual(1.0001);
    }
  });

  it("interpolates smoothly: midpoint of a cell is between corner influences", () => {
    const n = makeValueNoise(mulberry32(5));
    // sample along x within one cell: successive small steps change slowly
    let prev = n(0.1, 0.1);
    for (let x = 0.1005; x < 0.2; x += 0.0005) {
      const v = n(x, 0.1);
      expect(Math.abs(v - prev)).toBeLessThan(0.01);
      prev = v;
    }
  });

  it("tiles at the lattice period", () => {
    const n = makeValueNoise(mulberry32(11));
    expect(n(0.25, 0.25)).toBeCloseTo(n(256.25, 0.25), 10);
    expect(n(0.25, 0.25)).toBeCloseTo(n(0.25, 256.25), 10);
  });
});

describe("makePerlin", () => {
  it("is deterministic for the same seed", () => {
    const a = makePerlin(mulberry32(7));
    const b = makePerlin(mulberry32(7));
    expect(a(0.3, 0.7)).toBe(b(0.3, 0.7));
  });

  it("returns values within [-1, 1]", () => {
    const n = makePerlin(mulberry32(99));
    for (let i = 0; i < 500; i++) {
      const v = n(rand() * 10, rand() * 10);
      expect(v).toBeGreaterThanOrEqual(-1.0001);
      expect(v).toBeLessThanOrEqual(1.0001);
    }
  });

  it("is zero at lattice points (classic Perlin property)", () => {
    const n = makePerlin(mulberry32(21));
    expect(n(3, 4)).toBeCloseTo(0, 5);
    expect(n(10, 2)).toBeCloseTo(0, 5);
  });
});

describe("fbm", () => {
  it("sums octaves deterministically", () => {
    const base = makeValueNoise(mulberry32(3));
    const a = fbm(base, 0.4, 0.6, { scale: 3, octaves: 2, persistence: 0.65 });
    const b = fbm(base, 0.4, 0.6, { scale: 3, octaves: 2, persistence: 0.65 });
    expect(a).toBe(b);
  });

  it("with one octave matches the base noise exactly", () => {
    const base = makeValueNoise(mulberry32(3));
    expect(fbm(base, 0.4, 0.6, { scale: 3, octaves: 1, persistence: 0.5 })).toBe(
      base(0.4 * 3, 0.6 * 3),
    );
  });

  it("is normalized to the base range regardless of octave count", () => {
    const base = makeValueNoise(mulberry32(3));
    for (const octaves of [1, 2, 4]) {
      const v = fbm(base, 0.37, 0.81, { scale: 3, octaves, persistence: 0.65 });
      expect(v).toBeGreaterThanOrEqual(-1.0001);
      expect(v).toBeLessThanOrEqual(1.0001);
    }
  });
});
