// Bloom alignment gate: the bloom halo in the post stage must sit ON the
// bright feature that produced it (same resolution/space as the image).
// Drives e2e/harness/bloom-harness.html (dev server, headed Chrome — the
// runner needs real WebGPU).
import { expect, test } from "@playwright/test";

const BLOB = { x: 0.3, y: 0.25 };
const TOLERANCE = 0.03; // ~15px at harness res — halo is symmetric, centroid is exact

test("bloom halo centroid aligns with its source feature", async ({ page }) => {
  await page.goto("/e2e/harness/bloom-harness.html");
  const result = await page.evaluate(() => window.__bloomRun());
  expect(result.error, `harness error: ${result.error}`).toBeUndefined();
  expect(result.mass, "bloom must contribute light").toBeGreaterThan(0);
  const dx = result.cx! - BLOB.x;
  const dy = result.cy! - BLOB.y;
  expect(
    Math.hypot(dx, dy),
    `bloom centroid (${result.cx!.toFixed(3)}, ${result.cy!.toFixed(3)}) vs feature (${BLOB.x}, ${BLOB.y})`,
  ).toBeLessThan(TOLERANCE);
});
