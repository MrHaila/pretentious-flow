// Persistent WebGPU renderer: device + pipelines created once, reused per
// render (wayfinder decisions .scratch/render-perf/issues/06-grilling-integration-plan.md).
// Renders lines→post FX (bloom + tone on the transparent ink plate)→
// composite over paper (composite last). Outputs are OffscreenCanvases
// (display, transferred as ImageBitmaps by the worker) or a COPY_SRC texture
// (deterministic CPU readback for PNG export).

import { paperColor, parseColor } from "../../lib/color";
import type { Line } from "../../lib/types";
import type { BackgroundConfig, Dims, PostConfig } from "../schemas";
import type { RenderOutput, RenderStats } from "./protocol";

export interface RenderRequest {
  lines: Line[];
  bg: BackgroundConfig;
  post: PostConfig;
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

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // fragment center (x+0.5) truncates to the correct nearest ink texel
  let ink = textureLoad(inkTex, vec2i(pos.xy), 0);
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

/** Per-dims working set: scratch textures + output canvases, reused across renders. */
interface DimsSlot {
  fg: GPUTexture;
  post: GPUTexture;
  bright: GPUTexture;
  blurA: GPUTexture;
  blurB: GPUTexture;
  imageCanvas: OffscreenCanvas;
  imageCtx: GPUCanvasContext;
  postCanvas: OffscreenCanvas;
  postCtx: GPUCanvasContext;
}

const MAX_SLOTS = 3;

export interface CanvasRenderResult {
  image: OffscreenCanvas;
  /** Present when the caller asked for the Post intermediate. */
  post: OffscreenCanvas | null;
  stats: RenderStats;
  /** Resolves to GPU-side ms once the submitted work completes. */
  done: Promise<number>;
}

export class GpuRenderer {
  readonly device: GPUDevice;
  private lostFlag = false;
  private readonly format: GPUTextureFormat;
  private readonly sampler: GPUSampler;
  private readonly pipelines: {
    line: GPURenderPipeline;
    bright: GPURenderPipeline;
    blur: GPURenderPipeline;
    final: GPURenderPipeline;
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
    "dims" | "bg" | "bright" | "blurH" | "blurV" | "final",
    GPUBuffer
  >;
  private readonly slots = new Map<string, DimsSlot>();

  private constructor(
    device: GPUDevice,
    format: GPUTextureFormat,
    onLost: (reason: string) => void,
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
    const mkFs = (module: GPUShaderModule, format: GPUTextureFormat) =>
      device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });

    this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    this.pipelines = {
      line,
      bright: mkFs(brightModule, "rgba8unorm"),
      blur: mkFs(blurModule, "rgba8unorm"),
      final: mkFs(finalModule, "rgba8unorm"),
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
    };
  }

  static async create(onLost: (reason: string) => void): Promise<GpuRenderer> {
    if (!navigator.gpu) throw new Error("WebGPU unavailable");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no GPU adapter");
    const device = await adapter.requestDevice();
    return new GpuRenderer(device, navigator.gpu.getPreferredCanvasFormat(), onLost);
  }

  get lost(): boolean {
    return this.lostFlag;
  }

  private slot(target: Dims): DimsSlot {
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
    const slot: DimsSlot = {
      fg: mkTex(target.width, target.height),
      post: mkTex(target.width, target.height),
      bright: mkTex(bw, bh),
      blurA: mkTex(bw, bh),
      blurB: mkTex(bw, bh),
      imageCanvas: image.canvas,
      imageCtx: image.ctx,
      postCanvas: post.canvas,
      postCtx: post.ctx,
    };
    this.slots.set(keyStr, slot);
    return slot;
  }

  private destroySlot(slot: DimsSlot): void {
    slot.fg.destroy();
    slot.post.destroy();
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
    const { bg, post, target } = req;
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
  }

  /**
   * Encode + submit the shared pass chain: lines → bright → blur → final →
   * composite over paper (→ optional Post pane blit).
   */
  private submit(
    req: RenderRequest,
    slot: DimsSlot,
    count: number,
    compView: GPUTextureView,
    compPipeline: GPURenderPipeline,
    wantPost: boolean,
  ): { stats: RenderStats; done: Promise<number> } {
    const device = this.device;
    const t0 = performance.now();

    this.writeParams(req);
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
    const compBind = bind(compPipeline, {
      0: slot.post.createView(),
      1: { buffer: this.params.bg },
    });
    const blitBind = bind(this.pipelines.blit, {
      0: slot.post.createView(),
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

  /** Render the Image (and optionally the Post intermediate) to output canvases. */
  renderToCanvases(req: RenderRequest, outputs: RenderOutput[]): CanvasRenderResult {
    if (this.lostFlag) throw new Error("GPU device lost");
    const target = req.target;
    const slot = this.slot(target);
    const { data, count } = buildInstances(req.lines, target);
    this.device.queue.writeBuffer(this.ensureInstanceCapacity(data.byteLength), 0, data);
    const wantPost = outputs.includes("post");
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
    );
    return {
      image: slot.imageCanvas,
      post: wantPost ? slot.postCanvas : null,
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
    const slot = this.slot(target);
    const { data, count } = buildInstances(req.lines, target);
    this.device.queue.writeBuffer(this.ensureInstanceCapacity(data.byteLength), 0, data);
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
