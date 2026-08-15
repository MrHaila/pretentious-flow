// PROTOTYPE — throwaway spike for wayfinder ticket
// .scratch/render-perf/issues/04-prototype-nonblocking-scheduling.md
// Persistent GPU renderer: device + pipelines created once, reused per render.
// Renders lines→bg→bloom→tone either to a canvas (display) or a texture
// (deterministic CPU readback for encode / fallback paths).

import type { Line } from "../lib/types";
import type { Dims, PostConfig } from "../pipeline/schemas";
import { hslToRgb } from "./gpu-lines";

export interface RenderStats {
  instances: number;
  cpuMs: number;
  submitMs: number;
  gpuMs: number;
}

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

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
@group(0) @binding(0) var fgTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: vec4f; // rgb = bg color, a = lineOpacity

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let fg = textureLoad(fgTex, vec2i(pos.xy), 0);
  let a = fg.a * params.a;
  return vec4f(fg.rgb * params.a + params.rgb * (1.0 - a), 1.0);
}
`;

const BRIGHT_WGSL = /* wgsl */ `
${FS_VERT}
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var compTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: vec2f; // x = threshold

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy + vec2f(0.5)) / vec2f(textureDimensions(compTex));
  let c = textureSampleLevel(compTex, samp, uv, 0.0).rgb;
  let l = dot(c, vec3f(0.3, 0.59, 0.11));
  let k = select(0.0, 1.0, l > params.x);
  return vec4f(c * k, 1.0);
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
  let uv = (pos.xy + vec2f(0.5)) / dims;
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
@group(0) @binding(1) var compTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var<uniform> params: vec4f; // x = intensity, y = contrast, z = pivot

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let comp = textureLoad(compTex, vec2i(pos.xy), 0).rgb;
  let uv = pos.xy / vec2f(textureDimensions(bloomTex) * vec2u(2u));
  let bloom = textureSampleLevel(bloomTex, samp, uv, 0.0).rgb;
  let rgb = clamp(comp + bloom * params.x, vec3f(0.0), vec3f(1.0));
  let toned = clamp(vec3f(params.z) + (rgb - vec3f(params.z)) * params.y, vec3f(0.0), vec3f(1.0));
  return vec4f(toned, 1.0);
}
`;

const STRIDE_FLOATS = 12;

function parseColor(color: string | undefined): [number, number, number] {
  const m = color?.match(/^hsl\(([-\d.]+)\s+([-\d.]+)%\s+([-\d.]+)%\)$/);
  if (!m) return [1, 1, 1];
  return hslToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
}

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
    for (let i = 0; i < line.pts.length - 1; i++) {
      const avg = ((line.widths[i] + line.widths[i + 1]) / 2) * scale;
      if (avg <= 0.05) continue;
      const b = o * STRIDE_FLOATS;
      data[b] = line.pts[i].x * target.width;
      data[b + 1] = line.pts[i].y * target.height;
      data[b + 2] = line.pts[i + 1].x * target.width;
      data[b + 3] = line.pts[i + 1].y * target.height;
      data[b + 4] = avg / 2;
      data[b + 5] = avg / 2;
      data[b + 8] = cr;
      data[b + 9] = cg;
      data[b + 10] = cb;
      data[b + 11] = 1;
      o++;
    }
  }
  return { data, count };
}

export interface RenderRequest {
  lines: Line[];
  bg: { hue: number; lightness: number };
  post: PostConfig;
  target: Dims;
}

export class GpuRenderer {
  readonly device: GPUDevice;
  private readonly format: GPUTextureFormat;
  private readonly sampler: GPUSampler;
  private readonly linePipeline: GPURenderPipeline;
  private readonly compPipeline: GPURenderPipeline;
  private readonly brightPipeline: GPURenderPipeline;
  private readonly blurPipeline: GPURenderPipeline;
  private readonly finalRgba: GPURenderPipeline;
  private readonly finalCanvas: GPURenderPipeline;

  private constructor(
    device: GPUDevice,
    format: GPUTextureFormat,
    sampler: GPUSampler,
    linePipeline: GPURenderPipeline,
    compPipeline: GPURenderPipeline,
    brightPipeline: GPURenderPipeline,
    blurPipeline: GPURenderPipeline,
    finalRgba: GPURenderPipeline,
    finalCanvas: GPURenderPipeline,
  ) {
    this.device = device;
    this.format = format;
    this.sampler = sampler;
    this.linePipeline = linePipeline;
    this.compPipeline = compPipeline;
    this.brightPipeline = brightPipeline;
    this.blurPipeline = blurPipeline;
    this.finalRgba = finalRgba;
    this.finalCanvas = finalCanvas;
  }

  static async create(): Promise<GpuRenderer> {
    if (!navigator.gpu) throw new Error("WebGPU unavailable");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no GPU adapter");
    const device = await adapter.requestDevice();
    device.addEventListener("uncapturederror", (e) => console.error("[spike] WebGPU error:", e));

    const lineModule = device.createShaderModule({ code: LINE_WGSL });
    const compModule = device.createShaderModule({ code: COMPOSITE_WGSL });
    const brightModule = device.createShaderModule({ code: BRIGHT_WGSL });
    const blurModule = device.createShaderModule({ code: BLUR_WGSL });
    const finalModule = device.createShaderModule({ code: FINAL_WGSL });

    const linePipeline = device.createRenderPipeline({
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
    const format = navigator.gpu.getPreferredCanvasFormat();
    return new GpuRenderer(
      device,
      format,
      device.createSampler({ magFilter: "linear", minFilter: "linear" }),
      linePipeline,
      mkFs(compModule, "rgba8unorm"),
      mkFs(brightModule, "rgba8unorm"),
      mkFs(blurModule, "rgba8unorm"),
      mkFs(finalModule, "rgba8unorm"),
      mkFs(finalModule, format),
    );
  }

  /** Render to a (canvas) texture mode. `done` resolves to GPU ms. */
  render(
    req: RenderRequest,
    mode: "canvas",
  ): { canvas: AnyCanvas; stats: RenderStats; done: Promise<number> };
  render(
    req: RenderRequest,
    mode: "texture",
  ): { texture: GPUTexture; stats: RenderStats; done: Promise<number> };
  render(
    req: RenderRequest,
    mode: "canvas" | "texture",
  ): { canvas?: AnyCanvas; texture?: GPUTexture; stats: RenderStats; done: Promise<number> } {
    const device = this.device;
    const { lines, bg, post, target } = req;
    const t0 = performance.now();

    const { data, count } = buildInstances(lines, target);
    const instanceBuffer = device.createBuffer({
      size: Math.max(data.byteLength, 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(instanceBuffer, 0, data);
    const paramBuf = () =>
      device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const dimsBuf = paramBuf();
    device.queue.writeBuffer(dimsBuf, 0, new Float32Array([target.width, target.height, 0, 0]));

    let canvas: AnyCanvas | undefined;
    let texture: GPUTexture | undefined;
    let finalView: GPUTextureView;
    let finalPipeline: GPURenderPipeline;
    if (mode === "canvas") {
      canvas =
        typeof document === "undefined"
          ? new OffscreenCanvas(target.width, target.height)
          : document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = (canvas as HTMLCanvasElement).getContext("webgpu") as GPUCanvasContext | null;
      if (!ctx) throw new Error("no webgpu context");
      ctx.configure({ device, format: this.format, alphaMode: "opaque" });
      finalView = ctx.getCurrentTexture().createView();
      finalPipeline = this.finalCanvas;
    } else {
      texture = device.createTexture({
        size: [target.width, target.height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      finalView = texture.createView();
      finalPipeline = this.finalRgba;
    }

    const mkTex = (w: number, h: number) =>
      device.createTexture({
        size: [w, h],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
    const fgTex = mkTex(target.width, target.height);
    const compTex = mkTex(target.width, target.height);
    const bw = Math.max(1, Math.round(target.width / 2));
    const bh = Math.max(1, Math.round(target.height / 2));
    const brightTex = mkTex(bw, bh);
    const blurATex = mkTex(bw, bh);
    const blurBTex = mkTex(bw, bh);

    const bind = (pipeline: GPURenderPipeline, entries: Record<number, GPUBindingResource>) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: Object.entries(entries).map(([k, resource]) => ({ binding: Number(k), resource })),
      });

    const bgBuf = paramBuf();
    device.queue.writeBuffer(
      bgBuf,
      0,
      new Float32Array([...hslToRgb(bg.hue, 30, bg.lightness), post.lineOpacity]),
    );
    const lineBind = bind(this.linePipeline, {
      0: { buffer: instanceBuffer },
      1: { buffer: dimsBuf },
    });
    const compBind = bind(this.compPipeline, { 0: fgTex.createView(), 1: { buffer: bgBuf } });
    const brightBuf = paramBuf();
    device.queue.writeBuffer(brightBuf, 0, new Float32Array([post.bloomThreshold, 0, 0, 0]));
    const brightBind = bind(this.brightPipeline, {
      0: this.sampler,
      1: compTex.createView(),
      2: { buffer: brightBuf },
    });
    const sigma = post.bloomRadius / 2;
    const blurBufH = paramBuf();
    const blurBufV = paramBuf();
    device.queue.writeBuffer(blurBufH, 0, new Float32Array([sigma, 1, 0, 0]));
    device.queue.writeBuffer(blurBufV, 0, new Float32Array([sigma, 0, 1, 0]));
    const blurHBind = bind(this.blurPipeline, {
      0: this.sampler,
      1: brightTex.createView(),
      2: { buffer: blurBufH },
    });
    const blurVBind = bind(this.blurPipeline, {
      0: this.sampler,
      1: blurATex.createView(),
      2: { buffer: blurBufV },
    });
    const finalBuf = paramBuf();
    device.queue.writeBuffer(
      finalBuf,
      0,
      new Float32Array([post.bloomIntensity, post.toneContrast, post.tonePivot, 0]),
    );
    const finalBind = bind(finalPipeline, {
      0: this.sampler,
      1: compTex.createView(),
      2: blurBTex.createView(),
      3: { buffer: finalBuf },
    });

    const t1 = performance.now();
    const enc = device.createCommandEncoder();
    // [view, pipeline, bindGroup, vertexCount, clearAlpha]
    const passes: Array<[GPUTextureView, GPURenderPipeline, GPUBindGroup | null, number, number]> =
      [
        [fgTex.createView(), this.linePipeline, lineBind, 0, 0],
        [compTex.createView(), this.compPipeline, compBind, 3, 1],
        [brightTex.createView(), this.brightPipeline, brightBind, 3, 1],
        [blurATex.createView(), this.blurPipeline, blurHBind, 3, 1],
        [blurBTex.createView(), this.blurPipeline, blurVBind, 3, 1],
        [finalView, finalPipeline, finalBind, 3, 1],
      ];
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

    return {
      canvas,
      texture,
      stats: { instances: count, cpuMs: t1 - t0, submitMs: t2 - t1, gpuMs: -1 },
      done,
    };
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
