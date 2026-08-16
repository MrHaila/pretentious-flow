import { describe, expect, it } from "vitest";
import {
  categorySlices,
  defaultConfig,
  randomConfig,
  reroll,
  state,
  type SubSeedCategory,
} from "./store";

describe("randomConfig", () => {
  it("keeps the full Config shape", () => {
    const cfg = randomConfig();
    expect(Object.keys(cfg).sort()).toEqual(Object.keys(defaultConfig()).sort());
    expect(cfg.subSeeds).toHaveProperty("flow");
    expect(cfg.subSeeds).toHaveProperty("color");
    expect(cfg.subSeeds).toHaveProperty("post");
  });

  it("derives fresh sub-seeds and a minted display name", () => {
    const base = defaultConfig();
    const cfg = randomConfig();
    expect(cfg.subSeeds.flow).not.toBe(base.subSeeds.flow);
    expect(cfg.subSeeds.color).not.toBe(base.subSeeds.color);
    expect(cfg.subSeeds.post).not.toBe(base.subSeeds.post);
    expect(cfg.seed).toMatch(/^[a-z]+-[a-z]+$/);
  });

  it("randomizes every stage slice away from the defaults (all-random)", () => {
    const base = defaultConfig();
    const slices = [
      "flowField",
      "seedPoints",
      "pathTracing",
      "mask",
      "coloring",
      "background",
      "post",
      "dither",
    ] as const;
    // a single knob slice can land exactly on its default by chance
    // (pathTracing: 1/25) — redraw: one all-off-defaults draw must appear
    for (let attempt = 0; attempt < 10; attempt++) {
      const cfg = randomConfig();
      const unchanged = slices.filter(
        (slice) => JSON.stringify(cfg[slice]) === JSON.stringify(base[slice]),
      );
      if (unchanged.length === 0) return;
    }
    expect.unreachable("some slice never left its default across 10 draws");
  });

  it("produces distinct configs on repeated calls (new randomness each time)", () => {
    expect(randomConfig()).not.toEqual(randomConfig());
  });
});

describe("reroll", () => {
  const ALL_SLICES = [
    "flowField",
    "seedPoints",
    "pathTracing",
    "mask",
    "coloring",
    "background",
    "post",
    "dither",
  ] as const;

  it("maps every editor stage to exactly one category", () => {
    expect(Object.values(categorySlices).flat().sort()).toEqual([...ALL_SLICES].sort());
  });

  it("dither rerolls with Post FX", () => {
    expect(categorySlices.post).toEqual(["post", "dither"]);
  });

  it("reroll('post') randomizes the dither knobs within their control ranges", () => {
    state.config = defaultConfig();
    reroll("post");
    const dither = state.config.dither;
    // select may land on "none" — accepted; it must still be a listed option
    expect(["none", "bayer", "blueNoise"]).toContain(dither.algorithm);
    expect(dither.grid).toBeGreaterThanOrEqual(0.05);
    expect(dither.grid).toBeLessThanOrEqual(1);
    const steps = (dither.grid - 0.05) / 0.05;
    expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    expect(Number.isInteger(dither.levels)).toBe(true);
    expect(dither.levels).toBeGreaterThanOrEqual(2);
    expect(dither.levels).toBeLessThanOrEqual(16);
  });

  for (const category of ["flow", "color", "post"] as SubSeedCategory[]) {
    it(`${category}: fresh sub-seed + knob randomization, other categories untouched`, () => {
      state.config = randomConfig();
      const before = JSON.parse(JSON.stringify(state.config));
      reroll(category);
      const after = JSON.parse(JSON.stringify(state.config));
      // fresh sub-seed for the category, others kept
      expect(after.subSeeds[category]).not.toBe(before.subSeeds[category]);
      for (const other of ["flow", "color", "post"] as SubSeedCategory[]) {
        if (other !== category) expect(after.subSeeds[other]).toBe(before.subSeeds[other]);
      }
      // out-of-category slices are exactly untouched
      for (const slice of ALL_SLICES) {
        if (!categorySlices[category].includes(slice)) {
          expect(after[slice], `${slice} must not change`).toEqual(before[slice]);
        }
      }
      // at least one in-category slice actually re-randomized
      const changed = categorySlices[category].filter(
        (slice) => JSON.stringify(after[slice]) !== JSON.stringify(before[slice]),
      );
      expect(changed.length).toBeGreaterThan(0);
    });
  }
});
