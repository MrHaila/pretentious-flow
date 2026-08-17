<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{
  saving: boolean;
  /** Current Snapshot name — Save overwrites it; without one Save mints. */
  target: string | null;
}>();

const emit = defineEmits<{ save: []; saveNew: [] }>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

function onPointerDown(e: PointerEvent): void {
  if (open.value && rootRef.value && !rootRef.value.contains(e.target as Node)) open.value = false;
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === "Escape" && open.value) open.value = false;
}

onMounted(() => {
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onPointerDown, true);
  document.removeEventListener("keydown", onKeydown);
});

function toggle(): void {
  open.value = !open.value;
}

function pick(action: "save" | "saveNew"): void {
  open.value = false;
  if (action === "save") emit("save");
  else emit("saveNew");
}
</script>

<template>
  <span ref="rootRef" class="save-menu">
    <button data-testid="save" :disabled="saving" @click="toggle">
      {{ saving ? "saving…" : "Save" }}
    </button>
    <div v-if="open" class="popover" data-testid="save-popover" role="menu">
      <button
        v-if="target"
        data-testid="save-overwrite"
        role="menuitem"
        :disabled="saving"
        @click="pick('save')"
      >
        Save
        <small>{{ `overwrite ${target}` }}</small>
      </button>
      <button data-testid="save-new" role="menuitem" :disabled="saving" @click="pick('saveNew')">
        Save as new
        <small>mints a fresh name</small>
      </button>
    </div>
  </span>
</template>

<style scoped>
.save-menu {
  position: relative;
  display: inline-flex;
}

.popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  min-width: 200px;
  padding: 4px;
  background: #18181f;
  border: 1px solid #3a3a44;
  border-radius: 6px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
}

.popover button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  border: none;
  background: none;
  text-align: left;
}

.popover button:hover:not(:disabled) {
  background: #26262f;
}

.popover button small {
  color: #888;
  text-transform: none;
  letter-spacing: 0;
}

.popover button:disabled small {
  visibility: hidden;
}
</style>
