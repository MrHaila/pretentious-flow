<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { displayBitmap } from "../lib/bitmap";
import { renderClient } from "../pipeline/client";
import { THUMB_DIMS, type Config } from "../pipeline/schemas";

const props = defineProps<{ name: string; config: Config }>();
const canvasRef = ref<HTMLCanvasElement | null>(null);

const stop = renderClient.onFrame((frame) => {
  if (frame.tag === `thumb:${props.name}` && canvasRef.value)
    displayBitmap(canvasRef.value, frame.image);
});

onMounted(() => {
  renderClient.request(props.config, { dims: THUMB_DIMS, tag: `thumb:${props.name}` });
});

onBeforeUnmount(stop);
</script>

<template>
  <canvas
    ref="canvasRef"
    data-testid="thumbnail"
    :width="THUMB_DIMS.width"
    :height="THUMB_DIMS.height"
  />
</template>
