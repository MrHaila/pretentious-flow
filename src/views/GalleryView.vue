<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import CreateCard from "../components/CreateCard.vue";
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
import { loadConfig, randomConfig } from "../state/store";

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

/** Start a new all-random unsaved Snapshot in the viewer. */
function create(): void {
  loadConfig(randomConfig(), null);
  router.push("/view");
}
</script>

<template>
  <main class="gallery">
    <h1>Pretentious Flow</h1>
    <p class="about">
      Made to explore flow-field-inspired line drawings. Everything renders live in your browser —
      make your own, tweak it stage by stage in the editor, then share it as a link or download the
      5K PNG.
      <a href="https://github.com/MrHaila/pretentious-flow" target="_blank" rel="noopener"
        >Open source under MIT.</a
      >
    </p>
    <div v-if="missing" class="gate">
      <GpuWarning
        data-testid="gpu-warning"
        title="WebGPU required"
        :text="CAPABILITY_HINTS[missing]"
      />
    </div>
    <p v-else-if="error" class="error">{{ error }}</p>
    <div v-else class="grid">
      <CreateCard @create="create" />
      <SnapshotCard
        v-for="item in items"
        :key="item.name"
        :name="item.name"
        :config="item.config"
        @open="open(item)"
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

/* quiet intro: one muted line, kept narrow so the grid stays the star */
.about {
  margin: -8px 0 20px;
  max-width: 62ch;
  color: #666;
}

.about a {
  color: #7a7;
  white-space: nowrap;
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
