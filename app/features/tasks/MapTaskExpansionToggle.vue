<template>
  <div v-if="count > 1" class="mb-3 flex items-center justify-between gap-2">
    <h3 class="text-surface-200 text-sm font-medium">
      {{ t('page.tasks.task_list_count', { count }) }}
    </h3>
    <UButton
      data-testid="map-task-expansion"
      color="neutral"
      variant="ghost"
      size="sm"
      :icon="hasExpanded ? 'i-mdi-unfold-less-horizontal' : 'i-mdi-unfold-more-horizontal'"
      @click="$emit('toggle')"
    >
      {{ hasExpanded ? t('page.tasks.collapse_all') : t('page.tasks.expand_all') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  defineProps<{ count: number; hasExpanded: boolean }>();
  defineEmits<{ toggle: [] }>();
  const { t } = useI18n();
</script>
