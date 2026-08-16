import type { Config, StageSlice } from "../../pipeline/schemas";

export type ControlDef =
  | { type: "range"; key: string; label: string; min: number; max: number; step: number }
  | { type: "select"; key: string; label: string; options: string[] }
  | { type: "color"; key: string; label: string };

export interface StageControls {
  slice: StageSlice;
  title: string;
  controls: ControlDef[];
}

const deg = (v: number): string => `${Math.round(v)}°`;
const pct = (v: number): string => `${Math.round(v)}%`;
const f2 = (v: number): string => v.toFixed(2);

/** One editor row per Stage, in Pipeline order; ranges from the spec's knobs. */
export const stageControls: StageControls[] = [
  {
    slice: "flowField",
    title: "1 Flow Field",
    controls: [
      { type: "select", key: "noise", label: "noise type", options: ["value", "perlin"] },
      { type: "range", key: "scale", label: "scale", min: 2, max: 5, step: 0.1 },
      { type: "range", key: "bend", label: "bend", min: 0.4, max: 2, step: 0.05 },
      { type: "range", key: "octaves", label: "octaves", min: 1, max: 4, step: 1 },
      { type: "range", key: "persistence", label: "persistence", min: 0.4, max: 0.9, step: 0.05 },
      { type: "range", key: "angleOffsetDeg", label: "angle offset", min: 0, max: 360, step: 5 },
    ],
  },
  {
    slice: "seedPoints",
    title: "2 Seed Points",
    controls: [{ type: "range", key: "count", label: "count", min: 50, max: 800, step: 10 }],
  },
  {
    slice: "pathTracing",
    title: "3 Path Tracing",
    controls: [
      { type: "range", key: "maxWidth", label: "max width @5K", min: 8, max: 20, step: 0.5 },
    ],
  },
  {
    slice: "mask",
    title: "4 Mask",
    controls: [
      { type: "select", key: "shape", label: "shape", options: ["oval", "circle"] },
      { type: "range", key: "size", label: "size", min: 0.2, max: 1.5, step: 0.05 },
      { type: "range", key: "aspect", label: "aspect", min: 0.5, max: 2, step: 0.05 },
      {
        type: "select",
        key: "falloff",
        label: "falloff",
        options: ["smoothstep", "linear", "gaussian"],
      },
      { type: "range", key: "softness", label: "softness", min: 0.05, max: 1, step: 0.05 },
      { type: "range", key: "endVariance", label: "end variance", min: 0, max: 1, step: 0.05 },
      { type: "range", key: "originCull", label: "origin cull", min: 0.5, max: 1, step: 0.01 },
    ],
  },
  {
    slice: "coloring",
    title: "5 Coloring",
    controls: [
      { type: "range", key: "hueBase", label: "hue base", min: 0, max: 360, step: 5 },
      { type: "range", key: "hueRange", label: "hue range", min: 10, max: 360, step: 10 },
      { type: "range", key: "mapScale", label: "map scale", min: 0.5, max: 6, step: 0.1 },
      { type: "range", key: "saturation", label: "saturation", min: 10, max: 100, step: 5 },
      { type: "range", key: "lightness", label: "lightness", min: 30, max: 80, step: 5 },
      { type: "range", key: "widthBoost", label: "width lightness", min: 0, max: 100, step: 5 },
      { type: "range", key: "turnBoost", label: "turn lightness", min: 0, max: 100, step: 5 },
      { type: "range", key: "turnSharpness", label: "turn sharpness", min: 1, max: 20, step: 1 },
    ],
  },
  {
    slice: "post",
    title: "6 Post FX",
    controls: [
      {
        type: "range",
        key: "bloomIntensity",
        label: "bloom intensity",
        min: 0,
        max: 1,
        step: 0.02,
      },
      { type: "range", key: "bloomRadius", label: "bloom radius", min: 2, max: 20, step: 1 },
      {
        type: "range",
        key: "bloomThreshold",
        label: "bloom threshold",
        min: 0,
        max: 1,
        step: 0.02,
      },
      {
        type: "range",
        key: "toneContrast",
        label: "tone contrast",
        min: 0.5,
        max: 2.5,
        step: 0.05,
      },
      { type: "range", key: "tonePivot", label: "tone pivot", min: 0.2, max: 0.8, step: 0.01 },
    ],
  },
  {
    slice: "dither",
    title: "7 Dither",
    controls: [
      {
        type: "select",
        key: "algorithm",
        label: "algorithm",
        options: ["none", "bayer", "blueNoise"],
      },
      { type: "range", key: "grid", label: "grid", min: 0.05, max: 1, step: 0.05 },
      { type: "range", key: "levels", label: "levels", min: 2, max: 16, step: 1 },
    ],
  },
  {
    slice: "background",
    title: "8 Background",
    controls: [
      { type: "range", key: "hue", label: "hue", min: 0, max: 360, step: 5 },
      { type: "range", key: "lightness", label: "lightness", min: 2, max: 20, step: 0.5 },
    ],
  },
];

export const controlBySlice = (slice: StageSlice): Record<string, unknown> =>
  stageControls.find((s) => s.slice === slice) as unknown as Record<string, unknown>;

/**
 * Sidebar hint about edit semantics. Only range sliders draft while dragging
 * and commit on release — selects and randomize apply immediately — so the
 * hint exists only for stages with sliders and scopes itself to them.
 */
export function panelHint(stage: StageControls): string | null {
  return stage.controls.some((c) => c.type === "range") ? "slider changes apply on release" : null;
}

export const formatValue = (control: ControlDef, v: number): string => {
  if (control.type !== "range") return String(v);
  if (control.key.endsWith("Deg")) return deg(v);
  if (control.key.endsWith("Sharpness")) return `×${Math.round(v)}`;
  if (control.key === "saturation" || control.key === "lightness" || control.key.endsWith("Boost"))
    return pct(v);
  return control.step < 1 ? f2(v) : String(Math.round(v));
};

function randRange(control: Extract<ControlDef, { type: "range" }>, rng: () => number): number {
  const steps = Math.round((rng() * (control.max - control.min)) / control.step);
  const decimals = Math.max(0, Math.ceil(-Math.log10(control.step)));
  const v = control.min + steps * control.step;
  return Number(Math.min(control.max, v).toFixed(decimals));
}

/**
 * Randomize one Stage's config knobs within their control ranges. Selects pick
 * a random option; color controls (and any keys without a control) stay put.
 */
export function randomizeSlice(
  _slice: StageSlice,
  current: Record<string, unknown>,
  rng: () => number = Math.random,
): Record<string, unknown> {
  const stage = stageControls.find((s) => s.slice === _slice);
  if (!stage) return current;
  const next = { ...current };
  for (const control of stage.controls) {
    if (control.type === "range") {
      next[control.key] = randRange(control, rng);
    } else if (control.type === "select") {
      next[control.key] = control.options[Math.floor(rng() * control.options.length)];
    }
  }
  return next;
}

export type { Config };
