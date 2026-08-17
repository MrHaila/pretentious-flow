<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import EditorView from "../components/editor/EditorView.vue";
import ExportMenu from "../components/ExportMenu.vue";
import GpuWarning from "../components/GpuWarning.vue";
import SaveMenu from "../components/SaveMenu.vue";
import { renderClient, DRAFT_DIMS } from "../pipeline/client";
import type { Intermediates } from "../pipeline/intermediates";
import { EXPORT_DIMS, PREVIEW_DIMS, type StageSlice } from "../pipeline/schemas";
import { displayBitmap } from "../lib/bitmap";
import { getSnapshot, saveSnapshot } from "../snapshots/api";
import { decodeConfigPayload, deepLinkUrl } from "../snapshots/link";
import { loadConfig, reroll, setSeed, state } from "../state/store";

const props = defineProps<{ name?: string }>();

const router = useRouter();
const route = useRoute();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const exporting = ref(false);
const copying = ref(false);
const copied = ref(false);
const saving = ref(false);
const savedAs = ref<string | null>(null);
const error = ref<string | null>(null);
const showEditor = ref(false);
const intermediates = ref<Intermediates | null>(null);
const deviceLost = ref<string | null>(null);
/** Current config arrived via a `?c=` deep link and has not been saved yet. */
const imported = ref(false);

/** Old bitmaps close after the panes have certainly moved on to newer ones. */
let staleBitmaps: ImageBitmap[] = [];
const retire = (b: ImageBitmap | null | undefined): void => {
  if (b) staleBitmaps.push(b);
};

function flushStale(): void {
  const batch = staleBitmaps;
  staleBitmaps = [];
  setTimeout(() => batch.forEach((b) => b.close()), 1_000);
}

function display(bitmap: ImageBitmap): void {
  if (canvasRef.value) displayBitmap(canvasRef.value, bitmap);
}

const stopFrames = renderClient.onFrame((frame) => {
  if (frame.tag) return; // thumbnails claim their own frames
  // the viewer canvas's transfer consumes the bitmap — clone for the editor first
  const forEditor =
    frame.post || frame.geo ? createImageBitmap(frame.image).catch(() => null) : null;
  display(frame.image);
  if (!forEditor) return;
  const prev = intermediates.value;
  void forEditor.then((imageClone) => {
    if (!imageClone) return;
    intermediates.value = {
      field: frame.geo?.field ?? prev?.field ?? { cols: 0, rows: 0, angles: new Float32Array(0) },
      seedPoints: frame.geo?.seedPoints ?? prev?.seedPoints ?? [],
      lines: frame.geo?.lines ?? prev?.lines ?? [],
      maskedLines: frame.geo?.maskedLines ?? prev?.maskedLines ?? [],
      coloredLines: frame.geo?.coloredLines ?? prev?.coloredLines ?? [],
      post: frame.post ?? prev?.post ?? null,
      // background intermediate = the final composite (same pixels as Image)
      background: imageClone,
      image: imageClone,
    };
    retire(prev?.post);
    retire(prev?.background);
    retire(prev?.image);
    flushStale();
    return undefined;
  });
});

const stopLost = renderClient.onLost((reason) => (deviceLost.value = reason));
const stopError = renderClient.onError((e) => (error.value = e));

function renderFull(): void {
  renderClient.request(state.config, {
    dims: PREVIEW_DIMS,
    outputs: showEditor.value ? ["post", "image"] : ["image"],
    geo: showEditor.value,
  });
}

onMounted(async () => {
  void renderClient.boot().catch((e: unknown) => (error.value = String(e)));
  // resolution precedence: ?c= payload → Snapshot name lookup → not-found
  const payload = route.query.c;
  if (typeof payload === "string" && payload) {
    const config = await decodeConfigPayload(payload);
    if (config) {
      loadConfig(config, null);
      imported.value = true;
      renderFull();
      return;
    }
    // undecodable/truncated payload falls through to the name lookup
  }
  if (props.name) {
    try {
      const snapshot = await getSnapshot(decodeURIComponent(props.name));
      loadConfig(snapshot.config, snapshot.name);
    } catch {
      error.value = `No snapshot named "${props.name}" — it may be unsaved, deleted, or the link was cut short.`;
      return;
    }
  }
  renderFull();
});

watch(
  () => state.config,
  () => {
    savedAs.value = null;
    renderFull();
  },
);

watch(showEditor, () => renderFull());

/** Continuous-control drag: low-res draft of the merged config (ticket 06 Q4). */
function onDraft(slice: StageSlice, values: Record<string, unknown>): void {
  renderClient.request({ ...state.config, [slice]: values } as typeof state.config, {
    dims: DRAFT_DIMS,
    outputs: ["post", "image"],
    draft: true,
  });
}

async function exportPng(): Promise<void> {
  exporting.value = true;
  error.value = null;
  try {
    const blob = await renderClient.exportPng(state.config);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    // the filename carries the Snapshot's name (== seed once saved/loaded)
    const name = state.snapshotName ?? state.config.seed;
    a.download = `pretentious-flow-${name}-${EXPORT_DIMS.width}x${EXPORT_DIMS.height}.png`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    error.value = String(e);
  } finally {
    exporting.value = false;
  }
}

/** Copy a `?c=` deep link for the current config — mints and saves nothing. */
async function copyLink(): Promise<void> {
  copying.value = true;
  copied.value = false;
  error.value = null;
  try {
    await navigator.clipboard.writeText(await deepLinkUrl(state.config));
    copied.value = true;
  } catch (e) {
    error.value = String(e);
  } finally {
    copying.value = false;
  }
}

/** Save: overwrite the current Snapshot in place (first save mints). */
async function save(overwrite: boolean): Promise<void> {
  saving.value = true;
  error.value = null;
  try {
    const name = await saveSnapshot(
      JSON.parse(JSON.stringify(state.config)),
      overwrite ? (state.snapshotName ?? undefined) : undefined,
    );
    // the snapshot's name is its seed — track any sanitizing the backend did
    setSeed(name);
    state.snapshotName = name;
    // setSeed retriggers the config watcher (which clears savedAs) — set after
    await nextTick();
    savedAs.value = name;
    imported.value = false;
    // the artwork is stored now: point the URL at it, `?c=` stripped, so a
    // reload loads the saved copy instead of the payload
    void router.replace({ path: `/view/${encodeURIComponent(name)}`, query: {} });
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}

onBeforeUnmount(() => {
  stopFrames();
  stopLost();
  stopError();
});
</script>

<template>
  <main class="viewer">
    <header class="bar">
      <button data-testid="back" @click="router.push('/')">← Gallery</button>
      <span class="title" data-testid="title">
        {{ state.snapshotName ?? state.config.seed }}
        <small v-if="imported" class="imported" data-testid="imported-hint"
          >imported from link</small
        >
        <small v-if="savedAs"><span class="saved-label">saved as</span> {{ savedAs }}</small>
      </span>
      <span class="spacer" />
      <span class="center">
        <button data-testid="reroll-flow" @click="reroll('flow')">reroll flow</button>
        <button data-testid="reroll-lines" @click="reroll('lines')">reroll lines</button>
        <button data-testid="reroll-color" @click="reroll('color')">reroll color</button>
        <button data-testid="reroll-post" @click="reroll('post')">reroll FX</button>
        <button data-testid="editor-toggle" @click="showEditor = !showEditor">
          {{ showEditor ? "hide editor" : "editor" }}
        </button>
      </span>
      <span class="spacer" />
      <SaveMenu
        :saving="saving"
        :target="state.snapshotName"
        @save="save(true)"
        @save-new="save(false)"
      />
      <ExportMenu
        :exporting="exporting"
        :copying="copying"
        :copied="copied"
        @export="exportPng"
        @copy-link="copyLink"
      />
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
      @draft="onDraft"
    />
    <GpuWarning v-if="deviceLost" overlay title="GPU device lost" text="Reload to retry." />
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

/* subtle unsaved-import marker; same quiet register as the saved-as label */
.imported {
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

/* display-only label; the Snapshot name beside it keeps its exact Seed casing */
.saved-label {
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.spacer {
  flex: 1;
}

/* true header centering: two equal spacers flank the reroll/editor group */
.center {
  display: flex;
  align-items: center;
  gap: 8px;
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
