<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import EditorView from "../components/editor/EditorView.vue";
import { PipelineCache, runPipeline, type Intermediates } from "../pipeline/run";
import { EXPORT_DIMS, PREVIEW_DIMS } from "../pipeline/schemas";
import { getSnapshot, saveSnapshot } from "../snapshots/api";
import { loadConfig, reroll, setSeed, state } from "../state/store";

const props = defineProps<{ name?: string }>();

const router = useRouter();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const exporting = ref(false);
const saving = ref(false);
const savedAs = ref<string | null>(null);
const error = ref<string | null>(null);
const showEditor = ref(false);
const intermediates = ref<Intermediates | null>(null);

let cache = new PipelineCache();

function render(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const run = runPipeline(state.config, PREVIEW_DIMS, cache);
  intermediates.value = run.intermediates;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(run.intermediates.image, 0, 0);
}

onMounted(async () => {
  if (props.name) {
    try {
      const snapshot = await getSnapshot(decodeURIComponent(props.name));
      cache = new PipelineCache();
      loadConfig(snapshot.config, snapshot.name);
    } catch (e) {
      error.value = String(e);
      return;
    }
  }
  render();
});

watch(
  () => state.config,
  () => {
    savedAs.value = null;
    render();
  },
);

async function exportPng(): Promise<void> {
  exporting.value = true;
  try {
    // geometry cached from the preview run; raster + post run at export dims
    const { intermediates: full } = runPipeline(state.config, EXPORT_DIMS, cache);
    const blob = await new Promise<Blob | null>((resolve) =>
      full.image.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("PNG encode failed");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pretentious-flow-${state.config.seed}-5120x2880.png`;
    a.click();
    URL.revokeObjectURL(url);
  } finally {
    exporting.value = false;
  }
}

async function save(): Promise<void> {
  saving.value = true;
  error.value = null;
  try {
    const name = await saveSnapshot(JSON.parse(JSON.stringify(state.config)));
    // the snapshot's name is its seed — track any sanitizing the server did
    setSeed(name);
    state.snapshotName = name;
    // setSeed retriggers the config watcher (which clears savedAs) — set after
    await nextTick();
    savedAs.value = name;
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <main class="viewer">
    <header class="bar">
      <button data-testid="back" @click="router.push('/')">← Gallery</button>
      <span class="title">
        {{ state.snapshotName ?? state.config.seed }}
        <small v-if="savedAs">saved as {{ savedAs }}</small>
      </span>
      <span class="spacer" />
      <button data-testid="reroll-flow" @click="reroll('flow')">reroll flow</button>
      <button data-testid="reroll-color" @click="reroll('color')">reroll color</button>
      <button data-testid="reroll-post" @click="reroll('post')">reroll post</button>
      <button data-testid="save" :disabled="saving" @click="save">
        {{ saving ? "saving…" : "Save snapshot" }}
      </button>
      <button data-testid="editor-toggle" @click="showEditor = !showEditor">
        {{ showEditor ? "hide editor" : "editor" }}
      </button>
      <button data-testid="export" :disabled="exporting" @click="exportPng">
        {{ exporting ? "exporting…" : "Export 5120×2880 PNG" }}
      </button>
    </header>
    <p v-if="error" class="error">{{ error }}</p>
    <div class="canvas-wrap">
      <canvas
        ref="canvasRef"
        data-testid="preview"
        :width="PREVIEW_DIMS.width"
        :height="PREVIEW_DIMS.height"
      />
    </div>
    <EditorView
      v-if="showEditor && intermediates"
      :intermediates="intermediates"
      @close="showEditor = false"
    />
  </main>
</template>

<style scoped>
.viewer {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid #26262e;
}

.title {
  color: #8bf;
}

.title small {
  color: #7a7;
  margin-left: 8px;
}

.spacer {
  flex: 1;
}

.canvas-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 12px;
}

.canvas-wrap canvas {
  max-width: 100%;
  max-height: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 6px;
  border: 1px solid #2a2a32;
  background: #050507;
}

.error {
  color: #e77;
  margin: 0;
  padding: 8px 16px;
}
</style>
