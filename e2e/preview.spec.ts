import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

/**
 * Preview-mode smoke: prod-only behavior (storage switch, bundled defaults,
 * deep links) asserted against the built bundle served by the preview server.
 */

const DEFAULT_COUNT = 7;

/** Craft a `?c=` payload exactly like the browser codec: gzip → base64url. */
function payloadFor(config: unknown): string {
  return gzipSync(Buffer.from(JSON.stringify(config)))
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function painted(page: Page): Promise<boolean> {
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

const sharedConfig = JSON.parse(readFileSync("src/config/default-snapshot.json", "utf8"));

test("bundled defaults fill the gallery on empty storage, with zero server calls", async ({
  page,
}) => {
  const apiCalls: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/snapshots")) apiCalls.push(req.url());
  });
  await page.goto("/");
  const cards = page.getByTestId("snapshot-card");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  expect(await cards.count()).toBe(DEFAULT_COUNT);
  await expect(page.getByTestId("thumbnail").first()).toBeVisible();
  expect(apiCalls).toEqual([]);
});

test("a crafted ?c= deep link decodes and renders", async ({ page }) => {
  await page.goto(`/#/view/shared-art?c=${payloadFor(sharedConfig)}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => painted(page), { timeout: 20_000 }).toBe(true);
  await expect(page.getByTestId("imported-hint")).toBeVisible();
});

test("save persists to localStorage and the cleaned URL survives reload", async ({ page }) => {
  await page.goto(`/#/view/shared-art?c=${payloadFor(sharedConfig)}`);
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("save").click();
  await expect(page.getByTestId("title")).toContainText("saved as", { timeout: 10_000 });
  // URL cleaned to the minted Snapshot name, ?c= stripped
  await expect(page).toHaveURL(/#\/view\/[a-z]+(-[a-z]+)+$/);
  const minted = page.url().split("/").pop()!;
  // the snapshot lives in the versioned localStorage key
  const stored = await page.evaluate(() => localStorage.getItem("pf:snapshots:v1"));
  const names = (JSON.parse(stored ?? "[]") as { name: string }[]).map((s) => s.name);
  expect(names).toContain(minted);
  // reload loads the stored copy, not the link payload
  await page.reload();
  await expect(page.getByTestId("preview")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("title")).toContainText(minted);
  await expect(page.getByTestId("imported-hint")).toHaveCount(0);
  // the gallery grew: bundled defaults + the locally saved snapshot
  await page.goto("/");
  await expect(page.getByTestId("snapshot-card").first()).toBeVisible({ timeout: 30_000 });
  expect(await page.getByTestId("snapshot-card").count()).toBe(DEFAULT_COUNT + 1);
});
