import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

function pngDims(file: string): { width: number; height: number } {
  const buf = readFileSync(file);
  // PNG: 8-byte signature + IHDR chunk; width at offset 16, height at 20 (big-endian)
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("gallery loads with at least one snapshot", async ({ page }) => {
  await page.goto("/");
  const cards = page.getByTestId("snapshot-card");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  expect(await cards.count()).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId("thumbnail").first()).toBeVisible();
});

test("clicking a snapshot opens the fullscreen viewer", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  const preview = page.getByTestId("preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  // the preview raster is painted, not left blank (bitmaprenderer canvas —
  // probe via a 2D copy since the canvas itself has no readable 2d context;
  // poll: the first frame lands asynchronously from the render worker)
  await expect
    .poll(
      () =>
        preview.evaluate((canvas: HTMLCanvasElement) => {
          const probe = document.createElement("canvas");
          probe.width = canvas.width;
          probe.height = canvas.height;
          const ctx = probe.getContext("2d");
          if (!ctx) return false;
          ctx.drawImage(canvas, 0, 0);
          const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
          return data.some((v) => v !== 0);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
});

test("create new starts an all-random unsaved snapshot in the viewer", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("create-card").click();
  const preview = page.getByTestId("preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  // the random image actually renders
  await expect
    .poll(
      () =>
        preview.evaluate((canvas: HTMLCanvasElement) => {
          const probe = document.createElement("canvas");
          probe.width = canvas.width;
          probe.height = canvas.height;
          const ctx = probe.getContext("2d");
          if (!ctx) return false;
          ctx.drawImage(canvas, 0, 0);
          const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
          return data.some((v) => v !== 0);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  // unsaved: title shows the minted display seed, no snapshot loaded
  const title = await page.locator(".title").innerText();
  expect(title).toMatch(/^[a-z]+-[a-z]+/);
});

test("export yields a 5120×2880 PNG download", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("export").click(),
  ]);
  const path = await download.path();
  expect(path).toBeTruthy();
  expect(pngDims(path!)).toEqual({ width: 5120, height: 2880 });
});

test("snapshot name is editable and the name is the seed", async ({ page }) => {
  await page.goto("/");
  const card = page.getByTestId("snapshot-card").filter({ hasText: "first-light" });
  await card.getByTestId("rename").click();
  // NB: once editing, the card's text is gone (name lives in the input value),
  // so locate the input globally rather than scoped to the card.
  const input = page.getByTestId("rename-input");
  await input.fill("renamed-from-e2e");
  await input.press("Enter");
  await expect(
    page.getByTestId("snapshot-card").filter({ hasText: "renamed-from-e2e" }),
  ).toBeVisible({ timeout: 15_000 });
  // name == seed, stored in the snapshot JSON
  const snap = await (await page.request.get("/api/snapshots/renamed-from-e2e")).json();
  expect(snap.config.seed).toBe("renamed-from-e2e");
  // restore the fixture
  await page.request.put("/api/snapshots/renamed-from-e2e", {
    data: { name: "first-light" },
  });
});
