<script setup lang="ts">
import { computed, type ComputedRef } from "vue";
import { paperColor } from "../../lib/color";
import {
  drawFieldArrows,
  drawLines as drawLinesFn,
  drawSeedPoints as drawSeedPointsFn,
} from "../../pipeline/inspect";
import type { Intermediates } from "../../pipeline/intermediates";
import type { BackgroundConfig, StageSlice } from "../../pipeline/schemas";
import { PREVIEW_DIMS } from "../../pipeline/schemas";
import { state } from "../../state/store";
import ControlPanel from "./ControlPanel.vue";
import StagePane from "./StagePane.vue";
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
const drawColored = lazyDraw(
  () => props.intermediates.coloredLines,
  (coloredLines) => (ctx) => drawLinesFn(ctx, coloredLines, PREVIEW_DIMS),
);
/**
 * Ink pane over the composite's paper so the ink reads as it will on the
 * Image; explicit target size: draft bitmaps (512×288) scale up to the pane.
 */
function paperPane(ink: ImageBitmap | null, bg: BackgroundConfig): Drawer {
  const [r, g, b] = paperColor(bg.hue, bg.lightness);
  return (ctx) => {
    ctx.fillStyle = `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;
    ctx.fillRect(0, 0, PREVIEW_DIMS.width, PREVIEW_DIMS.height);
    if (ink) ctx.drawImage(ink, 0, 0, PREVIEW_DIMS.width, PREVIEW_DIMS.height);
  };
}

const drawPost = lazyDraw(
  // memo on the live paper color too: a background change must refill the pane
  () => [props.intermediates.post, state.config.background] as const,
  ([post, bg]) => paperPane(post, bg),
);
const drawDither = lazyDraw(
  // real dither output when on, else the Post output while the stage is off
  () => [props.intermediates.dither ?? props.intermediates.post, state.config.background] as const,
  ([ink, bg]) => paperPane(ink, bg),
);
const drawBackground = lazyDraw(
  () => props.intermediates.background,
  // the final composite — same pixels as the Image; explicit target size:
  // draft bitmaps (512×288) scale up to the pane
  (background) => (ctx) => ctx.drawImage(background, 0, 0, PREVIEW_DIMS.width, PREVIEW_DIMS.height),
);

const rows = computed(() => {
  const draw: Record<string, ComputedRef<Drawer>> = {
    flowField: drawField,
    seedPoints: drawSeedPoints,
    pathTracing: drawLines,
    mask: drawMasked,
    coloring: drawColored,
    post: drawPost,
    dither: drawDither,
    background: drawBackground,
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
