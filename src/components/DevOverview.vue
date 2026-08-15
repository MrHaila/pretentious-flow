<script setup lang="ts">
import { onMounted, ref } from "vue";
import { drawLines } from "../pipeline/inspect";
import type { Intermediates } from "../pipeline/run";

const props = defineProps<{ intermediates: Intermediates }>();

const W = 480;
const H = 270;

const fieldRef = ref<HTMLCanvasElement | null>(null);
const pointsRef = ref<HTMLCanvasElement | null>(null);
const linesRef = ref<HTMLCanvasElement | null>(null);
const maskedRef = ref<HTMLCanvasElement | null>(null);
const coloredRef = ref<HTMLCanvasElement | null>(null);
const rasterRef = ref<HTMLCanvasElement | null>(null);
const imageRef = ref<HTMLCanvasElement | null>(null);

const panels = [
  { label: "1 · Flow Field", canvas: fieldRef },
  { label: "2 · Seed Points", canvas: pointsRef },
  { label: "3 · Path Tracing", canvas: linesRef },
  { label: "4 · Mask", canvas: maskedRef },
  { label: "5 · Coloring", canvas: coloredRef },
  { label: "6 · Rasterize", canvas: rasterRef },
  { label: "7 · Post → Image", canvas: imageRef },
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
  const draws: [HTMLCanvasElement | null, (ctx: CanvasRenderingContext2D) => void][] = [
    [fieldRef.value, drawField],
    [pointsRef.value, drawPoints],
    [
      linesRef.value,
      (ctx) => drawLines(ctx, props.intermediates.lines, dims, { color: "#ffffff", opacity: 0.6 }),
    ],
    [
      maskedRef.value,
      (ctx) =>
        drawLines(ctx, props.intermediates.maskedLines, dims, { color: "#ffffff", opacity: 0.6 }),
    ],
    [coloredRef.value, (ctx) => drawLines(ctx, props.intermediates.coloredLines, dims)],
    [rasterRef.value, (ctx) => ctx.drawImage(props.intermediates.raster, 0, 0, W, H)],
    [imageRef.value, (ctx) => ctx.drawImage(props.intermediates.image, 0, 0, W, H)],
  ];
  for (const [canvas, draw] of draws) {
    const ctx = canvas?.getContext("2d");
    if (ctx) draw(ctx);
  }
});
</script>

<template>
  <aside class="dev" data-testid="dev-overview">
    <div v-for="panel in panels" :key="panel.label" class="panel">
      <canvas :ref="panel.canvas" :width="W" :height="H" />
      <span class="label">{{ panel.label }}</span>
    </div>
  </aside>
</template>

<style scoped>
.dev {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid #26262e;
  overflow-y: auto;
  max-height: 45vh;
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
