<template>
  <template v-if="state === 'loading'">
    <tr v-for="index in skeletonRows" :key="`skeleton-${index}`" aria-hidden="true">
      <td class="px-2 py-3 sm:px-3">
        <div
          class="bg-surface-700/60 ml-auto h-3 w-6 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      </td>
      <td class="px-2 py-3 sm:px-3">
        <div
          class="bg-surface-700/60 h-3 max-w-full animate-pulse rounded-sm motion-reduce:animate-none"
          :class="NAME_SKELETON_WIDTHS[index % NAME_SKELETON_WIDTHS.length]"
        />
      </td>
      <td v-if="showRaids" class="hidden px-2 py-3 sm:table-cell sm:px-3">
        <div
          class="bg-surface-700/60 ml-auto h-3 w-10 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      </td>
      <td class="px-2 py-3 sm:px-3">
        <div
          class="bg-surface-700/60 ml-auto h-3 w-12 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      </td>
      <td class="hidden px-3 py-3 lg:table-cell">
        <div
          class="bg-surface-700/60 ml-auto h-3 w-14 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      </td>
    </tr>
  </template>
  <tr v-else>
    <td :colspan="columnCount" class="px-4 py-10">
      <div class="flex flex-col items-center gap-3 text-center">
        <UIcon :name="noticeIcon" class="text-muted size-8" aria-hidden="true" />
        <div class="space-y-1">
          <p class="text-surface-100 text-sm font-medium">{{ noticeTitle }}</p>
          <p v-if="noticeDescription" class="text-surface-400 text-xs">
            {{ noticeDescription }}
          </p>
        </div>
        <UButton
          v-if="noticeAction"
          color="neutral"
          variant="soft"
          size="sm"
          :icon="actionIcon"
          :label="noticeAction"
          @click="onNoticeAction"
        />
      </div>
    </td>
  </tr>
</template>
<script setup lang="ts">
  import type { LeaderboardTableState } from '@/features/leaderboards/types';
  const props = defineProps<{
    state: LeaderboardTableState;
    showRaids: boolean;
    columnCount: number;
    noticeTitle: string | undefined;
    noticeDescription: string | undefined;
    noticeAction: string | undefined;
  }>();
  const emit = defineEmits<{ retry: []; clearSearch: [] }>();
  const isError = computed(() => props.state === 'error');
  const noticeIcon = computed(() =>
    isError.value ? 'i-mdi-cloud-alert-outline' : 'i-mdi-account-search-outline'
  );
  const actionIcon = computed(() => (isError.value ? 'i-mdi-refresh' : 'i-mdi-close'));
  function onNoticeAction() {
    if (isError.value) emit('retry');
    else emit('clearSearch');
  }
  const skeletonRows = 12;
  const NAME_SKELETON_WIDTHS = ['w-40', 'w-28', 'w-52', 'w-36', 'w-32', 'w-44'];
</script>
