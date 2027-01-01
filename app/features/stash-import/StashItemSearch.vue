<template>
  <div class="relative">
    <UIcon
      name="i-mdi-magnify"
      class="text-surface-400 pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
    />
    <input
      v-model="query"
      type="search"
      class="bg-surface-950 border-surface-600 focus:border-primary-400 w-full rounded-md border py-2 pr-2 pl-8 text-sm outline-none"
      :placeholder="$t('stash_import.search_item')"
      :aria-label="$t('stash_import.search_item')"
    />
  </div>
</template>
<script setup lang="ts">
  const query = defineModel<string>({ required: true });
</script>
