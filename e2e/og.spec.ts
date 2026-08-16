import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * `pnpm og [snapshot-name]` — renders a Snapshot through the existing
 * full-res export path, center-crops 5120×2880 → 1200×630 (40:21), and
 * writes the PNG into public/. Art only, no text overlay; deterministic
 * per snapshot. The spec's config reads OG_SNAPSHOT (set by scripts/og.mjs).
 */
const snapshotName = process.env.OG_SNAPSHOT || "auroral-impromptu"; // first curated default
const OUT_PATH = join(process.cwd(), "public", "og-image.png");

function pngDims(buf: Buffer): { width: number; height: number } {
  // PNG: 8-byte signature + IHDR chunk; width at offset 16, height at 20 (big-endian)
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** In-page: full-res PNG → center-crop → stepped-downscale → 1200×630 PNG base64. */
async function ogImageBase64(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const png = (window as { __pf?: { exportPng(): Promise<Blob> } }).__pf!;
    const blob = await png.exportPng();
    const full = await createImageBitmap(blob);
    // 1200×630 is 40:21 — wider than 16:9, so crop full width, centered vertically
    const cropH = Math.round((full.width * 21) / 40);
    const cropY = (full.height - cropH) / 2;
    let w = full.width;
    let h = cropH;
    let src = new OffscreenCanvas(w, h);
    src.getContext("2d")!.drawImage(full, 0, cropY, w, h, 0, 0, w, h);
    full.close();
    // stepped halving keeps downsample quality deterministic and clean
    while (w / 2 >= 1200) {
      const next = new OffscreenCanvas(w / 2, h / 2);
      const ctx = next.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, w, h, 0, 0, w / 2, h / 2);
      src = next;
      w /= 2;
      h /= 2;
    }
    const out = new OffscreenCanvas(1200, 630);
    const octx = out.getContext("2d")!;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(src, 0, 0, w, h, 0, 0, 1200, 630);
    const finalBlob = await out.convertToBlob({ type: "image/png" });
    const bytes = new Uint8Array(await finalBlob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  });
}

test(`og image for "${snapshotName}"`, async ({ page }) => {
  await page.goto(`/#/view/${snapshotName}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  // wait until the preview raster is painted before exporting full-res
  await expect
    .poll(
      () =>
        page.locator("[data-testid=preview]").evaluate((canvas: HTMLCanvasElement) => {
          const probe = document.createElement("canvas");
          probe.width = canvas.width;
          probe.height = canvas.height;
          const ctx = probe.getContext("2d");
          if (!ctx) return false;
          ctx.drawImage(canvas, 0, 0);
          const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
          return data.some((v) => v !== 0);
        }),
      { timeout: 30_000 },
    )
    .toBe(true);

  const base64 = await ogImageBase64(page);
  const buf = Buffer.from(base64, "base64");
  expect(pngDims(buf)).toEqual({ width: 1200, height: 630 });
  expect(buf.length).toBeGreaterThan(10_000); // real art, not a blank card
  writeFileSync(OUT_PATH, buf);
});
