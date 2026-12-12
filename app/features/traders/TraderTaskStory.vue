<template>
  <TraderNextStep
    v-if="showStory"
    :trader-id="preferences.getTaskTraderView"
    story-only
    class="mb-4"
  />
</template>
<script setup lang="ts">
  import { usePreferencesStore } from '@/stores/usePreferences';
  const props = defineProps<{ isSearching: boolean }>();
  const preferences = usePreferencesStore();
  const showStory = computed(
    () =>
      !props.isSearching &&
      preferences.getTaskPrimaryView === 'traders' &&
      preferences.getTaskUserView === 'self' &&
      preferences.getTaskSecondaryView === 'available'
  );
</script>
