import { describe, expect, it } from "vitest";
import { anchoredPan, clampPan, paneToField, panLimit, viewport } from "./viewport";

/** Pane stub: 800×450 CSS px at (0,0). */
const pane = (): HTMLElement =>
  ({
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 800, height: 450 }),
  }) as unknown as HTMLElement;

describe("paneToField", () => {
  it("maps pane corners and center to field [0,1]² at fit zoom", () => {
    viewport.zoom = 1;
    viewport.panX = 0;
    viewport.panY = 0;
    expect(paneToField(0, 0, pane())).toEqual({ x: 0, y: 0 });
    expect(paneToField(400, 225, pane())).toEqual({ x: 0.5, y: 0.5 });
    expect(paneToField(800, 450, pane())).toEqual({ x: 1, y: 1 });
  });

  it("zoom enlarges the canvas around the pane center", () => {
    viewport.zoom = 2;
    viewport.panX = 0;
    viewport.panY = 0;
    // canvas is twice the pane: pane center still maps to field center…
    expect(paneToField(400, 225, pane())).toEqual({ x: 0.5, y: 0.5 });
    // …and the pane's top-left corner sits a quarter into the field
    expect(paneToField(0, 0, pane())).toEqual({ x: 0.25, y: 0.25 });
  });

  it("pan shifts the mapping (positive pan moves the canvas left)", () => {
    viewport.zoom = 2;
    viewport.panX = 0.25;
    viewport.panY = -0.25;
    // canvas center sits at pane (0, 450): field center maps there
    expect(paneToField(0, 450, pane())).toEqual({ x: 0.5, y: 0.5 });
  });

  it("is the inverse of the canvas CSS placement", () => {
    viewport.zoom = 3;
    viewport.panX = 0.2;
    viewport.panY = -0.1;
    const rect = { width: 800, height: 450 };
    const w = rect.width * viewport.zoom;
    const h = rect.height * viewport.zoom;
    // canvas left edge in pane coords, per the StagePane transform
    const left = rect.width / 2 - w / 2 - viewport.panX * w;
    const top = rect.height / 2 - h / 2 - viewport.panY * h;
    for (const [px, py, u, v] of [
      [left, top, 0, 0],
      [left + w, top + h, 1, 1],
      [left + 0.3 * w, top + 0.7 * h, 0.3, 0.7],
    ] as const) {
      const p = paneToField(px, py, pane());
      expect(p.x).toBeCloseTo(u, 10);
      expect(p.y).toBeCloseTo(v, 10);
    }
  });
});

describe("panLimit", () => {
  it("is 0 when zoomed to fit (canvas never larger than pane)", () => {
    expect(panLimit(1)).toBe(0);
    expect(panLimit(0.5)).toBe(0);
  });

  it("grows toward 0.5 as zoom increases", () => {
    expect(panLimit(2)).toBeCloseTo(0.25, 10);
    expect(panLimit(4)).toBeCloseTo(0.375, 10);
    expect(panLimit(1e6)).toBeCloseTo(0.5, 3);
  });
});

describe("clampPan", () => {
  it("clamps pan into the reachable window", () => {
    const v = { zoom: 2, panX: 5, panY: -5, paneWidth: 1 };
    clampPan(v);
    expect(v.panX).toBeCloseTo(0.25, 10);
    expect(v.panY).toBeCloseTo(-0.25, 10);
  });

  it("forces pan to 0 at fit zoom", () => {
    const v = { zoom: 1, panX: 0.3, panY: -0.1, paneWidth: 1 };
    clampPan(v);
    expect(v.panX).toBe(0);
    expect(v.panY).toBe(0);
  });
});

describe("anchoredPan", () => {
  it("keeps the image point under the cursor fixed when zooming", () => {
    // pane normalized to width 1; canvas left = (1-z)/2 - pan*z
    const imgXAt = (pan: number, z: number, c: number): number => (c - ((1 - z) / 2 - pan * z)) / z;
    const zoom = 1;
    const pan = 0;
    const cursor = 0.25;
    const nextZoom = 4;
    const next = anchoredPan(pan, zoom, nextZoom, cursor);
    // the point that was under the cursor before…
    const imgX = imgXAt(pan, zoom, cursor);
    // …is still under the cursor after (canvas left derived from next pan)
    const leftAfter = (1 - nextZoom) / 2 - next * nextZoom;
    expect(leftAfter + imgX * nextZoom).toBeCloseTo(cursor, 10);
  });

  it("is a pure function of its inputs", () => {
    expect(anchoredPan(0.1, 2, 3, 0.4)).toBe(anchoredPan(0.1, 2, 3, 0.4));
  });
});
