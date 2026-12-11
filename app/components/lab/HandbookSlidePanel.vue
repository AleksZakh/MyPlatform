<script setup lang="ts">
defineProps<{ open: boolean }>();
</script>

<template>
  <Transition name="handbook-slide">
    <div v-if="open" class="handbook-slide-panel">
      <div class="handbook-slide-body"><slot /></div>
    </div>
  </Transition>
</template>

<style scoped>
.handbook-slide-panel {
  display: grid;
  grid-template-rows: 1fr;
  flex: 0 0 auto;
  min-width: 0;
  overflow: hidden;
}
.handbook-slide-body {
  min-height: 0;
  min-width: 0;
  max-height: 42vh;
  overflow: auto;
  padding: 2px;
}
.handbook-slide-enter-active, .handbook-slide-leave-active {
  transition: grid-template-rows 180ms ease, opacity 180ms ease;
}
.handbook-slide-enter-from, .handbook-slide-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}
.handbook-slide-enter-active .handbook-slide-body,
.handbook-slide-leave-active .handbook-slide-body { overflow: hidden; }
@media (prefers-reduced-motion: reduce) {
  .handbook-slide-enter-active, .handbook-slide-leave-active { transition: none; }
}
</style>
