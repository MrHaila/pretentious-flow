<script setup lang="ts">
import { reactive } from "vue";
import { state, setSlice } from "../../state/store";
import type { StageSlice } from "../../pipeline/schemas";
import { attractorSelection, randomAttractors } from "./attractors";
import AttractorsPanel from "./AttractorsPanel.vue";
import { formatValue, panelHint, randomizeSlice, type StageControls } from "./controls";

const props = defineProps<{ stage: StageControls }>();
const emit = defineEmits<{ draft: [slice: StageSlice, values: Record<string, unknown>] }>();

// the attractor list's sliders draft like every other range control
const hint =
  props.stage.slice === "reflow" ? "slider changes apply on release" : panelHint(props.stage);

/** Live slider values while dragging — committed to the config on release. */
const drafts = reactive<Record<string, number>>({});

function sliceValues(): Record<string, unknown> {
  return state.config[props.stage.slice as StageSlice] as unknown as Record<string, unknown>;
}

function merged(key: string, value: number): Record<string, unknown> {
  return { ...sliceValues(), [key]: value };
}

function onDraftInput(key: string, value: number): void {
  emit("draft", props.stage.slice, merged(key, value));
}

function commit(key: string, value: number | string): void {
  delete drafts[key];
  setSlice(props.stage.slice, { ...sliceValues(), [key]: value });
}

function randomize(): void {
  // the attractor list is regenerated as a whole, never walked control-by-control
  if (props.stage.slice === "reflow") {
    setSlice("reflow", randomAttractors());
    attractorSelection.index = null;
    return;
  }
  setSlice(props.stage.slice, randomizeSlice(props.stage.slice, sliceValues()));
}
</script>

<template>
  <aside class="controls" data-testid="stage-controls">
    <div class="controls-head">
      <h2>{{ stage.title }}</h2>
      <button data-testid="randomize" @click="randomize">⟳ randomize</button>
    </div>
    <AttractorsPanel
      v-if="stage.slice === 'reflow'"
      @draft="(slice, values) => emit('draft', slice, values)"
    />
    <div v-for="control in stage.controls" :key="control.key" class="row">
      <label :for="`${stage.slice}-${control.key}`">{{ control.label }}</label>
      <template v-if="control.type === 'range'">
        <input
          :id="`${stage.slice}-${control.key}`"
          type="range"
          :min="control.min"
          :max="control.max"
          :step="control.step"
          :value="drafts[control.key] ?? (sliceValues()[control.key] as number)"
          @input="
            drafts[control.key] = parseFloat(($event.target as HTMLInputElement).value);
            onDraftInput(control.key, drafts[control.key]!);
          "
          @change="commit(control.key, parseFloat(($event.target as HTMLInputElement).value))"
        />
        <output>{{
          formatValue(control, (drafts[control.key] ?? sliceValues()[control.key]) as number)
        }}</output>
      </template>
      <select
        v-else-if="control.type === 'select'"
        :id="`${stage.slice}-${control.key}`"
        :value="sliceValues()[control.key]"
        @change="commit(control.key, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="opt in control.options" :key="opt" :value="opt">{{ opt }}</option>
      </select>
      <input
        v-else
        :id="`${stage.slice}-${control.key}`"
        type="color"
        :value="sliceValues()[control.key]"
        @change="commit(control.key, ($event.target as HTMLInputElement).value)"
      />
    </div>
    <p v-if="hint" class="hint">{{ hint }}</p>
  </aside>
</template>

<style scoped>
.controls {
  width: 300px;
  flex-shrink: 0;
  padding: 12px;
  border: 1px solid #26262e;
  border-radius: 6px;
  background: #17171c;
  align-self: flex-start;
}

.controls-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

h2 {
  margin: 0;
  font-size: 1.5em; /* 16.5px — the reference site's own mid-size text step */
  font-weight: normal; /* single-weight font; emphasis via caps + size */
  color: #8bf;
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
}

.hint {
  margin: 8px 0 0;
  color: #555;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 7px 0;
}

.row label {
  flex: 1;
  color: #aaa;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.row output {
  width: 52px;
  text-align: right;
  color: #8bf;
}

.row input[type="range"] {
  width: 110px;
}

.row select,
.row input[type="color"] {
  background: #22222a;
  color: #ddd;
  border: 1px solid #3a3a44;
  border-radius: 4px;
  padding: 3px 6px;
}

.row input[type="color"] {
  width: 60px;
  height: 24px;
  padding: 1px;
}
</style>
