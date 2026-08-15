<script setup lang="ts">
const emit = defineEmits<{ create: [] }>();
</script>

<template>
  <figure class="create" data-testid="create-card">
    <button data-testid="create-new" @click="emit('create')">
      <span class="plus">+</span>
      <span class="label">create new</span>
    </button>
  </figure>
</template>

<style scoped>
.create {
  margin: 0;
}

button {
  width: 100%;
  aspect-ratio: 16 / 9;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: none;
  border: 1px dashed #3a3a44;
  border-radius: 6px;
  color: #889;
  cursor: pointer;
}

button:hover {
  border-color: #4a7a9e;
  color: #8bf;
}

.plus {
  font-size: 2em;
  line-height: 1;
}

.label {
  text-transform: uppercase;
  letter-spacing: var(--track-wide);
}
</style>
