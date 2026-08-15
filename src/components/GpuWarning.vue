<script setup lang="ts">
defineProps<{ title: string; text: string; overlay?: boolean }>();
</script>

<template>
  <div class="warning" :class="{ overlay }" role="alert">
    <h2>{{ title }}</h2>
    <p>{{ text }}</p>
  </div>
</template>

<style scoped>
.warning {
  max-width: 420px;
  margin: 64px auto;
  padding: 24px;
  border: 1px solid #4a3a3a;
  border-radius: 8px;
  background: #1a1414;
  text-align: center;
}

.warning.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  margin: auto;
  height: fit-content;
  background: #101014f0;
}

h2 {
  margin: 0 0 8px;
  font-weight: normal; /* single-weight font; emphasis via caps */
  color: #e77;
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
}

p {
  margin: 0;
  color: #aa8;
}
</style>
