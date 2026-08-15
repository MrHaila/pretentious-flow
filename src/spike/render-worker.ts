// PROTOTYPE — throwaway spike for wayfinder ticket
// .scratch/render-perf/issues/04-prototype-nonblocking-scheduling.md
// Render worker: owns the GpuRenderer (device + pipelines, warm), runs the
// geometry Pipeline with a persistent PipelineCache, and answers render /
// export requests with transferred ImageBitmaps. No rAF anywhere.

import { PipelineCache, runGeometry } from "../pipeline/run";
import { EXPORT_DIMS, type Config, type Dims } from "../pipeline/schemas";
import { GpuRenderer } from "./renderer";

interface RenderMsg {
  type: "render";
  version: number;
  config: Config;
  dims: Dims;
}
interface ExportMsg {
  type: "export";
  version: number;
  config: Config;
}
type Req = RenderMsg | ExportMsg;

let renderer: GpuRenderer | null = null;
let cache = new PipelineCache();

const post = (msg: unknown, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(
    msg,
    transfer,
  );

async function ensureRenderer(): Promise<GpuRenderer> {
  if (!renderer) {
    renderer = await GpuRenderer.create();
    post({ type: "ready" });
  }
  return renderer;
}

async function handleRender(msg: RenderMsg): Promise<void> {
  const r = await ensureRenderer();
  const geo = runGeometry(msg.config, cache);
  const { canvas, stats, done } = r.render(
    { lines: geo.coloredLines, bg: msg.config.background, post: msg.config.post, target: msg.dims },
    "canvas",
  );
  const gpuMs = await done;
  try {
    const bitmap = (canvas as OffscreenCanvas).transferToImageBitmap();
    post(
      {
        type: "frame",
        version: msg.version,
        dims: msg.dims,
        bitmap,
        stats: { ...stats, gpuMs },
        report: geo.report,
      },
      [bitmap],
    );
  } catch (e) {
    // fallback: deterministic texture readback → 2D canvas → bitmap
    const { texture, done: done2 } = r.render(
      {
        lines: geo.coloredLines,
        bg: msg.config.background,
        post: msg.config.post,
        target: msg.dims,
      },
      "texture",
    );
    const px = await r.readPixels(texture, msg.dims);
    texture.destroy();
    await done2;
    const c2 = new OffscreenCanvas(msg.dims.width, msg.dims.height);
    const ctx = c2.getContext("2d") as OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error("no 2d context for fallback");
    ctx.putImageData(
      new ImageData(
        new Uint8ClampedArray(px.buffer as ArrayBuffer),
        msg.dims.width,
        msg.dims.height,
      ),
      0,
      0,
    );
    const bitmap = c2.transferToImageBitmap();
    post(
      {
        type: "frame",
        version: msg.version,
        dims: msg.dims,
        bitmap,
        stats: { ...stats, gpuMs, transferFallback: true },
        report: geo.report,
        fallbackReason: String(e),
      },
      [bitmap],
    );
  }
}

async function handleExport(msg: ExportMsg): Promise<void> {
  const r = await ensureRenderer();
  const t0 = performance.now();
  const geo = runGeometry(msg.config, cache);
  const { texture, done } = r.render(
    {
      lines: geo.coloredLines,
      bg: msg.config.background,
      post: msg.config.post,
      target: EXPORT_DIMS,
    },
    "texture",
  );
  const gpuMs = await done;
  const tRead = performance.now();
  const px = await r.readPixels(texture, EXPORT_DIMS);
  texture.destroy();
  const c2 = new OffscreenCanvas(EXPORT_DIMS.width, EXPORT_DIMS.height);
  const ctx = c2.getContext("2d") as OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("no 2d context for encode");
  ctx.putImageData(
    new ImageData(
      new Uint8ClampedArray(px.buffer as ArrayBuffer),
      EXPORT_DIMS.width,
      EXPORT_DIMS.height,
    ),
    0,
    0,
  );
  const blob = await c2.convertToBlob({ type: "image/png" });
  post({
    type: "exported",
    version: msg.version,
    blob,
    renderMs: tRead - t0,
    readMs: performance.now() - tRead,
    gpuMs,
    bytes: blob.size,
  });
}

self.addEventListener("message", (e: MessageEvent<Req>) => {
  const msg = e.data;
  if (msg.type === "render")
    void handleRender(msg).catch((err) => post({ type: "error", error: String(err) }));
  else if (msg.type === "export")
    void handleExport(msg).catch((err) => post({ type: "error", error: String(err) }));
});
