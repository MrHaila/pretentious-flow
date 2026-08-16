<script setup lang="ts">
import { reactive } from "vue";
import { setSlice, state } from "../../state/store";
import { DEFAULT_ATTRACTOR, type ReflowAttractor, type ReflowConfig } from "../../pipeline/schemas";
import { attractorSelection } from "./attractors";

const emit = defineEmits<{ draft: [slice: "reflow", values: { attractors: ReflowAttractor[] }] }>();

/** Live slider values while dragging — committed to the config on release. */
const drafts = reactive<Record<string, number>>({});

const attractors = (): ReflowAttractor[] => state.config.reflow.attractors;

function withAttractors(list: ReflowAttractor[]): ReflowConfig {
  return { attractors: list };
}

function merged(i: number, key: keyof ReflowAttractor, value: number): ReflowConfig {
  return withAttractors(attractors().map((a, j) => (j === i ? { ...a, [key]: value } : a)));
}

/** Radius sliders are stored normalized but displayed in % of the min dimension. */
const RADIUS_MIN_PCT = 3;
const RADIUS_MAX_PCT = 50;
const RADIUS_STEP_PCT = 0.5;

function onDraftInput(i: number, key: keyof ReflowAttractor, value: number): void {
  emit("draft", "reflow", merged(i, key, value));
}

function commit(i: number, key: keyof ReflowAttractor, value: number): void {
  delete drafts[`${i}:${key}`];
  setSlice("reflow", merged(i, key, value));
}

function toggleSelect(i: number): void {
  attractorSelection.index = attractorSelection.index === i ? null : i;
}

function remove(i: number): void {
  const list = attractors().filter((_, j) => j !== i);
  const selected = attractorSelection.index;
  if (selected === i) attractorSelection.index = null;
  else if (selected !== null && selected > i) attractorSelection.index = selected - 1;
  setSlice("reflow", withAttractors(list));
}

function add(): void {
  const list = [...attractors(), { ...DEFAULT_ATTRACTOR }];
  setSlice("reflow", withAttractors(list));
  attractorSelection.index = list.length - 1;
}
</script>

<template>
  <div class="attractors" data-testid="attractors-panel">
    <h3 class="attractors-title">Attractors</h3>
    <div v-for="(a, i) in attractors()" :key="i" class="attractor" data-testid="attractor-row">
      <div class="attractor-head">
        <button
          class="select"
          :class="{ selected: attractorSelection.index === i }"
          :data-testid="`attractor-select-${i}`"
          @click="toggleSelect(i)"
        >
          A{{ i + 1 }}
        </button>
        <span class="pos">({{ a.x.toFixed(2) }}, {{ a.y.toFixed(2) }})</span>
        <button
          class="delete"
          :data-testid="`attractor-delete-${i}`"
          title="delete"
          @click="remove(i)"
        >
          ✕
        </button>
      </div>
      <div v-if="attractorSelection.index === i" class="sliders">
        <div class="row">
          <label :for="`reflow-${i}-strength`">strength</label>
          <input
            :id="`reflow-${i}-strength`"
            type="range"
            data-testid="attractor-strength"
            min="-3"
            max="3"
            step="0.05"
            :value="drafts[`${i}:strength`] ?? a.strength"
            @input="
              drafts[`${i}:strength`] = parseFloat(($event.target as HTMLInputElement).value);
              onDraftInput(i, 'strength', drafts[`${i}:strength`]!);
            "
            @change="commit(i, 'strength', parseFloat(($event.target as HTMLInputElement).value))"
          />
          <output>{{ (drafts[`${i}:strength`] ?? a.strength).toFixed(2) }}</output>
        </div>
        <div class="row">
          <label :for="`reflow-${i}-swirl`">swirl</label>
          <input
            :id="`reflow-${i}-swirl`"
            type="range"
            data-testid="attractor-swirl"
            min="-1"
            max="1"
            step="0.05"
            :value="drafts[`${i}:swirl`] ?? a.swirl"
            @input="
              drafts[`${i}:swirl`] = parseFloat(($event.target as HTMLInputElement).value);
              onDraftInput(i, 'swirl', drafts[`${i}:swirl`]!);
            "
            @change="commit(i, 'swirl', parseFloat(($event.target as HTMLInputElement).value))"
          />
          <output>{{ (drafts[`${i}:swirl`] ?? a.swirl).toFixed(2) }}</output>
        </div>
        <div class="row">
          <label :for="`reflow-${i}-radius`">radius</label>
          <input
            :id="`reflow-${i}-radius`"
            type="range"
            data-testid="attractor-radius"
            :min="RADIUS_MIN_PCT"
            :max="RADIUS_MAX_PCT"
            :step="RADIUS_STEP_PCT"
            :value="((drafts[`${i}:radius`] ?? a.radius) * 100).toFixed(1)"
            @input="
              drafts[`${i}:radius`] = parseFloat(($event.target as HTMLInputElement).value) / 100;
              onDraftInput(i, 'radius', drafts[`${i}:radius`]!);
            "
            @change="
              commit(i, 'radius', parseFloat(($event.target as HTMLInputElement).value) / 100)
            "
          />
          <output>{{ Math.round((drafts[`${i}:radius`] ?? a.radius) * 100) }}%</output>
        </div>
      </div>
    </div>
    <p v-if="attractors().length === 0" class="empty">
      no attractors — lines pass through unchanged
    </p>
    <button class="add" data-testid="attractor-add" @click="add">+ Add</button>
  </div>
</template>

<style scoped>
.attractors {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.attractors-title {
  margin: 0;
  font-size: 0.85em;
  font-weight: normal;
  color: #aaa;
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
}

.attractor {
  border: 1px solid #26262e;
  border-radius: 4px;
  background: #1c1c22;
  padding: 6px;
}

.attractor-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.select {
  flex: 1;
  text-align: left;
  background: #22222a;
  color: #aaa;
  border: 1px solid #3a3a44;
  border-radius: 4px;
  padding: 3px 8px;
  cursor: pointer;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.select.selected {
  color: #8bf;
  border-color: #8bf;
}

.pos {
  color: #666;
  font-variant-numeric: tabular-nums;
}

.delete {
  background: none;
  border: none;
  color: #777;
  cursor: pointer;
  padding: 2px 4px;
}

.delete:hover {
  color: #e77;
}

.sliders {
  margin-top: 6px;
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0;
}

.row label {
  flex: 1;
  color: #aaa;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.row input[type="range"] {
  width: 110px;
}

.row output {
  width: 52px;
  text-align: right;
  color: #8bf;
}

.empty {
  margin: 4px 0;
  color: #555;
  text-transform: uppercase;
  letter-spacing: var(--track-tight);
}

.add {
  align-self: flex-start;
  background: #22222a;
  color: #ddd;
  border: 1px solid #3a3a44;
  border-radius: 4px;
  padding: 4px 10px;
  cursor: pointer;
}
</style>
