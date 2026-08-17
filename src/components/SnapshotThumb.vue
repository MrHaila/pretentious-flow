<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { displayBitmap } from "../lib/bitmap";
import { renderClient } from "../pipeline/client";
import { THUMB_DIMS, type Config } from "../pipeline/schemas";

const props = defineProps<{ name: string; config: Config }>();
const canvasRef = ref<HTMLCanvasElement | null>(null);

// its own subscription — frames land here without any tag hand-matching
const frames = renderClient.subscribe();
frames.onFrame((frame) => {
  if (canvasRef.value) displayBitmap(canvasRef.value, frame.image);
});

onMounted(() => {
  frames.request(props.config, { dims: THUMB_DIMS });
});

onBeforeUnmount(() => frames.dispose());
</script>

<template>
  <canvas
    ref="canvasRef"
    data-testid="thumbnail"
    :width="THUMB_DIMS.width"
    :height="THUMB_DIMS.height"
  />
</template>
