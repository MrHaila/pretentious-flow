<script setup lang="ts">
import { computed, ref, type ComputedRef } from "vue";
import {
  drawAttractors,
  drawFieldArrows,
  drawLines as drawLinesFn,
  drawSeedPoints as drawSeedPointsFn,
} from "../../pipeline/inspect";
import type { Intermediates } from "../../pipeline/intermediates";
import type { ReflowAttractor, StageSlice } from "../../pipeline/schemas";
import { PREVIEW_DIMS } from "../../pipeline/schemas";
import { setSlice, state } from "../../state/store";
import type { Pt } from "../../lib/types";
import ControlPanel from "./ControlPanel.vue";
import StagePane from "./StagePane.vue";
import { attractorSelection, hitTestAttractor } from "./attractors";
import { stageControls } from "./controls";
import { fit, viewport, zoom100, zoomBy } from "./viewport";

const props = defineProps<{ intermediates: Intermediates }>();
const emit = defineEmits<{
  close: [];
  draft: [slice: StageSlice, values: Record<string, unknown>];
}>();

/** True zoom %: native preview pixels per CSS pixel (100% = 1:1 pixels). */
const zoomPercent = computed(() =>
  viewport.paneWidth > 1
    ? Math.round((viewport.zoom * viewport.paneWidth * 100) / PREVIEW_DIMS.width)
    : null,
);

type Drawer = (ctx: CanvasRenderingContext2D) => void;

/**
 * Pane draw fn memoized on its Intermediate's identity: draft frames replace
 * the Intermediates object but keep geometry array identity, so only the panes
 * whose data actually changed redraw (dragging must not block the main thread).
 */
function lazyDraw<T>(pick: () => T, make: (value: T) => Drawer): ComputedRef<Drawer> {
  let memo: { value: T; fn: Drawer } | null = null;
  return computed(() => {
    const value = pick();
    if (!memo || memo.value !== value) memo = { value, fn: make(value) };
    return memo.fn;
  });
}

/** One row per Stage: pane draw fn bound to that Stage's Intermediate only. */
const drawField = lazyDraw(
  () => props.intermediates.field,
  (field) => (ctx) => drawFieldArrows(ctx, field, PREVIEW_DIMS),
);
const drawSeedPoints = lazyDraw(
  () => props.intermediates.seedPoints,
  (seedPoints) => (ctx) => drawSeedPointsFn(ctx, seedPoints, PREVIEW_DIMS),
);
const drawLines = lazyDraw(
  () => props.intermediates.lines,
  (lines) => (ctx) => drawLinesFn(ctx, lines, PREVIEW_DIMS, { color: "#ffffff", opacity: 0.6 }),
);
const drawMasked = lazyDraw(
  () => props.intermediates.maskedLines,
  (maskedLines) => (ctx) =>
    drawLinesFn(ctx, maskedLines, PREVIEW_DIMS, { color: "#ffffff", opacity: 0.6 }),
);

/**
 * Re-flow pane: the reflowed lines under the attractor overlay. The overlay
 * tracks the committed config plus any in-flight pane drag, and rebuilds when
 * either (or the selection) changes so the pane redraws.
 */
const dragAttractors = ref<ReflowAttractor[] | null>(null);
const shownAttractors = (): ReflowAttractor[] =>
  dragAttractors.value ?? state.config.reflow.attractors;
const drawReflowed = computed(() => {
  const lines = props.intermediates.reflowedLines;
  const attractors = shownAttractors();
  const selected = attractorSelection.index;
  return (ctx: CanvasRenderingContext2D) => {
    drawLinesFn(ctx, lines, PREVIEW_DIMS, { color: "#ffffff", opacity: 0.6 });
    drawAttractors(ctx, attractors, selected, PREVIEW_DIMS);
  };
});

/** Pane drag: grab an attractor inside its influence circle; a miss pans as usual. */
let dragIdx: number | null = null;
const attractorDrag = {
  onDown(field: Pt): boolean {
    const attractors = shownAttractors();
    const hit = hitTestAttractor(attractors, field.x, field.y, attractorSelection.index);
    if (hit === null) return false;
    dragIdx = hit;
    attractorSelection.index = hit;
    dragAttractors.value = attractors;
    return true;
  },
  onMove(field: Pt): void {
    if (dragIdx === null) return;
    const i = dragIdx;
    dragAttractors.value = shownAttractors().map((a, j) =>
      j === i ? { ...a, x: field.x, y: field.y } : a,
    );
    emit("draft", "reflow", { attractors: dragAttractors.value });
  },
  onUp(): void {
    if (dragIdx === null) return;
    setSlice("reflow", { attractors: dragAttractors.value! });
    dragAttractors.value = null;
    dragIdx = null;
  },
};
const drawColored = lazyDraw(
  () => props.intermediates.coloredLines,
  (coloredLines) => (ctx) => drawLinesFn(ctx, coloredLines, PREVIEW_DIMS),
);
const drawBackground = lazyDraw(
  () => props.intermediates.background,
  // explicit target size: draft bitmaps (512×288) scale up to the pane
  (background) => (ctx) => ctx.drawImage(background, 0, 0, PREVIEW_DIMS.width, PREVIEW_DIMS.height),
);
const drawImage = lazyDraw(
  () => props.intermediates.image,
  (image) => (ctx) => ctx.drawImage(image, 0, 0, PREVIEW_DIMS.width, PREVIEW_DIMS.height),
);

const rows = computed(() => {
  const draw: Record<
    string,
    ComputedRef<Drawer> | ComputedRef<(ctx: CanvasRenderingContext2D) => void>
  > = {
    flowField: drawField,
    seedPoints: drawSeedPoints,
    pathTracing: drawLines,
    mask: drawMasked,
    reflow: drawReflowed,
    coloring: drawColored,
    background: drawBackground,
    post: drawImage,
  };
  return stageControls.map((stage) => ({ stage, draw: draw[stage.slice]!.value }));
});
</script>

<template>
  <div class="editor" data-testid="editor">
    <header class="bar">
      <span class="title">Stage editor</span>
      <span class="hint">drag to pan · zoom buttons keep panes in sync</span>
      <span class="spacer" />
      <button data-testid="zoom-out" @click="zoomBy(1 / 1.25)">−</button>
      <span class="zoom">{{ zoomPercent !== null ? `${zoomPercent}%` : "…" }}</span>
      <button data-testid="zoom-in" @click="zoomBy(1.25)">+</button>
      <button data-testid="zoom-100" @click="zoom100(PREVIEW_DIMS.width)">1:1</button>
      <button data-testid="zoom-fit" @click="fit()">fit</button>
      <button data-testid="editor-close" @click="emit('close')">close ✕</button>
    </header>
    <div class="rows">
      <section v-for="row in rows" :key="row.stage.slice" class="stage-row">
        <StagePane
          :draw="row.draw"
          :native-width="PREVIEW_DIMS.width"
          :native-height="PREVIEW_DIMS.height"
          :interaction="row.stage.slice === 'reflow' ? attractorDrag : undefined"
        />
        <ControlPanel :stage="row.stage" @draft="(k, v) => emit('draft', k, v)" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.editor {
  position: fixed;
  inset: 0;
  z-index: 10;
  background: #101014;
  display: flex;
  flex-direction: column;
}

.bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-bottom: 1px solid #26262e;
}

.title {
  color: #8bf;
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
}

.hint {
  color: #666;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.spacer {
  flex: 1;
}

.zoom {
  color: #8bf;
  width: 44px;
  text-align: center;
}

.rows {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.stage-row {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}

.stage-row > :first-child {
  flex: 1;
  min-width: 0;
}

@media (max-width: 900px) {
  .stage-row {
    flex-direction: column;
  }

  .controls {
    width: 100%;
  }
}
</style>
