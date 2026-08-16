import { reactive } from "vue";
import { randomName } from "../lib/names";
import { deriveRng, randomSeed } from "../lib/rng";
import type { Config, StageSlice } from "../pipeline/schemas";
import { randomAttractors } from "../components/editor/attractors";
import { randomizeSlice } from "../components/editor/controls";
import * as flowField from "../config/flow-field";
import * as seedPoints from "../config/seed-points";
import * as pathTracing from "../config/path-tracing";
import * as mask from "../config/mask";
import * as reflow from "../config/reflow";
import * as coloring from "../config/coloring";
import * as background from "../config/background";
import * as post from "../config/post";
import { seed as defaultSeed } from "../config/seed";
import { onConfigSliceChanged } from "../config/hmr";

export function defaultConfig(): Config {
  return withDerivedSubSeeds({
    seed: defaultSeed,
    subSeeds: { flow: "", color: "", post: "" },
    flowField: { ...flowField.flowField },
    seedPoints: { ...seedPoints.seedPoints },
    pathTracing: { ...pathTracing.pathTracing },
    mask: { ...mask.mask },
    reflow: { attractors: reflow.reflow.attractors.map((a) => ({ ...a })) },
    coloring: { ...coloring.coloring },
    background: { ...background.background },
    post: { ...post.post },
  });
}

function withDerivedSubSeeds(config: Config): Config {
  return {
    ...config,
    subSeeds: {
      flow: `${config.seed}:flow`,
      color: `${config.seed}:color`,
      post: `${config.seed}:post`,
    },
  };
}

export type SubSeedCategory = keyof Config["subSeeds"];

/** Editor stages per randomize category — header reroll buttons match the editor's ⟳. */
export const categorySlices: Record<SubSeedCategory, StageSlice[]> = {
  flow: ["flowField", "seedPoints", "pathTracing", "mask", "reflow"],
  color: ["coloring", "background"],
  post: ["post"],
};

interface AppState {
  config: Config;
  /** Snapshot currently loaded in the viewer, if any. */
  snapshotName: string | null;
}

export const state = reactive<AppState>({
  config: defaultConfig(),
  snapshotName: null,
});

/**
 * Reroll a category: fresh sub-seed (new random stream) + every stage's knobs
 * re-randomized within their control ranges — same as clicking each editor
 * ⟳ in the category, plus a new stream. The reflow attractor list derives
 * deterministically from the fresh flow sub-seed.
 */
export function reroll(category: SubSeedCategory): void {
  const current = state.config as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = { ...current };
  const subSeed = randomSeed();
  for (const slice of categorySlices[category]) {
    next[slice] = rerollSlice(slice, current[slice], subSeed);
  }
  state.config = {
    ...(next as unknown as Config),
    subSeeds: { ...state.config.subSeeds, [category]: subSeed },
  };
}

/** The value a reroll assigns to one slice: flat knobs per control, or the
 * reflow list derived from the fresh sub-seed. */
function rerollSlice(slice: StageSlice, current: unknown, subSeed: string): unknown {
  if (slice === "reflow") return randomAttractors(deriveRng(subSeed, "reflow"));
  return randomizeSlice(slice, current as Record<string, unknown>);
}

export function loadConfig(config: Config, snapshotName: string | null): void {
  state.config = config;
  state.snapshotName = snapshotName;
}

/**
 * An all-random unsaved Config: fresh sub-seeds + every Stage's knobs
 * randomized within their control ranges. Display seed is a minted name —
 * saving mints the real one.
 */
export function randomConfig(): Config {
  const base = defaultConfig();
  const config = { ...base } as Record<string, unknown>;
  const subSeeds = { flow: randomSeed(), color: randomSeed(), post: randomSeed() };
  for (const slice of Object.values(categorySlices).flat()) {
    config[slice] = rerollSlice(slice, base[slice as keyof Config], subSeeds.flow);
  }
  config.subSeeds = subSeeds;
  config.seed = randomName();
  return config as unknown as Config;
}

/** Replace one Stage's config slice (editor controls, HMR pushes). */
export function setSlice(slice: StageSlice, value: unknown): void {
  state.config = { ...state.config, [slice]: value };
}

/** Change the image Seed label. Sub-seeds (real randomness) are untouched. */
export function setSeed(seed: string): void {
  state.config = { ...state.config, seed };
}

// Vite HMR on config modules pushes new slice values into the live config.
onConfigSliceChanged(({ slice, value }) => {
  if (slice === "seed") {
    // a new image Seed re-derives every sub-seed
    state.config = withDerivedSubSeeds({ ...state.config, seed: value as string });
    return;
  }
  state.config = { ...state.config, [slice]: value };
});
