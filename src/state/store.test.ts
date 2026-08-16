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
    const cfg = randomConfig();
    const changed = (
      ["flowField", "seedPoints", "pathTracing", "mask", "coloring", "background", "post"] as const
    ).filter((slice) => JSON.stringify(cfg[slice]) !== JSON.stringify(base[slice]));
    // each slice has many knobs — the odds of ALL stages landing on defaults are nil
    expect(changed.length).toBe(7);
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
  ] as const;

  it("maps every editor stage to exactly one category", () => {
    expect(Object.values(categorySlices).flat().sort()).toEqual([...ALL_SLICES].sort());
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
