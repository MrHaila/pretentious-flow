<script setup lang="ts">
import { onMounted, ref } from "vue";
import { PipelineCache, runPipeline } from "../pipeline/run";
import { THUMB_DIMS, type Config } from "../pipeline/schemas";

const props = defineProps<{ config: Config }>();
const canvasRef = ref<HTMLCanvasElement | null>(null);

onMounted(() => {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const { intermediates } = runPipeline(props.config, THUMB_DIMS, new PipelineCache());
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(intermediates.image, 0, 0);
});
</script>

<template>
  <canvas
    ref="canvasRef"
    data-testid="thumbnail"
    :width="THUMB_DIMS.width"
    :height="THUMB_DIMS.height"
  />
</template>
