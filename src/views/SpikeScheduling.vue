<!-- PROTOTYPE — throwaway spike, wayfinder ticket
     .scratch/render-perf/issues/04-prototype-nonblocking-scheduling.md
     Worker + OffscreenCanvas render-once architecture vs today's main-thread
     synchronous render. Drag the slider: draft previews during drag, full
     render on commit. Measures input dispatch latency, commit→preview, and
     proves no rAF loop runs after render. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { PipelineCache, runPipeline } from "../pipeline/run";
import { PREVIEW_DIMS, type Config } from "../pipeline/schemas";
import { getSnapshot } from "../snapshots/api";

const DRAFT_DIMS = { width: 512, height: 288 };

const status = ref("loading…");
const error = ref<string | null>(null);
const mode = ref<"worker" | "main">("worker");
const opacity = ref(0.7);
const dragStats = ref<{ n: number; p95: number; max: number; maxGap: number } | null>(null);
const commitMs = ref<number | null>(null);
const exportInfo = ref<string | null>(null);
const lastStats = ref<string | null>(null);

const canvasRef = ref<HTMLCanvasElement | null>(null);

let config: Config | null = null;
let worker: Worker | null = null;
let version = 0;
let inFlight = false;
let pending: { v: number; cfg: Config } | null = null;
let commitAt = 0;
let commitVersion = -1;
let delays: number[] = [];
let lastInputAt = 0;
let gaps: number[] = [];
let mainCache = new PipelineCache();

function display(bitmap: ImageBitmap): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
  }
  const ctx = canvas.getContext("bitmaprenderer");
  ctx?.transferFromImageBitmap(bitmap);
}

function onWorkerMessage(e: MessageEvent): void {
  const msg = e.data as Record<string, unknown>;
  if (msg.type === "frame") {
    const v = msg.version as number;
    if (status.value.startsWith("worker") || status.value === "loading…")
      status.value = "live — static bitmap held";
    if (v < version) return; // stale draft
    display(msg.bitmap as ImageBitmap);
    const stats = msg.stats as Record<string, number>;
    lastStats.value = `cpu ${stats.cpuMs?.toFixed(1)} + submit ${stats.submitMs?.toFixed(1)} + gpu ${stats.gpuMs?.toFixed(1)} ms @ ${JSON.stringify(msg.dims)}`;
    if (v === commitVersion) {
      commitMs.value = performance.now() - commitAt;
      commitVersion = -1;
    }
    inFlight = false;
    if (pending) {
      const p = pending;
      pending = null;
      sendDraft(p.cfg);
    }
  } else if (msg.type === "exported") {
    const x = msg as { renderMs: number; readMs: number; bytes: number; gpuMs: number; blob: Blob };
    exportInfo.value = `render ${x.renderMs.toFixed(0)} ms (gpu ${x.gpuMs.toFixed(1)}) + readback ${x.readMs.toFixed(0)} ms + encode → PNG ${(x.bytes / 1024 / 1024).toFixed(1)} MB`;
    const url = URL.createObjectURL(x.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "spike-export.png";
    a.click();
    URL.revokeObjectURL(url);
  } else if (msg.type === "error") {
    error.value = String(msg.error);
  }
}

function sendRender(cfg: Config, dims: { width: number; height: number }): void {
  version++;
  inFlight = true;
  worker?.postMessage({ type: "render", version, config: cfg, dims });
}

function sendDraft(cfg: Config): void {
  if (inFlight) {
    pending = { v: version, cfg };
    return;
  }
  sendRender(cfg, DRAFT_DIMS);
}

function currentConfig(): Config | null {
  if (!config) return null;
  return { ...config, post: { ...config.post, lineOpacity: opacity.value } };
}

function onInput(e: Event): void {
  const now = performance.now();
  delays.push(now - e.timeStamp);
  if (lastInputAt) gaps.push(now - lastInputAt);
  lastInputAt = now;
  const cfg = currentConfig();
  if (!cfg) return;
  if (mode.value === "worker") {
    sendDraft(cfg);
  } else {
    // today's architecture: synchronous full-preview render on the main thread
    const run = runPipeline(cfg, PREVIEW_DIMS, mainCache);
    void createImageBitmap(run.intermediates.image).then((bmp) => {
      display(bmp);
      return undefined;
    });
  }
}

function onChange(): void {
  const cfg = currentConfig();
  if (!cfg) return;
  // summarize the drag
  delays.sort((a, b) => a - b);
  gaps.sort((a, b) => a - b);
  dragStats.value = {
    n: delays.length,
    p95: delays[Math.min(delays.length - 1, Math.floor(delays.length * 0.95))] ?? 0,
    max: delays[delays.length - 1] ?? 0,
    maxGap: gaps[gaps.length - 1] ?? 0,
  };
  delays = [];
  gaps = [];
  lastInputAt = 0;
  if (mode.value === "worker") {
    commitAt = performance.now();
    commitVersion = version + 1;
    pending = null;
    sendRender(cfg, PREVIEW_DIMS);
  } else {
    const t0 = performance.now();
    const run = runPipeline(cfg, PREVIEW_DIMS, mainCache);
    void createImageBitmap(run.intermediates.image).then((bmp) => {
      display(bmp);
      commitMs.value = performance.now() - t0;
      return undefined;
    });
  }
}

function onExport(): void {
  const cfg = currentConfig();
  if (!cfg || !worker) return;
  exportInfo.value = "encoding…";
  version++;
  worker.postMessage({ type: "export", version, config: cfg });
}

function resetMainCache(): void {
  mainCache = new PipelineCache();
}

onMounted(async () => {
  if (!navigator.gpu) error.value = "navigator.gpu missing — WebGPU unavailable";
  try {
    const snapshot = await getSnapshot("first-light");
    config = snapshot.config;
    opacity.value = snapshot.config.post.lineOpacity;
  } catch (e) {
    error.value = String(e);
    status.value = "failed to load snapshot";
    return;
  }
  worker = new Worker(new URL("../spike/render-worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", onWorkerMessage);
  status.value = "worker booting (shader compile)…";
  const cfg = currentConfig();
  if (cfg) sendRender(cfg, PREVIEW_DIMS);
});

onBeforeUnmount(() => {
  worker?.terminate();
});
</script>

<template>
  <div class="spike">
    <header>
      <h1>SPIKE: non-blocking scheduling (throwaway)</h1>
      <p>
        status: {{ status }}
        <span v-if="error" class="err">{{ error }}</span>
      </p>
      <div class="row">
        <label
          ><input type="radio" value="worker" v-model="mode" /> worker GPU (draft→commit)</label
        >
        <label
          ><input type="radio" value="main" v-model="mode" @change="resetMainCache" /> main-thread
          Canvas2D (today)</label
        >
      </div>
      <div class="row">
        <label>
          lineOpacity {{ opacity.toFixed(2) }}
          <input
            v-model.number="opacity"
            type="range"
            min="0.1"
            max="1"
            step="0.01"
            @input="onInput"
            @change="onChange"
          />
        </label>
        <button @click="onExport">export PNG (worker)</button>
      </div>
      <p v-if="dragStats">
        drag: {{ dragStats.n }} inputs, dispatch p95 {{ dragStats.p95.toFixed(1) }} ms / max
        {{ dragStats.max.toFixed(1) }} ms, max gap {{ dragStats.maxGap.toFixed(1) }} ms
      </p>
      <p>
        commit→full preview: <b>{{ commitMs === null ? "—" : commitMs.toFixed(0) + " ms" }}</b>
      </p>
      <p v-if="lastStats">last GPU render: {{ lastStats }}</p>
      <p v-if="exportInfo">export: {{ exportInfo }}</p>
      <p class="note">
        no rAF anywhere in the render path — page holds a static transferred bitmap after render
      </p>
    </header>
    <div class="viewport">
      <canvas ref="canvasRef"></canvas>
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
.row {
  display: flex;
  gap: 24px;
  align-items: center;
  margin: 4px 0;
}
.err {
  color: #f66;
}
.note {
  color: #888;
}
.viewport {
  flex: 1;
  overflow: hidden;
  background: #111;
  display: flex;
  align-items: center;
  justify-content: center;
}
.viewport canvas {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
input[type="range"] {
  width: 300px;
}
</style>
