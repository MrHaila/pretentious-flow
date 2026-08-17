import { reactive } from "vue";
import { randomName } from "../lib/names";
import { randomSeed } from "../lib/rng";
import type { Config, StageSlice } from "../pipeline/schemas";
import { slicesByCategory, type RandomizeCategory } from "../pipeline/registry";
import { randomizeSlice } from "../config/declarations";
import * as flowField from "../config/flow-field";
import * as seedPoints from "../config/seed-points";
import * as pathTracing from "../config/path-tracing";
import * as mask from "../config/mask";
import * as coloring from "../config/coloring";
import * as background from "../config/background";
import * as post from "../config/post";
import { seed as defaultSeed } from "../config/seed";
import { onConfigSliceChanged, type ConfigSlice } from "../config/hmr";

export function defaultConfig(): Config {
  return withDerivedSubSeeds({
    seed: defaultSeed,
    subSeeds: { flow: "", lines: "", color: "", post: "" },
    flowField: { ...flowField.flowField },
    seedPoints: { ...seedPoints.seedPoints },
    pathTracing: { ...pathTracing.pathTracing },
    mask: { ...mask.mask },
    coloring: { ...coloring.coloring },
    post: { ...post.post },
    background: { ...background.background },
  });
}

function withDerivedSubSeeds(config: Config): Config {
  return {
    ...config,
    subSeeds: {
      flow: `${config.seed}:flow`,
      lines: `${config.seed}:lines`,
      color: `${config.seed}:color`,
      post: `${config.seed}:post`,
    },
  };
}

export type SubSeedCategory = RandomizeCategory;

/** Editor stages per randomize category — derived from the Stage registry. */
export const categorySlices = slicesByCategory();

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
 * ⟳ in the category, plus a new stream.
 */
export function reroll(category: SubSeedCategory): void {
  const current = state.config as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = { ...current };
  for (const slice of categorySlices[category]) {
    next[slice] = randomizeSlice(slice, current[slice] as Record<string, unknown>);
  }
  state.config = {
    ...(next as unknown as Config),
    subSeeds: { ...state.config.subSeeds, [category]: randomSeed() },
  };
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
  for (const slice of Object.values(categorySlices).flat()) {
    config[slice] = randomizeSlice(slice, base[slice] as unknown as Record<string, unknown>);
  }
  config.subSeeds = {
    flow: randomSeed(),
    lines: randomSeed(),
    color: randomSeed(),
    post: randomSeed(),
  };
  config.seed = randomName();
  return config as unknown as Config;
}

/**
 * The Config with one slice replaced — the single slice merge. A pushed seed
 * re-derives every sub-seed. Pure: callers commit it or preview it.
 */
function withSlice(slice: ConfigSlice, value: unknown): Config {
  if (slice === "seed") {
    // a new image Seed re-derives every sub-seed
    return withDerivedSubSeeds({ ...state.config, seed: value as string });
  }
  return { ...state.config, [slice]: value } as Config;
}

/**
 * The one commit path for whole-slice values (editor ⟳, HMR pushes): a
 * single config identity change. (`setSeed` is the label-only seed change.)
 */
export function setSlice(slice: ConfigSlice, value: unknown): void {
  state.config = withSlice(slice, value);
}

/**
 * The Config one editor knob change produces — the single knob merge. Pure:
 * drag drafts render it (via the view), `commitKnob` commits it.
 */
export function withKnob(slice: StageSlice, key: string, value: unknown): Config {
  const current = state.config[slice] as unknown as Record<string, unknown>;
  return withSlice(slice, { ...current, [key]: value });
}

/** Commit one editor knob (a control's change event): one identity change. */
export function commitKnob(slice: StageSlice, key: string, value: unknown): void {
  state.config = withKnob(slice, key, value);
}

/** Change the image Seed label. Sub-seeds (real randomness) are untouched. */
export function setSeed(seed: string): void {
  state.config = { ...state.config, seed };
}

// Vite HMR on config modules pushes new slice values into the live config.
onConfigSliceChanged(({ slice, value }) => setSlice(slice, value));
