<template>
  <nav
    class="flex flex-wrap items-center justify-between gap-3"
    :aria-label="t('page.leaderboards.pagination')"
  >
    <template v-if="compact">
      <p class="text-surface-400 text-xs tabular-nums">
        {{ t('page.leaderboards.page', { page: modelValue, pageCount }) }}
      </p>
      <div class="flex items-center gap-1">
        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-mdi-chevron-left"
          data-testid="leaderboard-page-prev"
          :aria-label="t('page.leaderboards.previous')"
          :disabled="modelValue <= 1"
          @click="goTo(modelValue - 1)"
        />
        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-mdi-chevron-right"
          data-testid="leaderboard-page-next"
          :aria-label="t('page.leaderboards.next')"
          :disabled="modelValue >= pageCount"
          @click="goTo(modelValue + 1)"
        />
      </div>
    </template>
    <template v-else>
      <p class="text-surface-400 text-xs tabular-nums">
        {{
          exactTotal === undefined
            ? t('page.leaderboards.showing_range_bounds', { from, to })
            : t('page.leaderboards.showing_range', {
                from,
                to,
                total: numberFormat.format(exactTotal),
              })
        }}
      </p>
      <UPagination
        :page="modelValue"
        :total="pageCount * pageSize"
        :items-per-page="pageSize"
        :sibling-count="1"
        size="sm"
        show-edges
        @update:page="goTo"
      />
    </template>
  </nav>
</template>
<script setup lang="ts">
  const props = withDefaults(
    defineProps<{
      modelValue: number;
      rowCount: number;
      exactTotal?: number;
      pageSize: number;
      pageCount: number;
      numberFormat: Intl.NumberFormat;
      /** Single-line variant with previous/next controls only. */
      compact?: boolean;
      /** Scrolls back to the table after a page change from the trailing control. */
      scrollTarget?: HTMLElement | null;
    }>(),
    { compact: false, scrollTarget: null, exactTotal: undefined }
  );
  const emit = defineEmits<{ 'update:modelValue': [page: number] }>();
  const { t } = useI18n({ useScope: 'global' });
  const offset = computed(() => (props.modelValue - 1) * props.pageSize);
  const from = computed(() => props.numberFormat.format(props.rowCount ? offset.value + 1 : 0));
  const to = computed(() =>
    props.numberFormat.format(props.rowCount ? offset.value + props.rowCount : 0)
  );
  const goTo = (page: number) => {
    const next = Math.min(Math.max(1, page), Math.max(1, props.pageCount));
    if (next === props.modelValue) return;
    emit('update:modelValue', next);
    if (!props.compact) props.scrollTarget?.scrollIntoView({ block: 'start' });
  };
</script>
