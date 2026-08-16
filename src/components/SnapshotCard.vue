<script setup lang="ts">
import type { Config } from "../pipeline/schemas";
import SnapshotThumb from "./SnapshotThumb.vue";

defineProps<{ name: string; config: Config }>();
defineEmits<{ open: [] }>();
</script>

<template>
  <figure class="snap" data-testid="snapshot-card" @click="$emit('open')">
    <SnapshotThumb :name="name" :config="config" />
    <figcaption>
      <span class="name">{{ name }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.snap {
  margin: 0;
  cursor: pointer;
}

.snap canvas {
  width: 100%;
  aspect-ratio: 16 / 9;
  display: block;
  border-radius: 6px;
  border: 1px solid #2a2a32;
  background: #050507;
}

.snap:hover canvas {
  border-color: #4a7a9e;
}

figcaption {
  margin-top: 6px;
  color: #888;
  display: flex;
  align-items: center;
  gap: 6px;
}

/* Snapshot names are Seeds — keep exact source casing (no text-transform) */
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
