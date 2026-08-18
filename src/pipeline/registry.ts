// The Stage registry: each Stage declared exactly once — slice key, Pipeline
// order (array order), display title, pane binding, randomize category, where
// it runs. schemas.ts stays the single source of the Config slice interfaces
// and StageSlice/StageName unions; this registry is typed against them (plus
// the never-assertions below), so the compiler — not review — catches a Stage
// declared in one place but missing from the other. Adding a Stage: write the
// implementation, add one entry here (and its renderer pass).
import type { StageName } from "./intermediates";
import type { Config, StageSlice } from "./schemas";

/** Sub-seed stream a Stage's randomization draws from. */
export type RandomizeCategory = keyof Config["subSeeds"];

/** One Stage declaration. Position in stageRegistry IS Pipeline order. */
export interface StageEntry {
  /** Config slice this Stage owns. */
  slice: StageSlice;
  /** Display title; the editor-row number derives from Pipeline order. */
  title: string;
  /** Named Intermediate this Stage's editor pane is bound to. */
  pane: StageName;
  /** Randomize category — the sub-seed stream rerolling this Stage replaces. */
  category: RandomizeCategory;
  /** Where this Stage runs: geometry in runGeometry, pixel as GPU passes (composite last, ADR 0001). */
  kind: "geometry" | "pixel";
}

/**
 * The Pipeline: geometry Stages first (runGeometry), then the pixel Stages
 * (Post FX, Background — composite last, ADR 0001) inside the render worker.
 */
export const stageRegistry = [
  { slice: "flowField", title: "Flow Field", pane: "field", category: "flow", kind: "geometry" },
  {
    slice: "seedPoints",
    title: "Seed Points",
    pane: "seedPoints",
    category: "lines",
    kind: "geometry",
  },
  {
    slice: "pathTracing",
    title: "Path Tracing",
    pane: "lines",
    category: "lines",
    kind: "geometry",
  },
  { slice: "mask", title: "Mask", pane: "maskedLines", category: "lines", kind: "geometry" },
  {
    slice: "coloring",
    title: "Coloring",
    pane: "coloredLines",
    category: "color",
    kind: "geometry",
  },
  { slice: "post", title: "FX", pane: "post", category: "post", kind: "pixel" },
  {
    slice: "background",
    title: "Background",
    pane: "background",
    category: "color",
    kind: "pixel",
  },
] as const satisfies readonly StageEntry[];

// Compile-time exhaustiveness: every StageSlice declared exactly once. The
// exports exist only to keep these assertions live; never reference them.
type SliceTuple<T extends readonly StageEntry[]> = { [K in keyof T]: T[K]["slice"] };
type RegistrySlices = SliceTuple<typeof stageRegistry>;

/** The first slice value that appears again later in the tuple. */
type DuplicateSlice<T extends readonly string[]> = T extends readonly [
  infer H extends string,
  ...infer R extends string[],
]
  ? H extends R[number]
    ? H
    : DuplicateSlice<R>
  : never;

/** Instantiation fails with the offending name unless the argument is never. */
type Never<T extends never> = T;

export type _EveryStageSliceDeclared = Never<Exclude<StageSlice, RegistrySlices[number]>>;
export type _NoStageSliceDeclaredTwice = Never<DuplicateSlice<RegistrySlices>>;

/** All stage slices in Pipeline order. */
export const stageSlices: StageSlice[] = stageRegistry.map((stage) => stage.slice);

/** Every pane binding in the registry — tables keyed by it (e.g. editor drawers) are compile-exhaustive. */
export type PaneName = (typeof stageRegistry)[number]["pane"];

/** Panes of the geometry Stages — the key set of the worker payload and Intermediates' geometry part. */
export type GeometryPane = Extract<(typeof stageRegistry)[number], { kind: "geometry" }>["pane"];

/** Geometry Stage panes in Pipeline order; the payload/Intermediates assembly iterates these. */
export const geometryPanes: GeometryPane[] = stageRegistry.flatMap((stage) =>
  stage.kind === "geometry" ? [stage.pane] : [],
);

/** Registry entry union — keeps pane literals narrow (StageEntry widens to StageName). */
type RegistryStage = (typeof stageRegistry)[number];

/** The Stage a Config slice belongs to. */
export function stageBySlice(slice: StageSlice): RegistryStage {
  const stage = stageRegistry.find((s) => s.slice === slice);
  if (!stage) throw new Error(`no Stage declared for Config slice "${slice}"`);
  return stage;
}

/** The named Intermediate (cache/report/pane name) a Stage's output lives under. */
export function paneOf(slice: StageSlice): PaneName {
  return stageBySlice(slice).pane;
}

/**
 * Stage slices per randomize category, derived. The category keys are
 * compile-checked against Config's subSeeds — adding a sub-seed stream
 * without recategorizing Stages fails the build, not the reroll.
 */
export function slicesByCategory(): Record<RandomizeCategory, StageSlice[]> {
  const by: Record<RandomizeCategory, StageSlice[]> = { flow: [], lines: [], color: [], post: [] };
  for (const stage of stageRegistry) by[stage.category].push(stage.slice);
  return by;
}
