<template>
  <div class="mx-auto w-full max-w-350 min-w-0 px-3 py-6 sm:px-6">
    <TraderHub v-slot="{ trader }">
      <TraderOverview :key="trader.id" :trader="trader" />
    </TraderHub>
  </div>
</template>
<script setup lang="ts">
  definePageMeta({ usesWindowScroll: true });
</script>
