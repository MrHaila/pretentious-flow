<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import SnapshotThumb from "../components/SnapshotThumb.vue";
import type { Config } from "../pipeline/schemas";
import { getSnapshot, listSnapshots } from "../snapshots/api";

interface Item {
  name: string;
  config: Config;
}

const items = ref<Item[]>([]);
const error = ref<string | null>(null);
const router = useRouter();

onMounted(async () => {
  try {
    const names = await listSnapshots();
    items.value = await Promise.all(
      names.map(async (name) => ({ name, config: (await getSnapshot(name)).config })),
    );
  } catch (e) {
    error.value = String(e);
  }
});

function open(item: Item): void {
  router.push(`/view/${encodeURIComponent(item.name)}`);
}
</script>

<template>
  <main class="gallery">
    <h1>Pretentious Flow</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="items.length === 0">No snapshots yet.</p>
    <div v-else class="grid">
      <figure
        v-for="item in items"
        :key="item.name"
        class="snap"
        data-testid="snapshot-card"
        @click="open(item)"
      >
        <SnapshotThumb :config="item.config" />
        <figcaption>{{ item.name }}</figcaption>
      </figure>
    </div>
  </main>
</template>

<style scoped>
.gallery {
  padding: 24px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}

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
}

.error {
  color: #e77;
}
</style>
