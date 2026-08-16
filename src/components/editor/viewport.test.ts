import { describe, expect, it } from "vitest";
import { anchoredPan, clampPan, panLimit } from "./viewport";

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
