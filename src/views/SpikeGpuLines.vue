<!-- PROTOTYPE — throwaway spike, wayfinder ticket
     .scratch/render-perf/issues/02-prototype-gpu-lines.md
     Side-by-side referee: Canvas2D backgroundStage vs WebGPU capsule-SDF
     renderer, both from the same real Snapshot's Lines at 5120×2880. -->
<script setup lang="ts">
import { onMounted, ref } from "vue";
import { renderLinesGpu, type GpuLineStats } from "../spike/gpu-lines";
import { renderFullGpu } from "../spike/gpu-post";
import { runGeometry } from "../pipeline/run";
import { backgroundStage } from "../pipeline/stages/background";
import { postStage } from "../pipeline/stages/post";
import { EXPORT_DIMS } from "../pipeline/schemas";
import { getSnapshot } from "../snapshots/api";
import { ctx2d, makeCanvas } from "../lib/canvas";

const status = ref("loading snapshot…");
const error = ref<string | null>(null);
const c2dMs = ref<number | null>(null);
const c2dWarmMs = ref<number | null>(null);
const gpuStats = ref<GpuLineStats | null>(null);
const lineCount = ref<number | null>(null);
const segCount = ref<number | null>(null);
const diffStats = ref<{ max: number; mean: number; over1: number } | null>(null);
const trueTaper = ref(false);
const withPost = ref(false);
const c2dPostMs = ref<number | null>(null);

const c2dSlot = ref<HTMLDivElement | null>(null);
const gpuSlot = ref<HTMLDivElement | null>(null);
const diffSlot = ref<HTMLDivElement | null>(null);
const zoomer = ref<HTMLDivElement | null>(null);

let coloredLines = [] as Awaited<ReturnType<typeof runGeometry>>["coloredLines"];
let snapshot: Awaited<ReturnType<typeof getSnapshot>> | null = null;
let scale = 0.18;
let panX = 0;
let panY = 0;

function applyTransform(): void {
  for (const slot of [c2dSlot.value, gpuSlot.value, diffSlot.value]) {
    const canvas = slot?.querySelector("canvas");
    if (canvas) canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.25 : 0.8;
  const newScale = Math.min(8, Math.max(0.05, scale * factor));
  const rect = zoomer.value?.getBoundingClientRect();
  if (rect) {
    // keep cursor-anchored point stable
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    panX = cx - ((cx - panX) / scale) * newScale;
    panY = cy - ((cy - panY) / scale) * newScale;
  }
  scale = newScale;
  applyTransform();
}

let dragging = false;
let lastX = 0;
let lastY = 0;

function onDown(e: MouseEvent): void {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
}

function onMove(e: MouseEvent): void {
  if (!dragging) return;
  panX += e.clientX - lastX;
  panY += e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  applyTransform();
}

function onUp(): void {
  dragging = false;
}

function mount(slot: HTMLDivElement | null, canvas: HTMLCanvasElement): void {
  if (!slot) return;
  slot.replaceChildren(canvas);
  canvas.style.transformOrigin = "0 0";
  canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
}

async function computeDiff(c2d: HTMLCanvasElement, gpu: HTMLCanvasElement): Promise<void> {
  const w = c2d.width;
  const h = c2d.height;
  // drawImage/webgpu-canvas readback is racy in Chrome (sometimes transparent);
  // toDataURL is reliable — decode it back into a 2D canvas
  const read = makeCanvas(w, h);
  const rc = ctx2d(read);
  const img = new Image();
  const loaded = new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("decode failed"));
  });
  img.src = gpu.toDataURL();
  await loaded;
  rc.drawImage(img, 0, 0);
  const a = ctx2d(c2d).getImageData(0, 0, w, h).data;
  const b = rc.getImageData(0, 0, w, h).data;
  const diffCanvas = makeCanvas(w, h);
  const dc = ctx2d(diffCanvas);
  const out = dc.createImageData(w, h);
  let max = 0;
  let sum = 0;
  let over1 = 0;
  const amplify = 10;
  for (let i = 0; i < a.length; i += 4) {
    const d0 = Math.abs(a[i] - b[i]);
    const d1 = Math.abs(a[i + 1] - b[i + 1]);
    const d2 = Math.abs(a[i + 2] - b[i + 2]);
    const m = Math.max(d0, d1, d2);
    if (m > max) max = m;
    sum += m;
    if (m > 1) over1++;
    out.data[i] = Math.min(255, d0 * amplify);
    out.data[i + 1] = Math.min(255, d1 * amplify);
    out.data[i + 2] = Math.min(255, d2 * amplify);
    out.data[i + 3] = 255;
  }
  dc.putImageData(out, 0, 0);
  mount(diffSlot.value, diffCanvas);
  diffStats.value = {
    max,
    mean: sum / (a.length / 4),
    over1: over1 / (a.length / 4),
  };
}

async function renderBoth(): Promise<void> {
  if (!snapshot) return;
  error.value = null;
  status.value = "running geometry…";
  await new Promise((r) => setTimeout(r, 0));
  const geo = runGeometry(snapshot.config);
  coloredLines = geo.coloredLines;
  lineCount.value = coloredLines.length;
  segCount.value = coloredLines.reduce((n, l) => n + l.pts.length - 1, 0);

  status.value = "rendering Canvas2D…";
  await new Promise((r) => setTimeout(r, 0));
  const c2 = performance.now();
  let c2dCanvas = backgroundStage(
    coloredLines,
    snapshot.config.background,
    snapshot.config.post.lineOpacity,
    EXPORT_DIMS,
  );
  if (withPost.value) {
    const cp = performance.now();
    c2dCanvas = postStage(c2dCanvas, snapshot.config.post, EXPORT_DIMS);
    c2dPostMs.value = performance.now() - cp;
  } else {
    c2dPostMs.value = null;
    const c3 = performance.now();
    c2dCanvas = backgroundStage(
      coloredLines,
      snapshot.config.background,
      snapshot.config.post.lineOpacity,
      EXPORT_DIMS,
    );
    c2dWarmMs.value = performance.now() - c3;
  }
  c2dMs.value = performance.now() - c2;
  mount(c2dSlot.value, c2dCanvas);

  status.value = "rendering WebGPU…";
  await new Promise((r) => setTimeout(r, 0));
  try {
    const gpu = withPost.value
      ? await renderFullGpu(
          coloredLines,
          snapshot.config.background,
          snapshot.config.post,
          EXPORT_DIMS,
        )
      : await renderLinesGpu(
          coloredLines,
          snapshot.config.background,
          snapshot.config.post.lineOpacity,
          EXPORT_DIMS,
          { trueTaper: trueTaper.value },
        );
    gpuStats.value = gpu.stats;
    mount(gpuSlot.value, gpu.canvas);
    status.value = "diffing…";
    await new Promise((r) => setTimeout(r, 0));
    await computeDiff(c2dCanvas, gpu.canvas);
    status.value = "done";
  } catch (e) {
    error.value = String(e);
    status.value = "GPU failed";
  }
}

async function rerender(): Promise<void> {
  // reuse geometry? spike: just re-run everything
  await renderBoth();
}

onMounted(async () => {
  if (!navigator.gpu) {
    error.value = "navigator.gpu missing — WebGPU unavailable in this browser";
  }
  try {
    snapshot = await getSnapshot("first-light");
  } catch (e) {
    error.value = String(e);
    status.value = "failed to load snapshot";
    return;
  }
  await renderBoth();
});
</script>

<template>
  <div class="spike">
    <header>
      <h1>SPIKE: GPU line renderer (throwaway)</h1>
      <p>
        status: {{ status }}
        <span v-if="error" class="err">{{ error }}</span>
      </p>
      <p v-if="lineCount">{{ lineCount }} lines, {{ segCount }} segments @ {{ 5120 }}×{{ 2880 }}</p>
      <table v-if="gpuStats">
        <tr>
          <th></th>
          <th>Canvas2D</th>
          <th>WebGPU</th>
        </tr>
        <tr>
          <td>ms (cold / warm)</td>
          <td>{{ c2dMs?.toFixed(1) }} / {{ c2dWarmMs?.toFixed(1) }}</td>
          <td>
            cpu {{ gpuStats.cpuMs.toFixed(1) }} + submit {{ gpuStats.submitMs.toFixed(1) }} + gpu
            {{ gpuStats.gpuMs.toFixed(1) }}
          </td>
        </tr>
        <tr v-if="c2dPostMs !== null">
          <td>c2d post ms</td>
          <td>{{ c2dPostMs?.toFixed(1) }}</td>
          <td>(included in gpu total)</td>
        </tr>
        <tr>
          <td>instances</td>
          <td>n/a</td>
          <td>{{ gpuStats.instances }}</td>
        </tr>
      </table>
      <p v-if="diffStats">
        diff (max channel Δ): max {{ diffStats.max }}/255, mean {{ diffStats.mean.toFixed(4) }},
        pixels &gt;1/255: {{ (diffStats.over1 * 100).toFixed(2) }}%
      </p>
      <label>
        <input v-model="trueTaper" type="checkbox" />
        true taper (endpoint widths; unchecked = per-segment average, geometry-identical to
        Canvas2D)
      </label>
      <label>
        <input v-model="withPost" type="checkbox" />
        with Post (bloom + tone — full pipeline comparison)
      </label>
      <button @click="rerender">re-render</button>
    </header>
    <div
      ref="zoomer"
      class="zoomer"
      @wheel.prevent="onWheel"
      @mousedown="onDown"
      @mousemove="onMove"
      @mouseup="onUp"
      @mouseleave="onUp"
    >
      <div class="pane">
        <h2>Canvas2D (today{{ withPost ? ", bg+post" : "" }})</h2>
        <div ref="c2dSlot" class="canvasSlot"></div>
      </div>
      <div class="pane">
        <h2>WebGPU {{ withPost ? "full pipeline" : "capsule-SDF" }}</h2>
        <div ref="gpuSlot" class="canvasSlot"></div>
      </div>
      <div class="pane">
        <h2>diff ×10</h2>
        <div ref="diffSlot" class="canvasSlot"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.spike {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
header {
  padding: 8px 16px;
  font-size: 13px;
  border-bottom: 1px solid #444;
}
.err {
  color: #f66;
}
table td,
table th {
  padding: 0 12px 0 0;
  text-align: left;
}
.zoomer {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
  cursor: grab;
}
.pane {
  flex: 1;
  overflow: hidden;
  border-right: 1px solid #444;
  position: relative;
}
.pane h2 {
  position: absolute;
  top: 4px;
  left: 8px;
  z-index: 1;
  font-size: 12px;
  margin: 0;
  pointer-events: none;
  background: rgba(0, 0, 0, 0.5);
  padding: 2px 6px;
}
.canvasSlot canvas {
  display: block;
  transform-origin: 0 0;
}
</style>
