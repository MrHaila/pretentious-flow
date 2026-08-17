import { describe, expect, it } from "vitest";
import { nextTick, watch } from "vue";
import storeSource from "./store.ts?raw";
import { emitConfigSliceChanged } from "../config/hmr";
import {
  categorySlices,
  commitKnob,
  defaultConfig,
  randomConfig,
  reroll,
  setSlice,
  state,
  withKnob,
  type SubSeedCategory,
} from "./store";

describe("store module seams", () => {
  it("imports generation semantics from config declarations, not the editor (no state→UI imports)", () => {
    expect(storeSource).not.toMatch(/["'][^"']*components\//);
  });
});

describe("commitKnob — the one editor commit path", () => {
  it("merges one knob into its slice: siblings, other slices and sub-seeds untouched", () => {
    state.config = defaultConfig();
    const before = JSON.parse(JSON.stringify(state.config));
    const subSeeds = state.config.subSeeds;
    commitKnob("post", "bloomIntensity", 0.42);
    expect(state.config.post.bloomIntensity).toBe(0.42);
    // sibling knob kept, other slices exactly as they were
    expect(state.config.post.bloomRadius).toBe(before.post.bloomRadius);
    for (const slice of [
      "flowField",
      "seedPoints",
      "pathTracing",
      "mask",
      "coloring",
      "background",
    ] as const) {
      expect(state.config[slice]).toEqual(before[slice]);
    }
    // slice commits never touch sub-seed derivation
    expect(state.config.subSeeds).toBe(subSeeds);
  });

  it("produces exactly one new config identity per change (watcher fires once)", async () => {
    state.config = defaultConfig();
    let fires = 0;
    const stop = watch(
      () => state.config,
      () => fires++,
    );
    try {
      commitKnob("mask", "size", 1.1);
      await nextTick();
      expect(fires).toBe(1);
      // one fire per change — no double renders from a single commit
      commitKnob("coloring", "hueBase", 120);
      await nextTick();
      expect(fires).toBe(2);
    } finally {
      stop();
    }
  });
});

describe("withKnob — the single knob merge, pure", () => {
  it("previews exactly what commitKnob commits, without changing state", () => {
    state.config = defaultConfig();
    const before = state.config;
    const preview = withKnob("post", "bloomRadius", 13);
    // pure: no identity change, no content change — drafts never commit
    expect(state.config).toBe(before);
    commitKnob("post", "bloomRadius", 13);
    expect(state.config).toEqual(preview);
  });
});

describe("setSlice — whole-slice commits (editor ⟳, HMR pushes)", () => {
  it("replaces one slice in a single identity change; sub-seeds kept", async () => {
    state.config = defaultConfig();
    const before = JSON.parse(JSON.stringify(state.config));
    const subSeeds = state.config.subSeeds;
    let fires = 0;
    const stop = watch(
      () => state.config,
      () => fires++,
    );
    try {
      setSlice("mask", { ...before.mask, shape: "circle" });
      await nextTick();
      expect(state.config.mask).toEqual({ ...before.mask, shape: "circle" });
      expect(state.config.subSeeds).toBe(subSeeds);
      expect(fires).toBe(1);
    } finally {
      stop();
    }
  });

  it("a seed value re-derives every sub-seed", () => {
    state.config = defaultConfig();
    setSlice("seed", "module-seed");
    expect(state.config.seed).toBe("module-seed");
    expect(state.config.subSeeds).toEqual({
      flow: "module-seed:flow",
      lines: "module-seed:lines",
      color: "module-seed:color",
      post: "module-seed:post",
    });
  });
});

describe("HMR slice pushes route through the commit path", () => {
  it("a stage slice push lands as one identity change, sub-seeds kept", async () => {
    state.config = defaultConfig();
    const before = JSON.parse(JSON.stringify(state.config));
    let fires = 0;
    const stop = watch(
      () => state.config,
      () => fires++,
    );
    try {
      emitConfigSliceChanged({ slice: "mask", value: { ...before.mask, shape: "circle" } });
      await nextTick();
      expect(state.config.mask.shape).toBe("circle");
      expect(state.config.mask).toEqual({ ...before.mask, shape: "circle" });
      expect(state.config.subSeeds).toEqual(before.subSeeds);
      expect(fires).toBe(1);
    } finally {
      stop();
    }
  });

  it("a seed push re-derives every sub-seed (same path as setSlice)", () => {
    state.config = defaultConfig();
    emitConfigSliceChanged({ slice: "seed", value: "hmr-seed" });
    expect(state.config.seed).toBe("hmr-seed");
    expect(state.config.subSeeds).toEqual({
      flow: "hmr-seed:flow",
      lines: "hmr-seed:lines",
      color: "hmr-seed:color",
      post: "hmr-seed:post",
    });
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
