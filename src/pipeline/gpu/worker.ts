// Render worker (wayfinder decisions, .scratch/render-perf/issues/06):
// owns the persistent GpuRenderer (device + pipelines, warm) and the geometry
// PipelineCache; answers render/export requests with transferred ImageBitmaps.
// Renders are processed strictly one at a time — the renderer reuses GPU
// resources across renders. No rAF anywhere.

import { PipelineCache, runGeometry } from "../run";
import { sampleFieldGrid } from "../field-grid";
import { EXPORT_DIMS, type Config } from "../schemas";
import { GpuRenderer } from "./renderer";
import type { FrameMsg, WorkerRequest, WorkerResponse } from "./protocol";

let renderer: GpuRenderer | null = null;
let rendererDead = false;
const cache = new PipelineCache();
/** Total resolved onSubmittedWorkDone promises — the run-once assertion reads this. */
let submits = 0;
let queue: Promise<void> = Promise.resolve();

const post = (msg: WorkerResponse, transfer: Transferable[] = []): void =>
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(
    msg,
    transfer,
  );

async function ensureRenderer(): Promise<GpuRenderer> {
  if (rendererDead) throw new Error("GPU device lost — reload to retry");
  if (!renderer) {
    renderer = await GpuRenderer.create((reason) => {
      rendererDead = true;
      renderer = null;
      post({ type: "device-lost", reason });
    });
    post({ type: "ready" });
  }
  return renderer;
}

function geoRequest(config: Config, target: { width: number; height: number }) {
  const geo = runGeometry(config, cache);
  return {
    req: {
      lines: geo.coloredLines,
      bg: config.background,
      post: config.post,
      dither: config.dither,
      target,
    },
    geo,
  };
}

async function handleRender(msg: Extract<WorkerRequest, { type: "render" }>): Promise<void> {
  const r = await ensureRenderer();
  const { req, geo } = geoRequest(msg.config, msg.dims);
  const {
    image,
    post: postCanvas,
    dither: ditherCanvas,
    stats,
    done,
  } = r.renderToCanvases(req, msg.outputs);
  const gpuMs = await done;
  submits++;
  const imageBitmap = image.transferToImageBitmap();
  const postBitmap = postCanvas ? postCanvas.transferToImageBitmap() : null;
  const ditherBitmap = ditherCanvas ? ditherCanvas.transferToImageBitmap() : null;
  const frame: FrameMsg = {
    type: "frame",
    version: msg.version,
    dims: msg.dims,
    tag: msg.tag,
    image: imageBitmap,
    post: postBitmap,
    dither: ditherBitmap,
    stats: { ...stats, gpuMs },
    geo: msg.geo
      ? {
          field: sampleFieldGrid(geo.field),
          seedPoints: geo.seedPoints,
          lines: geo.lines,
          maskedLines: geo.maskedLines,
          coloredLines: geo.coloredLines,
        }
      : null,
  };
  const transfer = [imageBitmap];
  if (postBitmap) transfer.push(postBitmap);
  if (ditherBitmap) transfer.push(ditherBitmap);
  post(frame, transfer);
}

async function handleExport(msg: Extract<WorkerRequest, { type: "export" }>): Promise<void> {
  const r = await ensureRenderer();
  const { req } = geoRequest(msg.config, EXPORT_DIMS);
  const { texture, stats, done } = r.renderToTexture(req);
  const gpuMs = await done;
  submits++;
  const tRead = performance.now();
  const px = await r.readPixels(texture, EXPORT_DIMS);
  texture.destroy();
  const tEncode = performance.now();
  const canvas = new OffscreenCanvas(EXPORT_DIMS.width, EXPORT_DIMS.height);
  const ctx = canvas.getContext("2d");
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
  const blob = await canvas.convertToBlob({ type: "image/png" });
  post({
    type: "exported",
    version: msg.version,
    blob,
    stats: {
      ...stats,
      gpuMs,
      readMs: tEncode - tRead,
      encodeMs: performance.now() - tEncode,
      bytes: blob.size,
    },
  });
}

self.addEventListener("message", (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  // serialize: the renderer reuses buffers/textures across renders
  queue = queue
    .then(async () => {
      if (msg.type === "warmup") await ensureRenderer();
      else if (msg.type === "render") await handleRender(msg);
      else if (msg.type === "export") await handleExport(msg);
      else if (msg.type === "stats") post({ type: "stats-reply", submits });
    })
    .catch((err: unknown) => post({ type: "error", error: String(err) }));
});
