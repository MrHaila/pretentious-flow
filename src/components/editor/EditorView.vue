<script setup lang="ts">
import { computed } from "vue";
import { drawFieldArrows, drawLines, drawSeedPoints } from "../../pipeline/inspect";
import type { Intermediates } from "../../pipeline/intermediates";
import type { StageSlice } from "../../pipeline/schemas";
import { PREVIEW_DIMS } from "../../pipeline/schemas";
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

/** One row per Stage: pane draw fn bound to the current Intermediates. */
const rows = computed(() => {
  const it = props.intermediates;
  const draw: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
    flowField: (ctx) => drawFieldArrows(ctx, it.field, PREVIEW_DIMS),
    seedPoints: (ctx) => drawSeedPoints(ctx, it.seedPoints, PREVIEW_DIMS),
    pathTracing: (ctx) =>
      drawLines(ctx, it.lines, PREVIEW_DIMS, { color: "#ffffff", opacity: 0.6 }),
    mask: (ctx) => drawLines(ctx, it.maskedLines, PREVIEW_DIMS, { color: "#ffffff", opacity: 0.6 }),
    coloring: (ctx) => drawLines(ctx, it.coloredLines, PREVIEW_DIMS),
    background: (ctx) => ctx.drawImage(it.background, 0, 0),
    post: (ctx) => ctx.drawImage(it.image, 0, 0),
  };
  return stageControls.map((stage) => ({ stage, draw: draw[stage.slice] }));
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
  font-weight: 600;
}

.hint {
  color: #666;
  font-size: 11px;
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
