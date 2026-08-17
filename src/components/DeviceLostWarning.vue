<script setup lang="ts">
import { onScopeDispose, ref } from "vue";
import { renderClient } from "../pipeline/client";
import GpuWarning from "./GpuWarning.vue";

// the one place device loss becomes a warning — any view mounts this overlay
const reason = ref<string | null>(null);
const stop = renderClient.onLost((r) => (reason.value = r));
onScopeDispose(stop);
</script>

<template>
  <GpuWarning v-if="reason" overlay title="GPU device lost" text="Reload to retry." />
</template>
