import { reactive } from "vue";
import type { Pt } from "../../lib/types";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;

export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
  /** CSS width of a stage pane in px (all panes share width; kept for 100% zoom). */
  paneWidth: number;
}

/**
 * Shared editor viewport: all stage panes render the same normalized picture,
 * so one zoom/pan state keeps them in sync. zoom 1 = fit pane width; pan 0,0 =
 * centered; pan is a fraction of image size.
 */
export const viewport = reactive<Viewport>({ zoom: 1, panX: 0, panY: 0, paneWidth: 1 });

/** Max |pan| at a zoom: (1 − 1/z)/2 of image size, 0 when the canvas fits. */
export function panLimit(zoom: number): number {
  return Math.max(0, (1 - 1 / zoom) / 2);
}

export function clampPan(v: Viewport): void {
  const limit = panLimit(v.zoom);
  if (limit === 0) {
    v.panX = 0;
    v.panY = 0;
    return;
  }
  v.panX = Math.min(limit, Math.max(-limit, v.panX));
  v.panY = Math.min(limit, Math.max(-limit, v.panY));
}

/**
 * Pan (fraction of image) that keeps the image point under the cursor fixed
 * when zoom changes from `zoom` to `nextZoom`. `cursor` is the pointer position
 * as a fraction of pane width/height; all math in normalized pane units.
 */
export function anchoredPan(pan: number, zoom: number, nextZoom: number, cursor: number): number {
  const left = (1 - zoom) / 2 - pan * zoom;
  const img = (cursor - left) / zoom;
  const leftAfter = cursor - img * nextZoom;
  return ((1 - nextZoom) / 2 - leftAfter) / nextZoom;
}

export function setZoom(zoom: number): void {
  viewport.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  clampPan(viewport);
}

export function zoomBy(factor: number): void {
  setZoom(viewport.zoom * factor);
}

/** Drag the picture by (dxPx, dyPx) screen px inside a pane of `paneWidth` px. */
export function panBy(dxPx: number, dyPx: number, paneWidth: number): void {
  viewport.panX -= dxPx / (paneWidth * viewport.zoom);
  viewport.panY -= dyPx / (paneWidth * viewport.zoom);
  clampPan(viewport);
}

export function fit(): void {
  viewport.zoom = 1;
  viewport.panX = 0;
  viewport.panY = 0;
}

/** 100% render: one native preview pixel per CSS pixel. */
export function zoom100(nativeWidth: number): void {
  setZoom(nativeWidth / viewport.paneWidth);
}

/**
 * Field coords [0,1]² of a pointer position over a stage pane — the inverse
 * of the panes' shared canvas placement (width = zoom·pane, centered, panned).
 */
export function paneToField(clientX: number, clientY: number, pane: HTMLElement): Pt {
  const rect = pane.getBoundingClientRect();
  const w = rect.width * viewport.zoom;
  const h = rect.height * viewport.zoom;
  return {
    x: (clientX - rect.x - rect.width / 2) / w + 0.5 + viewport.panX,
    y: (clientY - rect.y - rect.height / 2) / h + 0.5 + viewport.panY,
  };
}
