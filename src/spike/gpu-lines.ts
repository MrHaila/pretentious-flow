// PROTOTYPE — throwaway spike for wayfinder ticket
// .scratch/render-perf/issues/02-prototype-gpu-lines.md
// WebGPU stroke renderer: one instanced draw of per-segment capsule quads +
// per-fragment tapered-capsule coverage (analytic AA), then a fullscreen
// background×opacity composite pass. Mirrors background.ts semantics.
// Main-thread only on purpose — Worker/OffscreenCanvas is ticket 04.

import type { Line } from "../lib/types";
import type { Dims } from "../pipeline/schemas";

export interface GpuLineStats {
  instances: number;
  cpuMs: number; // buffer + pipeline build
  submitMs: number; // encode + submit
  gpuMs: number; // submit → onSubmittedWorkDone
}

export interface GpuRenderResult {
  canvas: HTMLCanvasElement;
  stats: GpuLineStats;
}

export interface GpuRenderOptions {
  /** false: per-segment averaged width (geometry-identical to Canvas2D). */
  trueTaper: boolean;
}

/** hsl(h s% l%) → 0–1 rgb. */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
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
  // y-flip so the texture is stored top-down, matching textureLoad's
  // framebuffer-coordinate convention in the composite pass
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
  // tapered capsule coverage: clamped-t closest point − mixed radius gives the
  // exact capsule boundary (round caps from the clamp); 1px analytic AA window
  let ba = in.p1 - in.p0;
  let l2 = max(dot(ba, ba), 1e-9);
  let t = clamp(dot(in.px - in.p0, ba) / l2, 0.0, 1.0);
  let d = distance(in.px, in.p0 + ba * t) - mix(in.rr.x, in.rr.y, t);
  let cov = clamp(0.5 - d, 0.0, 1.0);
  return vec4f(in.color.rgb * cov, cov); // premultiplied
}
`;

const COMPOSITE_WGSL = /* wgsl */ `
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: vec4f; // rgb = bg color, a = lineOpacity

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(3.0, 1.0), vec2f(-1.0, 1.0));
  let c = corners[vi];
  return vec4f(c, 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let fg = textureLoad(tex, vec2i(pos.xy), 0); // premultiplied line raster
  let a = fg.a * params.a;
  return vec4f(fg.rgb * params.a + params.rgb * (1.0 - a), 1.0);
}
`;

const STRIDE_FLOATS = 12; // p0(2) p1(2) r0 r1 pad(2 — vec4f color aligns to 16B) color(4)

function parseColor(color: string | undefined): [number, number, number] {
  const m = color?.match(/^hsl\(([-\d.]+)\s+([-\d.]+)%\s+([-\d.]+)%\)$/);
  if (!m) return [1, 1, 1];
  return hslToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
}

export async function renderLinesGpu(
  lines: Line[],
  cfg: { hue: number; lightness: number },
  lineOpacity: number,
  target: Dims,
  opts: GpuRenderOptions,
): Promise<GpuRenderResult> {
  if (!navigator.gpu) throw new Error("WebGPU unavailable");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("no GPU adapter");
  const device = await adapter.requestDevice();
  device.addEventListener("uncapturederror", (e) => console.error("[spike] WebGPU error:", e));

  const t0 = performance.now();

  // Build instance buffer (px coords, radii = half widths scaled to target)
  const scale = target.width / 5120;
  const colors = lines.map((l) => parseColor(l.color));
  let instances = 0;
  for (const line of lines) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      const w0 = line.widths[i] * scale;
      const w1 = line.widths[i + 1] * scale;
      const avg = (w0 + w1) / 2;
      const keep = opts.trueTaper ? Math.min(w0, w1) > 0.05 : avg > 0.05;
      if (keep) instances++;
    }
  }
  const data = new Float32Array(instances * STRIDE_FLOATS);
  let o = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const [cr, cg, cb] = colors[li];
    for (let i = 0; i < line.pts.length - 1; i++) {
      const w0 = line.widths[i] * scale;
      const w1 = line.widths[i + 1] * scale;
      const avg = (w0 + w1) / 2;
      const keep = opts.trueTaper ? Math.min(w0, w1) > 0.05 : avg > 0.05;
      if (!keep) continue;
      const b = o * STRIDE_FLOATS;
      data[b] = line.pts[i].x * target.width;
      data[b + 1] = line.pts[i].y * target.height;
      data[b + 2] = line.pts[i + 1].x * target.width;
      data[b + 3] = line.pts[i + 1].y * target.height;
      data[b + 4] = (opts.trueTaper ? w0 : avg) / 2;
      data[b + 5] = (opts.trueTaper ? w1 : avg) / 2;
      // b+6, b+7: alignment padding for vec4f color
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

  const paramsBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(
    paramsBuf,
    0,
    new Float32Array([...hslToRgb(cfg.hue, 30, cfg.lightness), lineOpacity]),
  );

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("webgpu");
  if (!ctx) throw new Error("no webgpu context");
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: "opaque" });

  const fgTex = device.createTexture({
    size: [target.width, target.height],
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
  });

  const lineModule = device.createShaderModule({ code: LINE_WGSL });
  const compositeModule = device.createShaderModule({ code: COMPOSITE_WGSL });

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
  const compositePipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module: compositeModule, entryPoint: "vs" },
    fragment: { module: compositeModule, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });

  const lineBind = device.createBindGroup({
    layout: linePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: instanceBuffer } },
      { binding: 1, resource: { buffer: dimsBuf } },
    ],
  });
  const compositeBind = device.createBindGroup({
    layout: compositePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: fgTex.createView() },
      { binding: 1, resource: { buffer: paramsBuf } },
    ],
  });

  const t1 = performance.now();

  const enc = device.createCommandEncoder();
  const pass1 = enc.beginRenderPass({
    colorAttachments: [
      {
        view: fgTex.createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
      },
    ],
  });
  pass1.setPipeline(linePipeline);
  pass1.setBindGroup(0, lineBind);
  pass1.draw(4, instances, 0, 0);
  pass1.end();
  const pass2 = enc.beginRenderPass({
    colorAttachments: [
      {
        view: ctx.getCurrentTexture().createView(),
        loadOp: "clear",
        storeOp: "store",
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
      },
    ],
  });
  pass2.setPipeline(compositePipeline);
  pass2.setBindGroup(0, compositeBind);
  pass2.draw(3);
  pass2.end();
  device.queue.submit([enc.finish()]);

  const t2 = performance.now();
  await device.queue.onSubmittedWorkDone();
  const t3 = performance.now();

  return {
    canvas,
    stats: { instances, cpuMs: t1 - t0, submitMs: t2 - t1, gpuMs: t3 - t2 },
  };
}
