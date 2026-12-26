<template>
  <!-- Always takes its space so the clock never shifts when the window opens or closes. -->
  <span
    class="inline-flex h-3 w-3 shrink-0"
    :class="{ invisible: !active }"
    :title="label"
    data-testid="cultist-marker"
  >
    <UIcon name="i-mdi-knife-military" class="text-info-300 h-3 w-3" aria-hidden="true" />
    <span class="sr-only">{{ label }}</span>
  </span>
</template>
<script setup lang="ts">
  const props = defineProps<{ active: boolean; label?: string }>();
  const { t } = useI18n({ useScope: 'global' });
  const label = computed(() => props.label ?? t('page.tasks.map.cultist_window'));
</script>
