<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import GpuWarning from "../components/GpuWarning.vue";
import SnapshotCard from "../components/SnapshotCard.vue";
import {
  CAPABILITY_HINTS,
  detectCapabilities,
  type MissingCapability,
} from "../pipeline/capabilities";
import { renderClient } from "../pipeline/client";
import type { Config } from "../pipeline/schemas";
import { getSnapshot, listSnapshots } from "../snapshots/api";

interface Item {
  name: string;
  config: Config;
}

const items = ref<Item[]>([]);
const error = ref<string | null>(null);
const missing = ref<MissingCapability | null>(null);
const deviceLost = ref<string | null>(null);
const router = useRouter();

const unsubLost = renderClient.onLost((reason) => (deviceLost.value = reason));

onMounted(async () => {
  missing.value = await detectCapabilities(() => renderClient.boot());
  if (missing.value !== null) return;
  try {
    const names = await listSnapshots();
    items.value = await Promise.all(
      names.map(async (name) => ({ name, config: (await getSnapshot(name)).config })),
    );
  } catch (e) {
    error.value = String(e);
  }
});

onUnmounted(unsubLost);

function open(item: Item): void {
  router.push(`/view/${encodeURIComponent(item.name)}`);
}

function onRenamed(index: number, newName: string): void {
  const item = items.value[index];
  if (item) {
    item.name = newName;
    item.config = { ...item.config, seed: newName };
  }
}
</script>

<template>
  <main class="gallery">
    <h1>Pretentious Flow</h1>
    <div v-if="missing" class="gate">
      <GpuWarning
        data-testid="gpu-warning"
        title="WebGPU required"
        :text="CAPABILITY_HINTS[missing]"
      />
    </div>
    <p v-else-if="error" class="error">{{ error }}</p>
    <p v-else-if="items.length === 0">No snapshots yet.</p>
    <div v-else class="grid">
      <SnapshotCard
        v-for="(item, i) in items"
        :key="item.name"
        :name="item.name"
        :config="item.config"
        @open="open(item)"
        @renamed="(newName: string) => onRenamed(i, newName)"
      />
    </div>
    <GpuWarning v-if="deviceLost" overlay title="GPU device lost" text="Reload to retry." />
  </main>
</template>

<style scoped>
.gallery {
  padding: 24px;
}

h1 {
  margin: 0 0 16px;
  font-size: 2em; /* 22px — 2× the font's 11px native grid */
  font-weight: normal;
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
  color: #8bf;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}

.error {
  color: #e77;
}
</style>
