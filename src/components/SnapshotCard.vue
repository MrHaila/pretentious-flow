<script setup lang="ts">
import { ref } from "vue";
import type { Config } from "../pipeline/schemas";
import { renameSnapshot } from "../snapshots/api";
import SnapshotThumb from "./SnapshotThumb.vue";

const props = defineProps<{ name: string; config: Config }>();
const emit = defineEmits<{ renamed: [name: string] }>();

const editing = ref(false);
const draft = ref("");
const error = ref<string | null>(null);

function startEdit(): void {
  draft.value = props.name;
  error.value = null;
  editing.value = true;
}

async function commit(): Promise<void> {
  const newName = draft.value.trim();
  if (!newName || newName === props.name) {
    editing.value = false;
    return;
  }
  try {
    const saved = await renameSnapshot(props.name, newName);
    editing.value = false;
    emit("renamed", saved);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}
</script>

<template>
  <figure class="snap" data-testid="snapshot-card" @click="$emit('open')">
    <SnapshotThumb :name="name" :config="config" />
    <figcaption>
      <template v-if="!editing">
        <span class="name">{{ name }}</span>
        <button data-testid="rename" title="Rename (the name is the seed)" @click.stop="startEdit">
          ✎
        </button>
      </template>
      <template v-else>
        <input
          v-model="draft"
          data-testid="rename-input"
          @keyup.enter="commit"
          @keyup.esc="editing = false"
          @click.stop
        />
        <span v-if="error" class="error">{{ error }}</span>
      </template>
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

button {
  padding: 1px 6px;
  letter-spacing: 0;
}

input {
  background: #22222a;
  color: #ddd;
  border: 1px solid #4a7a9e;
  border-radius: 4px;
  padding: 2px 6px;
  width: 100%;
}

.error {
  color: #e77;
}
</style>
