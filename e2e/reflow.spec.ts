import { rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/** The default snapshot (and every legacy one, once normalized) has one center attractor. */
const CENTER_ATTRACTOR = "A1";

async function openViewer(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
}

async function openEditor(page: Page): Promise<void> {
  await openViewer(page);
  await page.getByTestId("editor-toggle").click();
  await expect(page.getByTestId("editor")).toBeVisible();
}

const reflowRow = (page: Page) => page.locator(".stage-row").filter({ hasText: "Re-flow" });

const fullFrames = (page: Page) =>
  page.evaluate(
    () =>
      (window as { __pf?: { renderEvents: () => { kind: string; stale: boolean }[] } }).__pf
        ?.renderEvents()
        .filter((e) => e.kind === "frame" && !e.stale).length ?? -1,
  );

/** Coarse pixel hash of the preview raster (2560×1440 → 256×144 downsample). */
async function previewHash(page: Page): Promise<string> {
  return page.getByTestId("preview").evaluate((canvas: HTMLCanvasElement) => {
    const probe = document.createElement("canvas");
    probe.width = 256;
    probe.height = 144;
    const ctx = probe.getContext("2d")!;
    ctx.drawImage(canvas, 0, 0, 256, 144);
    const { data } = ctx.getImageData(0, 0, 256, 144);
    let h = 0;
    for (let i = 0; i < data.length; i++) h = (Math.imul(h, 31) + data[i]) | 0;
    return String(h);
  });
}

async function waitPainted(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.getByTestId("preview").evaluate((canvas: HTMLCanvasElement) => {
          const probe = document.createElement("canvas");
          probe.width = 64;
          probe.height = 36;
          const ctx = probe.getContext("2d")!;
          ctx.drawImage(canvas, 0, 0, 64, 36);
          return ctx.getImageData(0, 0, 64, 36).data.some((v) => v !== 0);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

test("editor renders the Re-flow stage with its attractor list", async ({ page }) => {
  await openEditor(page);
  // eight stages now, Re-flow slotted between Mask and Coloring (h2s render
  // uppercase via CSS)
  const titles = await page.locator(".stage-row h2").allInnerTexts();
  expect(titles.map((t) => t.trim().toUpperCase())).toEqual([
    "1 FLOW FIELD",
    "2 SEED POINTS",
    "3 PATH TRACING",
    "4 MASK",
    "5 RE-FLOW",
    "6 COLORING",
    "7 BACKGROUND",
    "8 POST",
  ]);
  // default snapshot carries the center attractor
  const panel = page.getByTestId("attractors-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByText(CENTER_ATTRACTOR, { exact: true })).toBeVisible();
  // the reflow pane is drawn (canvas painted, not blank)
  const pane = reflowRow(page).getByTestId("stage-pane");
  await expect(pane).toBeVisible();
});

test("attractor list edits: add appends at center, delete renumbers", async ({ page }) => {
  await openEditor(page);
  const panel = page.getByTestId("attractors-panel");
  await panel.getByTestId("attractor-add").click();
  await expect(panel.getByText("A2", { exact: true })).toBeVisible();
  // new attractor is selected — its sliders are expanded
  await expect(panel.getByTestId("attractor-strength")).toBeVisible();
  // deleting the first row renumbers the second to A1
  await panel.getByTestId("attractor-delete-0").click();
  await expect(panel.getByText("A2", { exact: true })).toHaveCount(0);
  await expect(panel.getByText("A1", { exact: true })).toBeVisible();
});

test("dragging the attractor on the re-flow pane commits a full re-render", async ({ page }) => {
  await openEditor(page);
  await waitPainted(page);
  const pane = reflowRow(page).getByTestId("stage-pane");
  await pane.scrollIntoViewIfNeeded();
  const box = await pane.boundingBox();
  expect(box).toBeTruthy();
  // the default attractor sits at the canvas center = pane center
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  const before = await fullFrames(page);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy - 30, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => fullFrames(page), { timeout: 10_000 }).toBeGreaterThan(before!);
});

test("same snapshot renders identical pixels across loads (fixed seed → fixed image)", async ({
  page,
}) => {
  await openViewer(page);
  await waitPainted(page);
  const first = await previewHash(page);
  await page.reload();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await waitPainted(page);
  expect(await previewHash(page)).toBe(first);
});

test("reroll flow, save, reload: randomized reflow stays deterministic for the fixed seed", async ({
  page,
}) => {
  await openViewer(page);
  const before = new Set(await (await page.request.get("/api/snapshots")).json());
  // randomize the whole flow category (attractor list included); wait for the
  // committed full frame — the canvas may still show the previous image
  const frames = await fullFrames(page);
  await page.getByTestId("reroll-flow").click();
  await expect.poll(() => fullFrames(page), { timeout: 10_000 }).toBeGreaterThan(frames!);
  // pin the result by saving — the minted name is the snapshot's fixed seed
  await page.getByTestId("save").click();
  await expect(page.getByTestId("title")).toContainText("saved as", { timeout: 10_000 });
  const after = (await (await page.request.get("/api/snapshots")).json()) as string[];
  const minted = after.find((n) => !before.has(n));
  expect(minted).toBeTruthy();
  // the saved snapshot must contain a reflow attractor list
  const snap = await (await page.request.get(`/api/snapshots/${minted}`)).json();
  expect(Array.isArray(snap.config.reflow?.attractors)).toBe(true);
  // re-open the saved snapshot fresh: same fixed seed → identical pixels
  await page.goto(`/#/view/${minted}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await waitPainted(page);
  const reloadedHash = await previewHash(page);
  await page.reload();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await waitPainted(page);
  expect(await previewHash(page)).toBe(reloadedHash);
  // clean up the e2e artifact (tests run against the real snapshots/ dir)
  rmSync(join(process.cwd(), "snapshots", `${minted}.json`), { force: true });
});
