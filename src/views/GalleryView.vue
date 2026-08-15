<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import SnapshotCard from "../components/SnapshotCard.vue";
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
    <p v-if="error" class="error">{{ error }}</p>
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

.error {
  color: #e77;
}
</style>
