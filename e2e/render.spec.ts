// Perf gate (render-perf tickets 05/10) — asserts the shipped app, headed
// Chrome only. Budgets (locked in ticket 05):
//   1. freeze floor:   max inter-input gap ≤ 80 ms during a 30 ms-cadence drag
//   2. draft latency:  input → draft frame ≤ 50 ms p95
//   3. commit→preview: full 2560×1440 frame ≤ 100 ms after release
//   4. export:         5K PNG ≤ 1 s click → download
//   5. run-once:       zero rAF callbacks and no GPU submits 2 s after settle
//   6. audit:          no requestAnimationFrame anywhere in src/
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const DRAFT_WIDTH = 512;
const FULL_WIDTH = 2560;
const INPUT_CADENCE_MS = 30;

interface PfEvent {
  kind: "request" | "frame";
  version: number;
  at: number;
  dims: { width: number; height: number };
  stale: boolean;
}

/** The debug bridge main.ts installs. */
interface PfWindow {
  __pf: {
    renderEvents: () => PfEvent[];
    stats: () => Promise<{ submits: number }>;
  };
  __inputs: { at: number }[];
  __rafCount: number;
}

declare global {
  interface Window extends Partial<PfWindow> {}
}

const events = (page: Page): Promise<PfEvent[]> =>
  page.evaluate(() => (window as PfWindow).__pf.renderEvents());

const settledFrames = (page: Page, width: number, from: number): Promise<number> =>
  page.evaluate(
    ([w, fromMs]) =>
      (window as PfWindow).__pf
        .renderEvents()
        .filter((e) => e.kind === "frame" && !e.stale && e.dims.width === w && e.at >= fromMs)
        .length,
    [width, from] as [number, number],
  );

/** Install the page-side instrumentation: input log + rAF counter. */
async function instrument(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __inputs: unknown[]; __rafCount: number };
    w.__inputs = [];
    w.__rafCount = 0;
    document.addEventListener(
      "input",
      (e) => w.__inputs.push({ at: performance.now(), ts: e.timeStamp }),
      { capture: true },
    );
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      w.__rafCount++;
      return orig(cb);
    };
  });
}

async function openViewer(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("snapshot-card").first().click();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  // first full frame landed before we start measuring
  await expect
    .poll(() => settledFrames(page, FULL_WIDTH, 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
}

async function openViewerEditor(page: Page): Promise<void> {
  await openViewer(page);
  await page.getByTestId("editor-toggle").click();
  await expect(page.getByTestId("editor")).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await instrument(page);
});

test("freeze floor + draft latency + commit→full preview during a scripted drag", async ({
  page,
}) => {
  await openViewerEditor(page);
  await page.evaluate(() => (window as PfWindow).__inputs.splice(0));

  const slider = page.locator("#post-bloomIntensity");
  await expect(slider).toBeVisible();
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;

  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height / 2);
  await page.mouse.down();
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(box.x + box.width * (0.15 + (0.7 * i) / steps), box.y + box.height / 2);
    await page.waitForTimeout(INPUT_CADENCE_MS);
  }
  const releasedAt = await page.evaluate(() => performance.now());
  await page.mouse.up();

  // 3. commit → full preview
  await expect
    .poll(() => settledFrames(page, FULL_WIDTH, releasedAt), { timeout: 5_000 })
    .toBeGreaterThan(0);
  const evs = await events(page);
  const full = evs.find(
    (e) => e.kind === "frame" && !e.stale && e.dims.width === FULL_WIDTH && e.at >= releasedAt,
  );
  const commitMs = full ? full.at - releasedAt : Infinity;

  const inputs = await page.evaluate(() => (window as PfWindow).__inputs.slice());
  const gaps = inputs.slice(1).map((inp, i) => inp.at - inputs[i].at);
  const maxGap = Math.max(...gaps);

  // 2. draft latency: each input → next non-stale draft (512-wide) frame
  const draftFrames = evs.filter(
    (e) => e.kind === "frame" && !e.stale && e.dims.width === DRAFT_WIDTH,
  );
  const latencies = inputs.map((inp) => {
    const f = draftFrames.find((e) => e.at >= inp.at);
    return f ? f.at - inp.at : Infinity;
  });
  latencies.sort((a, b) => a - b);
  const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))];

  expect(maxGap, `max inter-input gap over ${inputs.length} inputs`).toBeLessThanOrEqual(80);
  expect(p95, "draft latency p95").toBeLessThanOrEqual(50);
  expect(commitMs, "commit → full preview").toBeLessThanOrEqual(100);
});

test("5K export completes within 1s", async ({ page }) => {
  await openViewer(page);
  await page.getByTestId("export").click();
  await expect(page.getByTestId("export-popover")).toBeVisible();
  const t0 = await page.evaluate(() => performance.now());
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    page.getByTestId("export-png").click(),
  ]);
  const t1 = await page.evaluate(() => performance.now());
  expect(t1 - t0, "click → download").toBeLessThanOrEqual(1_000);
  const buf = readFileSync((await download.path())!);
  expect(buf.readUInt32BE(16)).toBe(5120);
  expect(buf.readUInt32BE(20)).toBe(2880);
});

test("run-once: no rAF and no GPU work after render settles", async ({ page }) => {
  await openViewerEditor(page);
  // reroll to force one more full render, then let everything settle
  await page.getByTestId("editor-close").click();
  await page.getByTestId("reroll-color").click();
  await expect
    .poll(async () => (await events(page)).filter((e) => e.kind === "frame").length, {
      timeout: 30_000,
    })
    .toBeGreaterThan(2);
  await page.waitForTimeout(500); // settle
  const read = () =>
    page.evaluate(async () => {
      const w = window as PfWindow;
      return {
        submits: await w.__pf.stats().then((s) => s.submits),
        raf: w.__rafCount,
      };
    });
  const before = await read();
  await page.waitForTimeout(2_000);
  const after = await read();
  expect(after.submits).toBe(before.submits);
  expect(after.raf).toBe(before.raf);
});

test("audit: no requestAnimationFrame in the production render path", () => {
  const offenders: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (
        /\.(ts|vue)$/.test(entry) &&
        readFileSync(full, "utf8").includes("requestAnimationFrame")
      )
        offenders.push(full);
    }
  };
  walk("src");
  expect(offenders, `rAF found in: ${offenders.join(", ")}`).toEqual([]);
});
