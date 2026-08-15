<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { panBy, viewport, zoomAt } from "./viewport";

const props = defineProps<{
  draw: (ctx: CanvasRenderingContext2D) => void;
  nativeWidth: number;
  nativeHeight: number;
}>();

const paneRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const dragging = ref(false);

const canvasStyle = computed(() => ({
  width: `${viewport.zoom * 100}%`,
  transform: `translate(calc(-50% - ${viewport.panX * 100}%), calc(-50% - ${viewport.panY * 100}%))`,
}));

function redraw(): void {
  const ctx = canvasRef.value?.getContext("2d");
  if (ctx) props.draw(ctx);
}

watch(() => props.draw, redraw);

let observer: ResizeObserver | undefined;
let lastX = 0;
let lastY = 0;

function onPointerDown(e: PointerEvent): void {
  dragging.value = true;
  lastX = e.clientX;
  lastY = e.clientY;
  (e.target as Element).setPointerCapture(e.pointerId);
}

function onPointerMove(e: PointerEvent): void {
  if (!dragging.value || !paneRef.value) return;
  panBy(e.clientX - lastX, e.clientY - lastY, paneRef.value.clientWidth);
  lastX = e.clientX;
  lastY = e.clientY;
}

function onPointerUp(): void {
  dragging.value = false;
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  const pane = paneRef.value;
  if (!pane) return;
  const rect = pane.getBoundingClientRect();
  zoomAt(
    Math.exp(-e.deltaY * 0.0015),
    (e.clientX - rect.left) / rect.width,
    (e.clientY - rect.top) / rect.height,
  );
}

onMounted(() => {
  const pane = paneRef.value;
  if (pane) {
    observer = new ResizeObserver(() => {
      viewport.paneWidth = pane.clientWidth;
    });
    observer.observe(pane);
    pane.addEventListener("wheel", onWheel, { passive: false });
  }
  redraw();
});

onUnmounted(() => {
  observer?.disconnect();
  paneRef.value?.removeEventListener("wheel", onWheel);
});
</script>

<template>
  <div
    ref="paneRef"
    class="pane"
    :class="{ dragging }"
    data-testid="stage-pane"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <canvas
      ref="canvasRef"
      :width="props.nativeWidth"
      :height="props.nativeHeight"
      :style="canvasStyle"
    />
  </div>
</template>

<style scoped>
.pane {
  position: relative;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  background: #050507;
  border: 1px solid #2a2a32;
  border-radius: 6px;
  touch-action: none;
  cursor: grab;
}

.pane.dragging {
  cursor: grabbing;
}

.pane canvas {
  position: absolute;
  left: 50%;
  top: 50%;
  display: block;
  image-rendering: pixelated;
}
</style>
