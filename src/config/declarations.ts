// Slice declarations: every Stage slice's knob set declared exactly once —
// key, editor presentation (slider min/max/step), and generation semantics
// (the `random` range reroll draws from). The two range declarations are
// separate fields on purpose: tweaking a slider's bounds is a presentation
// choice and never changes what "random art" means. Defaults stay in the
// per-slice hot-reloadable modules; sliceDefaults gathers them so readers
// (normalize backfill, tests) share the one source.
import type { Config, StageSlice } from "../pipeline/schemas";
import { flowField } from "./flow-field";
import { seedPoints } from "./seed-points";
import { pathTracing } from "./path-tracing";
import { mask } from "./mask";
import { coloring } from "./coloring";
import { background } from "./background";
import { post } from "./post";

/** Generation semantics of one randomizable range: where reroll draws. */
export interface RandomRange {
  min: number;
  max: number;
  step: number;
}

/** One declared knob. Range knobs carry presentation bounds + a random range. */
export type SliceKnob =
  | {
      type: "range";
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      random: RandomRange;
    }
  | { type: "select"; key: string; label: string; options: string[] };

/** Knobs per Stage slice; the Record typing fails the build on a missing slice. */
export const knobsBySlice: Record<StageSlice, readonly SliceKnob[]> = {
  flowField: [
    { type: "select", key: "noise", label: "noise type", options: ["value", "perlin"] },
    {
      type: "range",
      key: "scale",
      label: "scale",
      min: 2,
      max: 5,
      step: 0.1,
      random: { min: 2, max: 5, step: 0.1 },
    },
    {
      type: "range",
      key: "bend",
      label: "bend",
      min: 0.4,
      max: 2,
      step: 0.05,
      random: { min: 0.4, max: 2, step: 0.05 },
    },
    {
      type: "range",
      key: "octaves",
      label: "octaves",
      min: 1,
      max: 4,
      step: 1,
      random: { min: 1, max: 4, step: 1 },
    },
    {
      type: "range",
      key: "persistence",
      label: "persistence",
      min: 0.4,
      max: 0.9,
      step: 0.05,
      random: { min: 0.4, max: 0.9, step: 0.05 },
    },
    {
      type: "range",
      key: "angleOffsetDeg",
      label: "angle offset",
      min: 0,
      max: 360,
      step: 5,
      random: { min: 0, max: 360, step: 5 },
    },
  ],
  seedPoints: [
    {
      type: "range",
      key: "count",
      label: "count",
      min: 50,
      max: 800,
      step: 10,
      random: { min: 50, max: 800, step: 10 },
    },
  ],
  pathTracing: [
    {
      type: "range",
      key: "maxWidth",
      label: "max width @5K",
      min: 8,
      max: 20,
      step: 0.5,
      random: { min: 8, max: 20, step: 0.5 },
    },
  ],
  mask: [
    { type: "select", key: "shape", label: "shape", options: ["oval", "circle"] },
    {
      type: "range",
      key: "size",
      label: "size",
      min: 0.2,
      max: 1.5,
      step: 0.05,
      random: { min: 0.2, max: 1.5, step: 0.05 },
    },
    {
      type: "range",
      key: "aspect",
      label: "aspect",
      min: 0.5,
      max: 2,
      step: 0.05,
      random: { min: 0.5, max: 2, step: 0.05 },
    },
    {
      type: "select",
      key: "falloff",
      label: "falloff",
      options: ["smoothstep", "linear", "gaussian"],
    },
    {
      type: "range",
      key: "softness",
      label: "softness",
      min: 0.05,
      max: 1,
      step: 0.05,
      random: { min: 0.05, max: 1, step: 0.05 },
    },
    {
      type: "range",
      key: "endVariance",
      label: "end variance",
      min: 0,
      max: 1,
      step: 0.05,
      random: { min: 0, max: 1, step: 0.05 },
    },
    {
      type: "range",
      key: "originCull",
      label: "origin cull",
      min: 0.5,
      max: 1,
      step: 0.01,
      random: { min: 0.5, max: 1, step: 0.01 },
    },
  ],
  coloring: [
    {
      type: "range",
      key: "hueBase",
      label: "hue base",
      min: 0,
      max: 360,
      step: 5,
      random: { min: 0, max: 360, step: 5 },
    },
    {
      type: "range",
      key: "hueRange",
      label: "hue range",
      min: 10,
      max: 360,
      step: 10,
      random: { min: 10, max: 360, step: 10 },
    },
    {
      type: "range",
      key: "mapScale",
      label: "map scale",
      min: 0.5,
      max: 6,
      step: 0.1,
      random: { min: 0.5, max: 6, step: 0.1 },
    },
    {
      type: "range",
      key: "saturation",
      label: "saturation",
      min: 10,
      max: 100,
      step: 5,
      random: { min: 10, max: 100, step: 5 },
    },
    {
      type: "range",
      key: "lightness",
      label: "lightness",
      min: 30,
      max: 80,
      step: 5,
      random: { min: 30, max: 80, step: 5 },
    },
    {
      type: "range",
      key: "widthBoost",
      label: "width lightness",
      min: 0,
      max: 100,
      step: 5,
      random: { min: 0, max: 100, step: 5 },
    },
    {
      type: "range",
      key: "turnBoost",
      label: "turn lightness",
      min: 0,
      max: 100,
      step: 5,
      random: { min: 0, max: 100, step: 5 },
    },
    {
      type: "range",
      key: "turnSharpness",
      label: "turn sharpness",
      min: 1,
      max: 20,
      step: 1,
      random: { min: 1, max: 20, step: 1 },
    },
  ],
  post: [
    {
      type: "range",
      key: "bloomIntensity",
      label: "bloom intensity",
      min: 0,
      max: 1,
      step: 0.02,
      random: { min: 0, max: 1, step: 0.02 },
    },
    {
      type: "range",
      key: "bloomRadius",
      label: "bloom radius",
      min: 2,
      max: 20,
      step: 1,
      random: { min: 2, max: 20, step: 1 },
    },
    {
      type: "range",
      key: "bloomThreshold",
      label: "bloom threshold",
      min: 0,
      max: 1,
      step: 0.02,
      random: { min: 0, max: 1, step: 0.02 },
    },
    {
      type: "range",
      key: "toneContrast",
      label: "tone contrast",
      min: 0.5,
      max: 2.5,
      step: 0.05,
      random: { min: 0.5, max: 2.5, step: 0.05 },
    },
    {
      type: "range",
      key: "tonePivot",
      label: "tone pivot",
      min: 0.2,
      max: 0.8,
      step: 0.01,
      random: { min: 0.2, max: 0.8, step: 0.01 },
    },
  ],
  background: [
    {
      type: "range",
      key: "hue",
      label: "hue",
      min: 0,
      max: 360,
      step: 5,
      random: { min: 0, max: 360, step: 5 },
    },
    {
      type: "range",
      key: "lightness",
      label: "lightness",
      min: 2,
      max: 20,
      step: 0.5,
      random: { min: 2, max: 20, step: 0.5 },
    },
  ],
};

/** Every slice's defaults, gathered from the hot-reloadable config modules. */
export const sliceDefaults: { [S in StageSlice]: Config[S] } = {
  flowField: flowField,
  seedPoints: seedPoints,
  pathTracing: pathTracing,
  mask: mask,
  coloring: coloring,
  post: post,
  background: background,
};

function randRange(range: RandomRange, rng: () => number): number {
  const steps = Math.round((rng() * (range.max - range.min)) / range.step);
  const decimals = Math.max(0, Math.ceil(-Math.log10(range.step)));
  const v = range.min + steps * range.step;
  return Number(Math.min(range.max, v).toFixed(decimals));
}

/**
 * Randomize config knobs from a declared knob list, drawing from each range
 * knob's `random` range — the generation semantics, blind to the editor's
 * slider bounds. Selects pick a random option; every other key stays put.
 */
export function randomizeKnobs(
  knobs: readonly SliceKnob[],
  current: Record<string, unknown>,
  rng: () => number = Math.random,
): Record<string, unknown> {
  const next = { ...current };
  for (const knob of knobs) {
    if (knob.type === "range") {
      next[knob.key] = randRange(knob.random, rng);
    } else if (knob.type === "select") {
      next[knob.key] = knob.options[Math.floor(rng() * knob.options.length)];
    }
  }
  return next;
}

/** Randomize one Stage's config knobs within its declared random ranges. */
export function randomizeSlice(
  slice: StageSlice,
  current: Record<string, unknown>,
  rng: () => number = Math.random,
): Record<string, unknown> {
  return randomizeKnobs(knobsBySlice[slice], current, rng);
}
