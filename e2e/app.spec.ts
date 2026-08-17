import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { painted, payloadFor, pngDims } from "./helpers";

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

test("header reroll buttons each trigger a fresh full render", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  const fullFrames = () =>
    page.evaluate(
      () =>
        (window as { __pf?: { renderEvents: () => { kind: string; stale: boolean }[] } }).__pf
          ?.renderEvents()
          .filter((e) => e.kind === "frame" && !e.stale).length ?? -1,
    );
  for (const btn of ["reroll-flow", "reroll-lines", "reroll-color", "reroll-post"]) {
    const before = await fullFrames();
    await page.getByTestId(btn).click();
    await expect.poll(fullFrames, { timeout: 10_000 }).toBeGreaterThan(before!);
  }
});

test("export yields a 5120×2880 PNG download", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("export").click();
  await expect(page.getByTestId("export-popover")).toBeVisible();
  // the download filename carries the loaded Snapshot's name
  const name = ((await page.getByTestId("title").textContent()) ?? "").trim();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("export-png").click(),
  ]);
  const path = await download.path();
  expect(path).toBeTruthy();
  expect(pngDims(readFileSync(path!))).toEqual({ width: 5120, height: 2880 });
  expect(download.suggestedFilename()).toBe(`pretentious-flow-${name}-5120x2880.png`);
});

test.describe("export popover", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("copy link confirms, dismisses cleanly, link renders", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("snapshot-card").first().click();
    await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("export").click();
    await expect(page.getByTestId("export-popover")).toBeVisible();
    await page.getByTestId("copy-link").click();
    await expect(page.getByTestId("copy-link")).toContainText("link copied", { timeout: 5_000 });
    const url = (await page.evaluate(() => navigator.clipboard.readText())).trim();
    expect(url).toMatch(/^https?:\/\/.+\/#\/view\/[a-z-]+\?c=[A-Za-z0-9_-]+$/);
    // outside click dismisses the popover without side effects
    await page.mouse.click(640, 500);
    await expect(page.getByTestId("export-popover")).toHaveCount(0);
    // the copied deep link renders the same artwork as an unsaved import
    // (reload: a hash-only goto on the live page never remounts the viewer)
    await page.goto(url);
    await page.reload();
    await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("imported-hint")).toBeVisible();
  });
});

test("a ?c= deep link renders the shared config with an imported hint", async ({ page }) => {
  const config = JSON.parse(readFileSync("src/config/default-snapshot.json", "utf8"));
  await page.goto(`/#/view/shared-art?c=${payloadFor(config)}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => painted(page), { timeout: 20_000 }).toBe(true);
  // unsaved import: subtle hint, payload's seed drives the title
  await expect(page.getByTestId("imported-hint")).toBeVisible();
  await expect(page.getByTestId("title")).toContainText(config.seed);
});

test("a malformed ?c= payload falls back to the name lookup", async ({ page }) => {
  await page.goto("/#/view/auroral-impromptu?c=truncated-garbage!!");
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => painted(page), { timeout: 20_000 }).toBe(true);
  await expect(page.getByTestId("title")).toContainText("auroral-impromptu");
  await expect(page.getByTestId("imported-hint")).toHaveCount(0);
});

test("an unresolvable name shows a friendly not-found state", async ({ page }) => {
  await page.goto("/#/view/never-saved-anywhere");
  await expect(page.locator(".error")).toContainText("No snapshot named");
});

test("save as new mints a fresh two-word name and the name is the seed", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  const before = new Set(await (await page.request.get("/api/snapshots")).json());
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save-popover")).toBeVisible();
  await page.getByTestId("save-new").click();
  await expect(page.getByTestId("title")).toContainText("saved as", { timeout: 10_000 });
  const after = (await (await page.request.get("/api/snapshots")).json()) as string[];
  const [minted] = after.filter((n) => !before.has(n));
  // dictionary name: one adjective, one noun, hyphen-joined
  expect(minted).toMatch(/^[a-z]+-[a-z]+$/);
  // name == seed, stored in the snapshot JSON
  const snap = await (await page.request.get(`/api/snapshots/${minted}`)).json();
  expect(snap.config.seed).toBe(minted);
  // clean up the e2e artifact (tests run against the real snapshots/ dir)
  rmSync(join(process.cwd(), "snapshots", `${minted}.json`), { force: true });
});

test("save overwrites the current snapshot in place without minting", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  // mint a sacrificial snapshot, then overwrite it — curated files untouched
  await page.getByTestId("save").click();
  await page.getByTestId("save-new").click();
  await expect(page.getByTestId("title")).toContainText("saved as", { timeout: 10_000 });
  const minted = (page.url().split("/").pop() ?? "").toLowerCase();
  expect(minted).toMatch(/^[a-z]+(-[a-z]+)+$/);
  const before = new Set(await (await page.request.get("/api/snapshots")).json());
  await page.getByTestId("save").click();
  await page.getByTestId("save-overwrite").click();
  await expect(page.getByTestId("save-popover")).toHaveCount(0);
  await expect(page.getByTestId("title")).toContainText("saved as", { timeout: 10_000 });
  // same name, no mint: the overwrite menu item hinted it
  expect((page.url().split("/").pop() ?? "").toLowerCase()).toBe(minted);
  const after = await (await page.request.get("/api/snapshots")).json();
  expect(new Set(after)).toEqual(before);
  const snap = await (await page.request.get(`/api/snapshots/${minted}`)).json();
  expect(snap.config.seed).toBe(minted);
  // clean up the e2e artifact (tests run against the real snapshots/ dir)
  rmSync(join(process.cwd(), "snapshots", `${minted}.json`), { force: true });
});
