<script setup lang="ts">
import { onMounted } from "vue";
import { drawLines } from "../pipeline/inspect";
import type { Intermediates } from "../pipeline/run";

const props = defineProps<{ intermediates: Intermediates }>();
const emit = defineEmits<{ close: [] }>();

const W = 480;
const H = 270;

const canvasEls: (HTMLCanvasElement | null)[] = [];

const panels = [
  "1 · Flow Field",
  "2 · Seed Points",
  "3 · Path Tracing",
  "4 · Mask",
  "5 · Coloring",
  "6 · Rasterize",
  "7 · Post → Image",
];

function fillBg(ctx: CanvasRenderingContext2D, color = "#050507"): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
}

function drawField(ctx: CanvasRenderingContext2D): void {
  fillBg(ctx);
  const step = 20;
  ctx.strokeStyle = "rgba(140,160,190,0.55)";
  ctx.fillStyle = "rgba(140,160,190,0.55)";
  ctx.lineWidth = 1;
  for (let px = step / 2; px < W; px += step) {
    for (let py = step / 2; py < H; py += step) {
      const a = props.intermediates.field(px / W, py / H);
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const l = step * 0.42;
      ctx.beginPath();
      ctx.moveTo(px - dx * l, py - dy * l);
      ctx.lineTo(px + dx * l, py + dy * l);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px + dx * l, py + dy * l, 1.2, 0, 7);
      ctx.fill();
    }
  }
}

function drawPoints(ctx: CanvasRenderingContext2D): void {
  fillBg(ctx);
  ctx.fillStyle = "#5af";
  for (const p of props.intermediates.seedPoints) {
    ctx.beginPath();
    ctx.arc(p.x * W, p.y * H, 1.2, 0, 7);
    ctx.fill();
  }
}

onMounted(() => {
  const dims = { width: W, height: H };
  const draws: ((ctx: CanvasRenderingContext2D) => void)[] = [
    drawField,
    drawPoints,
    (ctx) => drawLines(ctx, props.intermediates.lines, dims, { color: "#ffffff", opacity: 0.6 }),
    (ctx) =>
      drawLines(ctx, props.intermediates.maskedLines, dims, { color: "#ffffff", opacity: 0.6 }),
    (ctx) => drawLines(ctx, props.intermediates.coloredLines, dims),
    (ctx) => ctx.drawImage(props.intermediates.raster, 0, 0, W, H),
    (ctx) => ctx.drawImage(props.intermediates.image, 0, 0, W, H),
  ];
  canvasEls.forEach((canvas, i) => {
    const ctx = canvas?.getContext("2d");
    if (ctx) draws[i](ctx);
  });
});
</script>

<template>
  <aside class="dev" data-testid="dev-overview">
    <header class="dev-bar">
      <span>Developer overview — every Stage + its Intermediates</span>
      <button data-testid="dev-close" @click="emit('close')">close ✕</button>
    </header>
    <div class="grid">
      <div v-for="(label, i) in panels" :key="label" class="panel">
        <canvas
          :ref="(el) => void (canvasEls[i] = el as HTMLCanvasElement | null)"
          :width="W"
          :height="H"
        />
        <span class="label">{{ label }}</span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.dev {
  position: fixed;
  inset: 0;
  z-index: 10;
  background: #101014;
  display: flex;
  flex-direction: column;
}

.dev-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  border-bottom: 1px solid #26262e;
  color: #8bf;
}

.grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
  padding: 16px 20px;
  overflow-y: auto;
  align-content: start;
}

.panel {
  display: flex;
  flex-direction: column;
}

.panel canvas {
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 1px solid #2a2a32;
  border-radius: 4px;
  background: #050507;
}

.label {
  color: #888;
  font-size: 11px;
  margin-top: 4px;
}
</style>
