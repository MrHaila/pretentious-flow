import { knobsBySlice, type SliceKnob } from "../../config/declarations";
import { stageRegistry } from "../../pipeline/registry";
import type { StageSlice } from "../../pipeline/schemas";

export type ControlDef =
  | { type: "range"; key: string; label: string; min: number; max: number; step: number }
  | { type: "select"; key: string; label: string; options: string[] }
  | { type: "color"; key: string; label: string };

export interface StageControls {
  slice: StageSlice;
  title: string;
  controls: ControlDef[];
}

/** Editor presentation of a declared knob: slider bounds are display choices,
 * the knob's `random` range (generation semantics) stays behind the seam. */
function toControl(knob: SliceKnob): ControlDef {
  if (knob.type === "range") {
    return {
      type: "range",
      key: knob.key,
      label: knob.label,
      min: knob.min,
      max: knob.max,
      step: knob.step,
    };
  }
  return { type: "select", key: knob.key, label: knob.label, options: knob.options };
}

/**
 * One editor row per Stage, generated from the registry: Pipeline order,
 * title numbered by position — inserting a Stage renumbers the rows.
 */
export const stageControls: StageControls[] = stageRegistry.map((stage, order) => ({
  slice: stage.slice,
  title: `${order + 1} ${stage.title}`,
  controls: knobsBySlice[stage.slice].map(toControl),
}));

const deg = (v: number): string => `${Math.round(v)}°`;
const pct = (v: number): string => `${Math.round(v)}%`;
const f2 = (v: number): string => v.toFixed(2);

export const formatValue = (control: ControlDef, v: number): string => {
  if (control.type !== "range") return String(v);
  if (control.key.endsWith("Deg")) return deg(v);
  if (control.key.endsWith("Sharpness")) return `×${Math.round(v)}`;
  if (control.key === "saturation" || control.key === "lightness" || control.key.endsWith("Boost"))
    return pct(v);
  return control.step < 1 ? f2(v) : String(Math.round(v));
};
