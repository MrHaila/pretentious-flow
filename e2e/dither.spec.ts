// Dither correctness gate: bayer quantization is exact (every interior stroke
// byte on the levels ladder), coverage is never dithered (paper byte-exact
// outside the stroke), a grid change recreates the slot resources cleanly,
// blue noise rides the same ladder with a different threshold pattern than
// bayer, both algorithms actually dither — the interior sits on the stroke's
// adjacent ladder pair {85, 170}, not a flat posterized level — and "none"
// is an exact pass-through of the Post output. Drives
// e2e/harness/dither-harness.html (dev server, headed Chrome — the runner
// needs real WebGPU).
import { expect, test } from "@playwright/test";

test("bayer dither quantizes exactly, keeps paper pure, and none passes through", async ({
  page,
}) => {
  await page.goto("/e2e/harness/dither-harness.html");
  // first load on a cold dev server can trigger a vite full-reload while the
  // module graph warms — wait for the harness instead of racing it
  await page.waitForFunction(() => window.__ditherRun !== undefined);
  const r = await page.evaluate(() => window.__ditherRun());
  expect(r.error, `harness error: ${r.error}`).toBeUndefined();
  expect(r.paneOn, "dither pane present while an algorithm is on").toBe(true);
  expect(r.paneOff, "dither pane null while off").toBe(true);
  expect(
    r.bayerBad,
    `bayer bytes off the levels=4 ladder / paper impurities: ${(r.offenders ?? []).join(",")}`,
  ).toBe(0);
  expect(r.gridChangeBad, "grid change must recreate slot resources cleanly").toBe(0);
  expect(
    r.blueBad,
    `blueNoise bytes off the levels=4 ladder / paper impurities: ${(r.offenders ?? []).join(",")}`,
  ).toBe(0);
  expect(r.algoDiff, "bayer and blueNoise must differ within the stroke").toBeGreaterThan(0);
  expect(
    r.bayerLevels,
    "bayer interior must dither across the stroke's adjacent ladder pair (130/255 @ levels 4)",
  ).toEqual([85, 170]);
  expect(
    r.blueLevels,
    "blueNoise interior must dither across the stroke's adjacent ladder pair — " +
      "a single level means the threshold collapsed (no dithering), anything else is " +
      "off-ladder output (stray white/black)",
  ).toEqual([85, 170]);
  expect(r.passThroughBad, "off must pass the Post output through unchanged").toBe(0);
});
