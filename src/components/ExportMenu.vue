<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{
  exporting: boolean;
  copying: boolean;
  /** Confirmation state after a successful copy — parent clears it. */
  copied: boolean;
}>();

const emit = defineEmits<{ export: []; copyLink: [] }>();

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
</script>

<template>
  <span ref="rootRef" class="export-menu">
    <button data-testid="export" @click="toggle">Export</button>
    <div v-if="open" class="popover" data-testid="export-popover" role="menu">
      <button
        data-testid="export-png"
        role="menuitem"
        :disabled="exporting || copying"
        @click="emit('export')"
      >
        {{ exporting ? "exporting…" : "Download PNG" }}
        <small>5120×2880</small>
      </button>
      <button
        data-testid="copy-link"
        role="menuitem"
        :disabled="exporting || copying"
        @click="emit('copyLink')"
      >
        {{ copying ? "copying…" : copied ? "link copied" : "Copy link" }}
        <small>{{ copied ? "✓" : "share this artwork" }}</small>
      </button>
    </div>
  </span>
</template>

<style scoped>
.export-menu {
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
