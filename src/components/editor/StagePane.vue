<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { Pt } from "../../lib/types";
import { panBy, paneToField, viewport } from "./viewport";

/**
 * Optional pane-local interaction (Re-flow attractor dragging): `onDown`
 * receives the press in field coords and claims it by returning true, after
 * which moves/ups route to the interaction instead of viewport panning.
 */
export interface PaneInteraction {
  onDown(field: Pt): boolean;
  onMove(field: Pt): void;
  onUp(): void;
}

const props = defineProps<{
  draw: (ctx: CanvasRenderingContext2D) => void;
  nativeWidth: number;
  nativeHeight: number;
  interaction?: PaneInteraction;
}>();

const paneRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const dragging = ref(false);
const interacting = ref(false);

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

function field(e: PointerEvent): Pt {
  return paneToField(e.clientX, e.clientY, paneRef.value!);
}

function onPointerDown(e: PointerEvent): void {
  (e.target as Element).setPointerCapture(e.pointerId);
  if (props.interaction && props.interaction.onDown(field(e))) {
    interacting.value = true;
    return;
  }
  dragging.value = true;
  lastX = e.clientX;
  lastY = e.clientY;
}

function onPointerMove(e: PointerEvent): void {
  if (interacting.value) {
    props.interaction?.onMove(field(e));
    return;
  }
  if (!dragging.value || !paneRef.value) return;
  panBy(e.clientX - lastX, e.clientY - lastY, paneRef.value.clientWidth);
  lastX = e.clientX;
  lastY = e.clientY;
}

function onPointerUp(): void {
  if (interacting.value) {
    interacting.value = false;
    props.interaction?.onUp();
    return;
  }
  dragging.value = false;
}

onMounted(() => {
  const pane = paneRef.value;
  if (pane) {
    observer = new ResizeObserver(() => {
      viewport.paneWidth = pane.clientWidth;
    });
    observer.observe(pane);
  }
  redraw();
});

onUnmounted(() => {
  observer?.disconnect();
});
</script>

<template>
  <div
    ref="paneRef"
    class="pane"
    :class="{ dragging: dragging || interacting }"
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
