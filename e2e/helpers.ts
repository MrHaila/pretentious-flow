import { gzipSync } from "node:zlib";
import type { Page } from "@playwright/test";

/** PNG IHDR dims: width at offset 16, height at 20 (big-endian). */
export function pngDims(buf: Buffer): { width: number; height: number } {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** The bitmaprenderer preview has no readable 2d context — probe via a 2D copy. */
export function painted(page: Page): Promise<boolean> {
  return page.locator("[data-testid=preview]").evaluate((canvas: HTMLCanvasElement) => {
    const probe = document.createElement("canvas");
    probe.width = canvas.width;
    probe.height = canvas.height;
    const ctx = probe.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(canvas, 0, 0);
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
    return data.some((v) => v !== 0);
  });
}

/** Craft a `?c=` payload exactly like the browser codec: gzip → base64url. */
export function payloadFor(config: unknown): string {
  return gzipSync(Buffer.from(JSON.stringify(config)))
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
