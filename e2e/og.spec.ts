import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { painted, pngDims } from "./helpers";

/**
 * `bun run og [snapshot-name]` — renders a Snapshot through the existing
 * full-res export path, center-crops 5120×2880 → 1200×630 (40:21), and
 * writes the PNG into public/. Art only, no text overlay; deterministic
 * per snapshot. The spec's config reads OG_SNAPSHOT (set by scripts/og.mjs).
 * Default is the app's canonical first Snapshot (the dev-server seed).
 */
const snapshotName = process.env.OG_SNAPSHOT || "mannerist-mist";
const OUT_PATH = join(process.cwd(), "public", "og-image.png");

/** In-page: full-res PNG → center-crop → stepped-downscale → 1200×630 data URL. */
async function ogImageBytes(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(async () => {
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
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(finalBlob);
    });
  });
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

test(`og image for "${snapshotName}"`, async ({ page }) => {
  await page.goto(`/#/view/${snapshotName}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  // wait until the preview raster is painted before exporting full-res
  await expect.poll(() => painted(page), { timeout: 30_000 }).toBe(true);

  const bytes = Buffer.from(await ogImageBytes(page));
  expect(pngDims(bytes)).toEqual({ width: 1200, height: 630 });
  expect(bytes.length).toBeGreaterThan(10_000); // real art, not a blank card
  writeFileSync(OUT_PATH, bytes);
});
