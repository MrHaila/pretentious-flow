// Persistent WebGPU renderer: device + pipelines created once, reused per
// render (wayfinder decisions .scratch/render-perf/issues/06-grilling-integration-plan.md).
// Renders lines→post FX (bloom + tone on the transparent ink plate)→dither→
// composite over paper (composite last). Outputs are OffscreenCanvases
// (display, transferred as ImageBitmaps by the worker) or a COPY_SRC texture
// (deterministic CPU readback for PNG export).

import blueNoiseUrl from "../../assets/blue-noise-128.png";
import { paperColor, parseColor } from "../../lib/color";
import type { Line } from "../../lib/types";
import type { BackgroundConfig, Dims, DitherConfig, PostConfig } from "../schemas";
import type { RenderOutput, RenderStats } from "./protocol";

export interface RenderRequest {
  lines: Line[];
  bg: BackgroundConfig;
  post: PostConfig;
  dither: DitherConfig;
  target: Dims;
}

const LINE_WGSL = /* wgsl */ `
struct Instance {
  p0: vec2f, p1: vec2f, r0: f32, r1: f32, color: vec4f,
};
@group(0) @binding(0) var<storage, read> instances: array<Instance>;
@group(0) @binding(1) var<uniform> dims: vec2f;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) px: vec2f,
  @location(1) p0: vec2f,
  @location(2) p1: vec2f,
  @location(3) rr: vec2f,
  @location(4) color: vec4f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VsOut {
  let inst = instances[ii];
  let seg = inst.p1 - inst.p0;
  let dir = normalize(select(vec2f(1.0, 0.0), seg, length(seg) > 0.0));
  let nrm = vec2f(-dir.y, dir.x);
  let rmax = max(inst.r0, inst.r1) + 1.5;
  let corners = array<vec2f, 4>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  let c = corners[vi];
  let center = select(inst.p0, inst.p1, c.x > 0.0);
  let px = center + dir * c.x * rmax + nrm * c.y * rmax;
  var out: VsOut;
  let ndc = (px / dims) * 2.0 - vec2f(1.0, 1.0);
  out.pos = vec4f(ndc.x, -ndc.y, 0.0, 1.0);
  out.px = px;
  out.p0 = inst.p0;
  out.p1 = inst.p1;
  out.rr = vec2f(inst.r0, inst.r1);
  out.color = inst.color;
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let ba = in.p1 - in.p0;
  let l2 = max(dot(ba, ba), 1e-9);
  let t = clamp(dot(in.px - in.p0, ba) / l2, 0.0, 1.0);
  let d = distance(in.px, in.p0 + ba * t) - mix(in.rr.x, in.rr.y, t);
  let cov = clamp(0.5 - d, 0.0, 1.0);
  return vec4f(in.color.rgb * cov, cov);
}
`;

const FS_VERT = /* wgsl */ `
@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}
`;

const COMPOSITE_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var inkTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> paper: vec4f; // rgb = background color
@group(0) @binding(2) var<uniform> inkScale: vec4f; // xy = ink dims / raster dims

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // fragment center (x+0.5)·scale truncates to the correct nearest ink texel
  let ink = textureLoad(inkTex, vec2i(pos.xy * inkScale.xy), 0);
  return vec4f(ink.rgb + paper.rgb * (1.0 - ink.a), 1.0);
}
`;

const BRIGHT_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var fgTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: vec2f; // x = threshold

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // target is half-res: fragment center (x+0.5)/bw maps to (2x+1)/W — the
  // exact midpoint of each source texel pair (2× box downsample)
  let uv = pos.xy * 2.0 / vec2f(textureDimensions(fgTex));
  let c = textureSampleLevel(fgTex, samp, uv, 0.0); // premult, transparent-backed
  // threshold on unpremultiplied ink luminance; energy stays coverage-weighted
  let l = select(0.0, dot(c.rgb / c.a, vec3f(0.3, 0.59, 0.11)), c.a > 0.0);
  let k = select(0.0, 1.0, l > params.x);
  return vec4f(c.rgb * k, 1.0);
}
`;

const BLUR_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: vec4f; // x = sigma (px), y/z = dir

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(srcTex));
  let uv = pos.xy / dims; // pos.xy is already the fragment (texel) center
  let dir = vec2f(params.y, params.z) / dims;
  let sigma = max(params.x, 0.5);
  let radius = i32(ceil(sigma * 3.0));
  var sum = vec3f(0.0);
  var wsum = 0.0;
  for (var i = -radius; i <= radius; i++) {
    let fi = f32(i);
    let w = exp(-(fi * fi) / (2.0 * sigma * sigma));
    sum += textureSampleLevel(srcTex, samp, uv + dir * fi, 0.0).rgb * w;
    wsum += w;
  }
  return vec4f(sum / wsum, 1.0);
}
`;

const FINAL_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var fgTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var<uniform> params: vec4f; // x = intensity, y = contrast, z = pivot

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let fg = textureLoad(fgTex, vec2i(pos.xy), 0);
  // 2× upsample: half-res texel centers land at odd full-res coords — linear
  // filter yields a proper tent filter
  let uv = pos.xy / vec2f(textureDimensions(fgTex));
  let bloom = textureSampleLevel(bloomTex, samp, uv, 0.0).rgb;
  let rgb = clamp(fg.rgb + bloom * params.x, vec3f(0.0), vec3f(1.0));
  // alpha-anchored affine tone: zero at zero coverage (no paper fog), alpha
  // passes through untouched — glow never creates coverage
  let anchor = vec3f(params.z * fg.a);
  let toned = clamp(anchor + (rgb - anchor) * vec3f(params.y), vec3f(0.0), vec3f(1.0));
  return vec4f(toned, fg.a);
}
`;

const DITHER_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var srcTex: texture_2d<f32>; // post output, raster res
@group(0) @binding(1) var bnTex: texture_2d<f32>; // 128×128 blue noise, fsBlue only
@group(0) @binding(2) var<uniform> params: vec4f; // x = Gw, y = Gh, z = levels

fn boxAvg(g: vec2i) -> vec4f {
  let src = vec2i(textureDimensions(srcTex));
  let grid = vec2i(params.xy);
  let x0 = (g.x * src.x) / grid.x;
  let x1 = max(x0 + 1, ((g.x + 1) * src.x) / grid.x);
  let y0 = (g.y * src.y) / grid.y;
  let y1 = max(y0 + 1, ((g.y + 1) * src.y) / grid.y);
  var sum = vec4f(0.0);
  for (var y = y0; y < y1; y++) {
    for (var x = x0; x < x1; x++) {
      sum += textureLoad(srcTex, vec2i(x, y), 0);
    }
  }
  return sum / f32((x1 - x0) * (y1 - y0));
}

const BAYER = array<u32, 64>( // standard 8×8 matrix, row-major
  0,32,8,40,2,34,10,42,  48,16,56,24,50,18,58,26,
  12,44,4,36,14,46,6,38, 60,28,52,20,62,30,54,22,
  3,35,11,43,1,33,9,41,  51,19,59,27,49,17,57,25,
  15,47,7,39,13,45,5,37, 63,31,55,23,61,29,53,21);

fn quantize(avg: vec4f, t: f32) -> vec4f {
  let k = params.z - 1.0;
  let q = min(vec3f(k), floor(avg.rgb * k + vec3f(t))) / k;
  return vec4f(q, avg.a); // alpha continuous from the box average — never dithered
}

@fragment
fn fsBayer(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  return quantize(boxAvg(g), (f32(BAYER[(g.x & 7) + (g.y & 7) * 8]) + 0.5) / 64.0);
}

@fragment
fn fsBlue(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  // rgba8unorm textureLoad arrives normalized to [0,1] — restore the raw byte
  // scale before the (v + 0.5) / N bin midpoint (fsBayer's matrix value is
  // already raw). Stays < 1.0, so zero-energy paper never crosses the first
  // level — a raw .r threshold would dot the paper at every pure-white (255)
  // texel
  let t = (textureLoad(bnTex, g & vec2i(127), 0).r * 255.0 + 0.5) / 256.0;
  return quantize(boxAvg(g), t);
}
`;

const BLIT_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var srcTex: texture_2d<f32>;

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return textureLoad(srcTex, vec2i(pos.xy), 0);
}
`;

const STRIDE_FLOATS = 12;

function buildInstances(lines: Line[], target: Dims): { data: Float32Array; count: number } {
  const scale = target.width / 5120;
  const colors = lines.map((l) => parseColor(l.color));
  let count = 0;
  for (const line of lines) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      if (((line.widths[i] + line.widths[i + 1]) / 2) * scale > 0.05) count++;
    }
  }
  const data = new Float32Array(count * STRIDE_FLOATS);
  let o = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const [cr, cg, cb] = colors[li];
    const glow = line.glow;
    for (let i = 0; i < line.pts.length - 1; i++) {
      const avg = ((line.widths[i] + line.widths[i + 1]) / 2) * scale;
      if (avg <= 0.05) continue;
      // Self-magnify: boost scales the segment's own rgb (hue preserved) so
      // stacked boosts read as additive brightening toward pastel.
      const k = glow ? 1 + (glow[i] + glow[i + 1]) / 2 : 1;
      const b = o * STRIDE_FLOATS;
      data[b] = line.pts[i].x * target.width;
      data[b + 1] = line.pts[i].y * target.height;
      data[b + 2] = line.pts[i + 1].x * target.width;
      data[b + 3] = line.pts[i + 1].y * target.height;
      data[b + 4] = avg / 2;
      data[b + 5] = avg / 2;
      data[b + 8] = cr * k;
      data[b + 9] = cg * k;
      data[b + 10] = cb * k;
      data[b + 11] = 1;
      o++;
    }
  }
  return { data, count };
}

/** Proportional grid: every raster scale gets its own grid at one normalized cell size. */
function gridDims(dither: DitherConfig, target: Dims): { gw: number; gh: number } {
  return {
    gw: Math.max(1, Math.round(dither.grid * target.width)),
    gh: Math.max(1, Math.round(dither.grid * target.height)),
  };
}

/** Dither runs when an algorithm is selected — "none" skips the pass. */
function ditherActive(dither: DitherConfig): boolean {
  return dither.algorithm === "bayer" || dither.algorithm === "blueNoise";
}

/** Per-dims working set: scratch textures + output canvases, reused across renders. */
interface DimsSlot {
  fg: GPUTexture;
  post: GPUTexture;
  dither: GPUTexture;
  bright: GPUTexture;
  blurA: GPUTexture;
  blurB: GPUTexture;
  imageCanvas: OffscreenCanvas;
  imageCtx: GPUCanvasContext;
  postCanvas: OffscreenCanvas;
  postCtx: GPUCanvasContext;
  ditherCanvas: OffscreenCanvas;
  ditherCtx: GPUCanvasContext;
}

const MAX_SLOTS = 3;

export interface CanvasRenderResult {
  image: OffscreenCanvas;
  /** Present when the caller asked for the Post intermediate. */
  post: OffscreenCanvas | null;
  /** Present when the caller asked for the Dither intermediate and the stage is on. */
  dither: OffscreenCanvas | null;
  stats: RenderStats;
  /** Resolves to GPU-side ms once the submitted work completes. */
  done: Promise<number>;
}

export class GpuRenderer {
  readonly device: GPUDevice;
  private lostFlag = false;
  private readonly format: GPUTextureFormat;
  private readonly sampler: GPUSampler;
  /** Persistent 128×128 blue-noise threshold texture — dims-independent, never a DimsSlot member. */
  private readonly blueNoiseTex: GPUTexture;
  private readonly blueNoiseView: GPUTextureView;
  private readonly pipelines: {
    line: GPURenderPipeline;
    bright: GPURenderPipeline;
    blur: GPURenderPipeline;
    final: GPURenderPipeline;
    ditherBayer: GPURenderPipeline;
    ditherBlueNoise: GPURenderPipeline;
    /** composite variant targeting the canvas format (Image output canvas). */
    compCanvas: GPURenderPipeline;
    /** composite variant targeting rgba8unorm (export COPY_SRC texture). */
    compRgba: GPURenderPipeline;
    /** exact-texel copy of the post texture onto the Post pane canvas. */
    blit: GPURenderPipeline;
  };
  /** Grow-only instance upload buffer. */
  private instanceBuffer: GPUBuffer | null = null;
  private instanceCapacity = 0;
  /** One param buffer per pass — one buffer cannot be re-written across passes in a single submit. */
  private readonly params: Record<
    "dims" | "bg" | "bright" | "blurH" | "blurV" | "final" | "dither" | "inkScale",
    GPUBuffer
  >;
  private readonly slots = new Map<string, DimsSlot>();

  private constructor(
    device: GPUDevice,
    format: GPUTextureFormat,
    onLost: (reason: string) => void,
    blueNoise: ImageBitmap,
  ) {
    this.device = device;
    this.format = format;
    device.addEventListener("uncapturederror", (e) =>
      console.error("[gpu] WebGPU error:", (e as GPUUncapturedErrorEvent).error),
    );
    void device.lost.then((info) => {
      this.lostFlag = true;
      onLost(info.reason || "device lost");
    });

    const lineModule = device.createShaderModule({ code: LINE_WGSL });
    const compModule = device.createShaderModule({ code: COMPOSITE_WGSL });
    const brightModule = device.createShaderModule({ code: BRIGHT_WGSL });
    const blurModule = device.createShaderModule({ code: BLUR_WGSL });
    const finalModule = device.createShaderModule({ code: FINAL_WGSL });
    const ditherModule = device.createShaderModule({ code: DITHER_WGSL });
    const blitModule = device.createShaderModule({ code: BLIT_WGSL });

    const line = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: lineModule, entryPoint: "vs" },
      fragment: {
        module: lineModule,
        entryPoint: "fs",
        targets: [
          {
            format: "rgba8unorm",
            blend: {
              color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-strip" },
    });
    const mkFs = (module: GPUShaderModule, format: GPUTextureFormat, entry = "fs") =>
      device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: entry, targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });

    this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    this.blueNoiseTex = device.createTexture({
      size: [128, 128],
      format: "rgba8unorm",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture(
      { source: blueNoise },
      { texture: this.blueNoiseTex },
      [128, 128],
    );
    blueNoise.close();
    this.blueNoiseView = this.blueNoiseTex.createView();
    this.pipelines = {
      line,
      bright: mkFs(brightModule, "rgba8unorm"),
      blur: mkFs(blurModule, "rgba8unorm"),
      final: mkFs(finalModule, "rgba8unorm"),
      ditherBayer: mkFs(ditherModule, "rgba8unorm", "fsBayer"),
      ditherBlueNoise: mkFs(ditherModule, "rgba8unorm", "fsBlue"),
      compCanvas: mkFs(compModule, format),
      compRgba: mkFs(compModule, "rgba8unorm"),
      blit: mkFs(blitModule, format),
    };
    const paramBuf = () =>
      device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.params = {
      dims: paramBuf(),
      bg: paramBuf(),
      bright: paramBuf(),
      blurH: paramBuf(),
      blurV: paramBuf(),
      final: paramBuf(),
      dither: paramBuf(),
      inkScale: paramBuf(),
    };
  }

  static async create(onLost: (reason: string) => void): Promise<GpuRenderer> {
    if (!navigator.gpu) throw new Error("WebGPU unavailable");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no GPU adapter");
    const device = await adapter.requestDevice();
    const res = await fetch(blueNoiseUrl);
    if (!res.ok) throw new Error(`blue-noise asset fetch failed: ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob(), {
      colorSpaceConversion: "none",
      premultiplyAlpha: "none",
    });
    return new GpuRenderer(device, navigator.gpu.getPreferredCanvasFormat(), onLost, bitmap);
  }

  get lost(): boolean {
    return this.lostFlag;
  }

  private slot(target: Dims, gw: number, gh: number): DimsSlot {
    const keyStr = `${target.width}x${target.height}`;
    const existing = this.slots.get(keyStr);
    if (existing) return existing;
    if (this.slots.size >= MAX_SLOTS) {
      // evict the oldest entry (Map iterates in insertion order)
      const oldest = this.slots.keys().next();
      if (!oldest.done) {
        this.destroySlot(this.slots.get(oldest.value)!);
        this.slots.delete(oldest.value);
      }
    }
    const mkTex = (w: number, h: number) =>
      this.device.createTexture({
        size: [w, h],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
    const bw = Math.max(1, Math.round(target.width / 2));
    const bh = Math.max(1, Math.round(target.height / 2));
    const mkCanvas = (w: number, h: number, alphaMode: GPUCanvasAlphaMode) => {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("webgpu") as GPUCanvasContext | null;
      if (!ctx) throw new Error("no webgpu context on OffscreenCanvas");
      ctx.configure({ device: this.device, format: this.format, alphaMode });
      return { canvas, ctx };
    };
    const image = mkCanvas(target.width, target.height, "opaque");
    const post = mkCanvas(target.width, target.height, "premultiplied");
    const dither = mkCanvas(gw, gh, "premultiplied");
    const slot: DimsSlot = {
      fg: mkTex(target.width, target.height),
      post: mkTex(target.width, target.height),
      dither: mkTex(gw, gh),
      bright: mkTex(bw, bh),
      blurA: mkTex(bw, bh),
      blurB: mkTex(bw, bh),
      imageCanvas: image.canvas,
      imageCtx: image.ctx,
      postCanvas: post.canvas,
      postCtx: post.ctx,
      ditherCanvas: dither.canvas,
      ditherCtx: dither.ctx,
    };
    this.slots.set(keyStr, slot);
    return slot;
  }

  /** Grid resources track the current grid dims — grid-slider changes are rare, textures are tiny. */
  private ensureDither(slot: DimsSlot, gw: number, gh: number): void {
    if (slot.dither.width === gw && slot.dither.height === gh) return;
    slot.dither.destroy();
    slot.dither = this.device.createTexture({
      size: [gw, gh],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    slot.ditherCanvas.width = gw;
    slot.ditherCanvas.height = gh;
  }

  private destroySlot(slot: DimsSlot): void {
    slot.fg.destroy();
    slot.post.destroy();
    slot.dither.destroy();
    slot.bright.destroy();
    slot.blurA.destroy();
    slot.blurB.destroy();
  }

  private ensureInstanceCapacity(byteLength: number): GPUBuffer {
    if (!this.instanceBuffer || this.instanceCapacity < byteLength) {
      this.instanceBuffer?.destroy();
      this.instanceCapacity = Math.max(byteLength, 1 << 16);
      this.instanceBuffer = this.device.createBuffer({
        size: this.instanceCapacity,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
    }
    return this.instanceBuffer;
  }

  private writeParams(req: RenderRequest): void {
    const { bg, post, dither, target } = req;
    const q = this.device.queue;
    q.writeBuffer(this.params.dims, 0, new Float32Array([target.width, target.height, 0, 0]));
    q.writeBuffer(this.params.bg, 0, new Float32Array([...paperColor(bg.hue, bg.lightness), 0]));
    q.writeBuffer(this.params.bright, 0, new Float32Array([post.bloomThreshold, 0, 0, 0]));
    const sigma = post.bloomRadius / 2;
    q.writeBuffer(this.params.blurH, 0, new Float32Array([sigma, 1, 0, 0]));
    q.writeBuffer(this.params.blurV, 0, new Float32Array([sigma, 0, 1, 0]));
    q.writeBuffer(
      this.params.final,
      0,
      new Float32Array([post.bloomIntensity, post.toneContrast, post.tonePivot, 0]),
    );
    const { gw, gh } = gridDims(dither, target);
    q.writeBuffer(this.params.dither, 0, new Float32Array([gw, gh, dither.levels, 0]));
    // ink is grid-res while dithering, raster-res otherwise — same load path
    const on = ditherActive(dither);
    q.writeBuffer(
      this.params.inkScale,
      0,
      new Float32Array([on ? gw / target.width : 1, on ? gh / target.height : 1, 0, 0]),
    );
  }

  /**
   * Encode + submit the shared pass chain: lines → bright → blur → final →
   * dither (when on) → composite over paper (→ optional Post/Dither pane
   * blits).
   */
  private submit(
    req: RenderRequest,
    slot: DimsSlot,
    count: number,
    compView: GPUTextureView,
    compPipeline: GPURenderPipeline,
    wantPost: boolean,
    wantDither: boolean,
  ): { stats: RenderStats; done: Promise<number> } {
    const device = this.device;
    const t0 = performance.now();

    this.writeParams(req);
    const ditherOn = ditherActive(req.dither);
    const bind = (pipeline: GPURenderPipeline, entries: Record<number, GPUBindingResource>) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: Object.entries(entries).map(([k, resource]) => ({ binding: Number(k), resource })),
      });
    const lineBind = bind(this.pipelines.line, {
      0: { buffer: this.instanceBuffer! },
      1: { buffer: this.params.dims },
    });
    const brightBind = bind(this.pipelines.bright, {
      0: this.sampler,
      1: slot.fg.createView(),
      2: { buffer: this.params.bright },
    });
    const blurHBind = bind(this.pipelines.blur, {
      0: this.sampler,
      1: slot.bright.createView(),
      2: { buffer: this.params.blurH },
    });
    const blurVBind = bind(this.pipelines.blur, {
      0: this.sampler,
      1: slot.blurA.createView(),
      2: { buffer: this.params.blurV },
    });
    const finalBind = bind(this.pipelines.final, {
      0: this.sampler,
      1: slot.fg.createView(),
      2: slot.blurB.createView(),
      3: { buffer: this.params.final },
    });
    const blue = req.dither.algorithm === "blueNoise";
    const ditherPipeline = blue ? this.pipelines.ditherBlueNoise : this.pipelines.ditherBayer;
    // per-pipeline bind group: fsBayer's auto layout has no binding for bnTex
    const ditherEntries: Record<number, GPUBindingResource> = {
      0: slot.post.createView(),
      2: { buffer: this.params.dither },
    };
    if (blue) ditherEntries[1] = this.blueNoiseView;
    const ditherBind = ditherOn ? bind(ditherPipeline, ditherEntries) : null;
    const compBind = bind(compPipeline, {
      0: (ditherOn ? slot.dither : slot.post).createView(),
      1: { buffer: this.params.bg },
      2: { buffer: this.params.inkScale },
    });
    const blitBind = bind(this.pipelines.blit, {
      0: slot.post.createView(),
    });
    const ditherBlitBind = bind(this.pipelines.blit, {
      0: slot.dither.createView(),
    });

    const t1 = performance.now();
    const enc = device.createCommandEncoder();
    // [view, pipeline, bindGroup, vertexCount, clearAlpha]
    const passes: Array<[GPUTextureView, GPURenderPipeline, GPUBindGroup | null, number, number]> =
      [
        [slot.fg.createView(), this.pipelines.line, lineBind, 0, 0],
        [slot.bright.createView(), this.pipelines.bright, brightBind, 3, 1],
        [slot.blurA.createView(), this.pipelines.blur, blurHBind, 3, 1],
        [slot.blurB.createView(), this.pipelines.blur, blurVBind, 3, 1],
        [slot.post.createView(), this.pipelines.final, finalBind, 3, 0],
      ];
    if (ditherOn) {
      passes.push([slot.dither.createView(), ditherPipeline, ditherBind, 3, 0]);
    }
    passes.push([compView, compPipeline, compBind, 3, 1]);
    if (wantPost) {
      passes.push([
        slot.postCtx.getCurrentTexture().createView(),
        this.pipelines.blit,
        blitBind,
        3,
        0,
      ]);
    }
    if (wantDither) {
      passes.push([
        slot.ditherCtx.getCurrentTexture().createView(),
        this.pipelines.blit,
        ditherBlitBind,
        3,
        0,
      ]);
    }
    for (const [view, pipeline, bindGroup, vertexCount, clearAlpha] of passes) {
      const pass = enc.beginRenderPass({
        colorAttachments: [
          {
            view,
            loadOp: "clear",
            storeOp: "store",
            clearValue: { r: 0, g: 0, b: 0, a: clearAlpha },
          },
        ],
      });
      pass.setPipeline(pipeline);
      if (bindGroup) pass.setBindGroup(0, bindGroup);
      pass.draw(vertexCount === 0 ? 4 : vertexCount, vertexCount === 0 ? count : 1, 0, 0);
      pass.end();
    }
    device.queue.submit([enc.finish()]);
    const t2 = performance.now();
    const done = device.queue
      .onSubmittedWorkDone()
      .then(() => performance.now() - t2)
      .catch(() => -1);
    return { stats: { instances: count, cpuMs: t1 - t0, submitMs: t2 - t1, gpuMs: -1 }, done };
  }

  /** Render the Image (and optionally the Post/Dither intermediates) to output canvases. */
  renderToCanvases(req: RenderRequest, outputs: RenderOutput[]): CanvasRenderResult {
    if (this.lostFlag) throw new Error("GPU device lost");
    const target = req.target;
    const { gw, gh } = gridDims(req.dither, target);
    const slot = this.slot(target, gw, gh);
    const { data, count } = buildInstances(req.lines, target);
    this.device.queue.writeBuffer(this.ensureInstanceCapacity(data.byteLength), 0, data);
    const wantPost = outputs.includes("post");
    const wantDither = outputs.includes("dither") && ditherActive(req.dither);
    this.ensureDither(slot, gw, gh);
    // resize (no-op when unchanged) then fetch this render's canvas texture
    slot.imageCanvas.width = target.width;
    slot.imageCanvas.height = target.height;
    slot.postCanvas.width = target.width;
    slot.postCanvas.height = target.height;
    const { stats, done } = this.submit(
      req,
      slot,
      count,
      slot.imageCtx.getCurrentTexture().createView(),
      this.pipelines.compCanvas,
      wantPost,
      wantDither,
    );
    return {
      image: slot.imageCanvas,
      post: wantPost ? slot.postCanvas : null,
      dither: wantDither ? slot.ditherCanvas : null,
      stats,
      done,
    };
  }

  /** Render the Image into a COPY_SRC texture for deterministic CPU readback. */
  renderToTexture(req: RenderRequest): {
    texture: GPUTexture;
    stats: RenderStats;
    done: Promise<number>;
  } {
    if (this.lostFlag) throw new Error("GPU device lost");
    const target = req.target;
    const { gw, gh } = gridDims(req.dither, target);
    const slot = this.slot(target, gw, gh);
    const { data, count } = buildInstances(req.lines, target);
    this.device.queue.writeBuffer(this.ensureInstanceCapacity(data.byteLength), 0, data);
    this.ensureDither(slot, gw, gh);
    const texture = this.device.createTexture({
      size: [target.width, target.height],
      format: "rgba8unorm",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const { stats, done } = this.submit(
      req,
      slot,
      count,
      texture.createView(),
      this.pipelines.compRgba,
      false,
      false,
    );
    return { texture, stats, done };
  }

  /** Deterministic CPU readback of a texture-mode render. Resolves to RGBA bytes. */
  async readPixels(texture: GPUTexture, target: Dims): Promise<Uint8Array> {
    const device = this.device;
    const bytesPerRow = Math.ceil((target.width * 4) / 256) * 256;
    const buf = device.createBuffer({
      size: bytesPerRow * target.height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer(
      { texture },
      { buffer: buf, bytesPerRow, rowsPerImage: target.height },
      [target.width, target.height],
    );
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const mapped = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(target.width * target.height * 4);
    for (let y = 0; y < target.height; y++) {
      out.set(
        mapped.subarray(y * bytesPerRow, y * bytesPerRow + target.width * 4),
        y * target.width * 4,
      );
    }
    buf.unmap();
    buf.destroy();
    return out;
  }
}
