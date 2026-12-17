<template>
  <div class="w-[min(20rem,calc(100vw-1rem))] p-4">
    <div class="border-surface-700 mb-3 flex items-center justify-between border-b pb-2">
      <div class="flex items-center gap-2">
        <UIcon name="i-lucide-bell" class="text-primary-400 h-4 w-4" />
        <h3 class="text-surface-50 text-sm font-semibold">
          {{ t('common.activity_log', 'Activity Log') }}
        </h3>
      </div>
      <div class="flex gap-2">
        <UButton
          v-if="activityLogStore.hasUnread"
          variant="ghost"
          color="neutral"
          size="xs"
          class="text-xs"
          @click="activityLogStore.markAllAsRead"
        >
          {{ t('activity_log.mark_read', 'Mark read') }}
        </UButton>
      </div>
    </div>
    <div v-if="entries.length === 0" class="text-surface-400 py-8 text-center text-xs sm:text-sm">
      {{ t('activity_log.empty', 'No activity recorded yet.') }}
    </div>
    <div v-else class="max-h-80 space-y-2 overflow-y-auto pr-1">
      <div
        v-for="entry in entries"
        :key="entry.id"
        class="border-surface-800/80 bg-surface-950/40 hover:bg-surface-800/40 rounded-xl border p-2.5 transition-colors"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-surface-400 text-[10px] font-medium">
            {{ formatTimestamp(entry.timestamp) }}
          </span>
          <UBadge
            :color="sourceBadgeColor(entry.source)"
            variant="soft"
            size="xs"
            class="text-[10px]"
          >
            {{ sourceBadgeLabel(entry.source) }}
          </UBadge>
        </div>
        <ActivityLogApiEntry
          v-if="entry.source === 'api'"
          :metadata="entry.metadata"
          @navigate="navigateToTask"
        />
        <!-- Manual Entry -->
        <template v-else>
          <p class="text-surface-100 mt-1 text-xs font-medium">
            {{ entry.title }}
          </p>
          <p v-if="entry.details" class="text-surface-400 mt-0.5 text-[11px] leading-snug">
            {{ entry.details }}
          </p>
        </template>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import ActivityLogApiEntry from '@/shell/ActivityLogApiEntry.vue';
  import { useActivityLogStore } from '@/stores/useActivityLogStore';
  const activityLogStore = useActivityLogStore();
  const route = useRoute();
  const router = useRouter();
  const { t, locale } = useI18n({ useScope: 'global' });
  const entries = computed(() => activityLogStore.allEntries);
  const navigateToTask = async (taskId: string) => {
    await router.replace({
      path: '/tasks',
      query: {
        ...route.query,
        highlightObjective: undefined,
        task: taskId,
      },
    });
  };
  const sourceBadgeColor = (source: string) => (source === 'api' ? 'info' : 'primary');
  const sourceBadgeLabel = (source: string) =>
    source === 'api' ? t('activity_log.badge_api', 'API Sync') : t('common.manual', 'Manual');
  const formatTimestamp = (timestamp: number): string => {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return t('common.unknown', 'Unknown');
    return date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' });
  };
</script>
