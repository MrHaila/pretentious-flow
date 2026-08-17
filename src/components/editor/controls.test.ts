import { describe, expect, it } from "vitest";
import { stageRegistry } from "../../pipeline/registry";
import { sliceDefaults } from "../../config/declarations";
import { stageControls } from "./controls";

describe("stageControls", () => {
  it("derives one row per registry Stage, in Pipeline order, numbered by position", () => {
    expect(stageControls).toHaveLength(stageRegistry.length);
    expect(stageControls.map((s) => s.slice)).toEqual(stageRegistry.map((s) => s.slice));
    for (let order = 0; order < stageRegistry.length; order++) {
      expect(stageControls[order].title).toBe(`${order + 1} ${stageRegistry[order].title}`);
    }
  });

  it("covers every registry slice exactly once", () => {
    const slices = stageControls.map((s) => s.slice);
    expect(new Set(slices).size).toBe(slices.length);
  });

  it("renders today's numbered titles — no user-visible change", () => {
    expect(stageControls.map((s) => s.title)).toEqual([
      "1 Flow Field",
      "2 Seed Points",
      "3 Path Tracing",
      "4 Mask",
      "5 Coloring",
      "6 FX",
      "7 Background",
    ]);
  });

  it("keeps each Stage's control keys, in order", () => {
    expect(
      Object.fromEntries(stageControls.map((s) => [s.slice, s.controls.map((c) => c.key)])),
    ).toEqual({
      flowField: ["noise", "scale", "bend", "octaves", "persistence", "angleOffsetDeg"],
      seedPoints: ["count"],
      pathTracing: ["maxWidth"],
      mask: ["shape", "size", "aspect", "falloff", "softness", "endVariance", "originCull"],
      coloring: [
        "hueBase",
        "hueRange",
        "mapScale",
        "saturation",
        "lightness",
        "widthBoost",
        "turnBoost",
        "turnSharpness",
      ],
      post: ["bloomIntensity", "bloomRadius", "bloomThreshold", "toneContrast", "tonePivot"],
      background: ["hue", "lightness"],
    });
  });

  it("every control key exists in its slice's declared defaults", () => {
    for (const stage of stageControls) {
      const defaults = sliceDefaults[stage.slice] as unknown as Record<string, unknown>;
      for (const control of stage.controls) {
        expect(defaults, `${stage.slice}.${control.key}`).toHaveProperty(control.key);
      }
    }
  });
});
