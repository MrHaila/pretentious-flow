// PROTOTYPE — throwaway spike for wayfinder ticket
// .scratch/render-perf/issues/03-prototype-gpu-post.md
// Full GPU pipeline: lines (capsule-SDF) → bg×opacity composite → half-res
// bright-pass → separable Gaussian bloom → additive + tone curve. Mirrors
// background.ts + post.ts semantics. Main-thread only (Worker is ticket 04).

import type { Line } from "../lib/types";
import type { Dims, PostConfig } from "../pipeline/schemas";
import { hslToRgb, type GpuLineStats } from "./gpu-lines";

export interface GpuPostStats extends GpuLineStats {
  postIncluded: boolean;
}

export interface GpuFullResult {
  canvas: HTMLCanvasElement;
  stats: GpuPostStats;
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

// composite: out = bg*(1 − a·fgA) + fg.rgb·a  (fg = premultiplied lines)
const COMPOSITE_WGSL = /* wgsl */ `
@group(0) @binding(0) var fgTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: vec4f; // rgb = bg color, a = lineOpacity

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let fg = textureLoad(fgTex, vec2i(pos.xy), 0);
  let a = fg.a * params.a;
  return vec4f(fg.rgb * params.a + params.rgb * (1.0 - a), 1.0);
}
`;

// half-res bright pass: bilinear downsample + hard luma threshold
const BRIGHT_WGSL = /* wgsl */ `
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var compTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: vec2f; // x = threshold

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy + vec2f(0.5)) / vec2f(textureDimensions(compTex));
  let c = textureSampleLevel(compTex, samp, uv, 0.0).rgb;
  let l = dot(c, vec3f(0.3, 0.59, 0.11));
  let k = select(0.0, 1.0, l > params.x);
  return vec4f(c * k, 1.0);
}
`;

// separable Gaussian, sigma & direction via uniforms
const BLUR_WGSL = /* wgsl */ `
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: vec4f; // x = sigma (px), y/z = dir, w unused

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(srcTex));
  let uv = (pos.xy + vec2f(0.5)) / dims;
  let dir = normalize(select(vec2f(1.0, 0.0), vec2f(params.y, params.z), abs(params.y) + abs(params.z) > 0.0)) / dims;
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

// final: comp + bloom×intensity, then contrast-around-pivot tone
const FINAL_WGSL = /* wgsl */ `
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var compTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var<uniform> params: vec4f; // x = intensity, y = contrast, z = pivot

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}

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

export async function renderFullGpu(
  lines: Line[],
  cfg: { hue: number; lightness: number },
  post: PostConfig,
  target: Dims,
): Promise<GpuFullResult> {
  if (!navigator.gpu) throw new Error("WebGPU unavailable");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("no GPU adapter");
  const device = await adapter.requestDevice();
  device.addEventListener("uncapturederror", (e) => console.error("[spike] WebGPU error:", e));

  const t0 = performance.now();

  const scale = target.width / 5120;
  const colors = lines.map((l) => parseColor(l.color));
  let instances = 0;
  for (const line of lines) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      if (((line.widths[i] + line.widths[i + 1]) / 2) * scale > 0.05) instances++;
    }
  }
  const data = new Float32Array(instances * STRIDE_FLOATS);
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

  const instanceBuffer = device.createBuffer({
    size: Math.max(data.byteLength, 16),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(instanceBuffer, 0, data);
  const dimsBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(dimsBuf, 0, new Float32Array([target.width, target.height, 0, 0]));
  const bgBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(
    bgBuf,
    0,
    new Float32Array([...hslToRgb(cfg.hue, 30, cfg.lightness), post.lineOpacity]),
  );

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("webgpu");
  if (!ctx) throw new Error("no webgpu context");
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: "opaque" });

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
  const mkFsPipeline = (module: GPUShaderModule) =>
    device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
      primitive: { topology: "triangle-list" },
    });
  const compPipeline = mkFsPipeline(compModule);
  const brightPipeline = mkFsPipeline(brightModule);
  const blurPipeline = mkFsPipeline(blurModule);
  const outPipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module: finalModule, entryPoint: "vs" },
    fragment: { module: finalModule, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });

  const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const lineBind = device.createBindGroup({
    layout: linePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: instanceBuffer } },
      { binding: 1, resource: { buffer: dimsBuf } },
    ],
  });
  const compBind = device.createBindGroup({
    layout: compPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: fgTex.createView() },
      { binding: 1, resource: { buffer: bgBuf } },
    ],
  });
  const brightBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const brightBind = device.createBindGroup({
    layout: brightPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: compTex.createView() },
      { binding: 2, resource: { buffer: brightBuf } },
    ],
  });
  const mkParamBuf = () =>
    device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blurBufH = mkParamBuf();
  const blurBufV = mkParamBuf();
  const finalBuf = mkParamBuf();

  const t1 = performance.now();
  const enc = device.createCommandEncoder();

  // 1. lines (premultiplied) → fgTex
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: fgTex.createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(linePipeline);
    pass.setBindGroup(0, lineBind);
    pass.draw(4, instances, 0, 0);
    pass.end();
  }
  // 2. bg×opacity composite → compTex
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: compTex.createView(),
          loadOp: "clear",
          storeOp: "store",
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(compPipeline);
    pass.setBindGroup(0, compBind);
    pass.draw(3);
    pass.end();
  }
  // 3. half-res bright pass (downsample + hard threshold)
  device.queue.writeBuffer(brightBuf, 0, new Float32Array([post.bloomThreshold, 0, 0, 0]));
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: brightTex.createView(),
          loadOp: "clear",
          storeOp: "store",
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(brightPipeline);
    pass.setBindGroup(0, brightBind);
    pass.draw(3);
    pass.end();
  }
  // 4. separable Gaussian blur (σ = bloomRadius/2 in half-res px): H then V
  const sigma = post.bloomRadius / 2;
  const mkBlurBind = (view: GPUTextureView, buf: GPUBuffer, dx: number, dy: number) => {
    device.queue.writeBuffer(buf, 0, new Float32Array([sigma, dx, dy, 0]));
    return device.createBindGroup({
      layout: blurPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: sampler },
        { binding: 1, resource: view },
        { binding: 2, resource: { buffer: buf } },
      ],
    });
  };
  const blurH = mkBlurBind(brightTex.createView(), blurBufH, 1, 0);
  const blurV = mkBlurBind(blurATex.createView(), blurBufV, 0, 1);
  for (const [view, bind] of [
    [blurATex.createView(), blurH],
    [blurBTex.createView(), blurV],
  ] as const) {
    const pass = enc.beginRenderPass({
      colorAttachments: [
        { view, loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } },
      ],
    });
    pass.setPipeline(blurPipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
  }
  // 5. final: comp + bloom×intensity + tone → canvas
  const outBind = device.createBindGroup({
    layout: outPipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: compTex.createView() },
      { binding: 2, resource: blurBTex.createView() },
      { binding: 3, resource: { buffer: finalBuf } },
    ],
  });
  device.queue.writeBuffer(
    finalBuf,
    0,
    new Float32Array([post.bloomIntensity, post.toneContrast, post.tonePivot, 0]),
  );
  {
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.getCurrentTexture().createView(),
          loadOp: "clear",
          storeOp: "store",
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(outPipeline);
    pass.setBindGroup(0, outBind);
    pass.draw(3);
    pass.end();
  }
  device.queue.submit([enc.finish()]);

  const t2 = performance.now();
  await device.queue.onSubmittedWorkDone();
  const t3 = performance.now();

  return {
    canvas,
    stats: { instances, cpuMs: t1 - t0, submitMs: t2 - t1, gpuMs: t3 - t2, postIncluded: true },
  };
}
