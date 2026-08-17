import { describe, expect, it } from "vitest";
import storeSource from "./store.ts?raw";
import {
  categorySlices,
  defaultConfig,
  randomConfig,
  reroll,
  state,
  type SubSeedCategory,
} from "./store";

describe("store module seams", () => {
  it("imports generation semantics from config declarations, not the editor (no state→UI imports)", () => {
    expect(storeSource).not.toMatch(/["'][^"']*components\//);
  });
});

describe("randomConfig", () => {
  it("keeps the full Config shape", () => {
    const cfg = randomConfig();
    expect(Object.keys(cfg).sort()).toEqual(Object.keys(defaultConfig()).sort());
    for (const sub of ["flow", "lines", "color", "post"]) {
      expect(cfg.subSeeds).toHaveProperty(sub);
    }
  });

  it("derives fresh sub-seeds and a minted display name", () => {
    const base = defaultConfig();
    const cfg = randomConfig();
    for (const sub of ["flow", "lines", "color", "post"] as const) {
      expect(cfg.subSeeds[sub]).not.toBe(base.subSeeds[sub]);
    }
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
  ] as const;

  const CATEGORIES = ["flow", "lines", "color", "post"] as SubSeedCategory[];

  it("maps every editor stage to exactly one category", () => {
    expect(Object.values(categorySlices).flat().sort()).toEqual([...ALL_SLICES].sort());
  });

  it("flow rerolls only the flow field; lines rerolls seeds, widths and mask", () => {
    expect(categorySlices.flow).toEqual(["flowField"]);
    expect(categorySlices.lines).toEqual(["seedPoints", "pathTracing", "mask"]);
  });

  for (const category of CATEGORIES) {
    it(`${category}: fresh sub-seed + knob randomization, other categories untouched`, () => {
      state.config = randomConfig();
      const before = JSON.parse(JSON.stringify(state.config));
      reroll(category);
      const after = JSON.parse(JSON.stringify(state.config));
      // fresh sub-seed for the category, others kept
      expect(after.subSeeds[category]).not.toBe(before.subSeeds[category]);
      for (const other of CATEGORIES) {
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
