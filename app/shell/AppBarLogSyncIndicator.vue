<template>
  <UPopover v-if="showIndicator" v-model:open="open" :content="popoverContent">
    <AppTooltip :text="tooltipText">
      <UButton
        color="neutral"
        variant="ghost"
        size="md"
        :aria-label="t('app_bar.log_sync.indicator_aria', { status: summaryLabel })"
        class="h-8.5 shrink-0 gap-1.5 rounded-md px-2"
        data-testid="app-bar-log-sync"
        :data-status="liveSync.status"
        :data-raid-status="raidStatus"
      >
        <span v-if="showLogs" class="relative flex size-4 items-center justify-center">
          <UIcon
            name="i-mdi-folder-sync-outline"
            class="size-4"
            :class="logsPresentation.iconClass"
          />
          <span
            class="ring-surface-900 absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
            :class="logsPresentation.dotClass"
          />
        </span>
        <span
          v-if="showRaid"
          class="relative flex size-4 items-center justify-center"
          data-testid="app-bar-raid-position-indicator"
        >
          <UIcon name="i-mdi-crosshairs-gps" class="size-4" :class="raidPresentation.iconClass" />
          <span
            class="ring-surface-900 absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
            :class="raidPresentation.dotClass"
          />
        </span>
        <span
          v-if="anyNeedsPermission"
          class="text-warning-300 hidden text-xs font-semibold sm:inline"
        >
          {{ t('app_bar.log_sync.resume_short') }}
        </span>
      </UButton>
    </AppTooltip>
    <template #content>
      <div class="w-92 max-w-(--reka-popper-available-width) space-y-3 p-4 text-sm">
        <AppBarLogsSection
          :badge-color="logsPresentation.badgeColor"
          :active-raid-map-name="activeRaidMapName"
        />
        <template v-if="showRaidSection">
          <div class="border-surface-800 border-t" />
          <AppBarRaidPositionSection :session="raidPosition!" />
          <div class="border-surface-800 border-t" />
          <AppBarMapAutoSwitchSection
            :session="raidPosition!"
            :logs-watching="liveSync.status === 'watching'"
            :raid-watching="raidStatus === 'watching'"
          />
        </template>
        <div class="flex items-center justify-between gap-2 pt-1">
          <NuxtLink
            v-if="raidSupported"
            to="/tasks/maps"
            class="text-info-300 hover:text-info-200 text-xs font-medium hover:underline"
            @click="open = false"
          >
            {{ t('app_bar.log_sync.open_maps') }}
          </NuxtLink>
          <span v-else />
          <NuxtLink
            to="/settings#imports"
            class="text-info-300 hover:text-info-200 text-xs font-medium hover:underline"
            @click="open = false"
          >
            {{ t('app_bar.log_sync.manage_in_settings') }}
          </NuxtLink>
        </div>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import AppBarLogsSection from '@/shell/AppBarLogsSection.vue';
  import AppBarMapAutoSwitchSection from '@/shell/AppBarMapAutoSwitchSection.vue';
  import AppBarRaidPositionSection from '@/shell/AppBarRaidPositionSection.vue';
  import { useOptionalAppRaidPosition } from '@/shell/useAppRaidPosition';
  import {
    useEftLogLiveSyncStore,
    type EftLogLiveSyncStatus,
  } from '@/stores/useEftLogLiveSyncStore';
  import type { RaidPositionWatcherStatus } from '@/features/maps/composables/useRaidPosition';
  const props = defineProps<{ onCloseAutoFocus?: (event: Event) => void }>();
  const open = defineModel<boolean>('open', { default: false });
  const { t } = useI18n({ useScope: 'global' });
  const liveSync = useEftLogLiveSyncStore();
  const raidPosition = useOptionalAppRaidPosition();
  const raidSupported = computed(() => Boolean(raidPosition?.supported.value));
  const showRaidSection = computed(() => Boolean(raidPosition && raidSupported.value));
  const raidStatus = computed<RaidPositionWatcherStatus>(
    () => raidPosition?.watcherStatus.value ?? 'unlinked'
  );
  const showLogs = computed(() => liveSync.supported && liveSync.status !== 'unlinked');
  const showRaid = computed(() => raidSupported.value && raidStatus.value !== 'unlinked');
  const showIndicator = computed(() => showLogs.value || showRaid.value);
  const anyNeedsPermission = computed(
    () => liveSync.status === 'needs_permission' || raidStatus.value === 'needs_permission'
  );
  const activeRaidMapName = computed(() => raidPosition?.confirmedMapName?.value ?? null);
  type Presentation = {
    iconClass: string;
    dotClass: string;
    badgeColor: 'success' | 'warning' | 'error' | 'neutral' | 'info';
  };
  const PRESENTATIONS: Record<EftLogLiveSyncStatus | RaidPositionWatcherStatus, Presentation> = {
    unlinked: { iconClass: 'text-surface-400', dotClass: 'bg-surface-500', badgeColor: 'neutral' },
    paused: { iconClass: 'text-surface-400', dotClass: 'bg-surface-500', badgeColor: 'neutral' },
    needs_permission: {
      iconClass: 'text-warning-400',
      dotClass: 'bg-warning-400',
      badgeColor: 'warning',
    },
    watching: { iconClass: 'text-success-400', dotClass: 'bg-success-400', badgeColor: 'success' },
    syncing: { iconClass: 'text-info-400', dotClass: 'bg-info-400', badgeColor: 'info' },
    connecting: { iconClass: 'text-info-400', dotClass: 'bg-info-400', badgeColor: 'info' },
    needs_review: {
      iconClass: 'text-warning-400',
      dotClass: 'bg-warning-400',
      badgeColor: 'warning',
    },
    error: { iconClass: 'text-error-400', dotClass: 'bg-error-400', badgeColor: 'error' },
  };
  const logsPresentation = computed(() => PRESENTATIONS[liveSync.status] ?? PRESENTATIONS.paused);
  const raidPresentation = computed(() => PRESENTATIONS[raidStatus.value]);
  const summaryLabel = computed(() => {
    const parts: string[] = [];
    if (showLogs.value) {
      const status = t(`app_bar.log_sync.status.${liveSync.status}`);
      parts.push(t('app_bar.log_sync.summary_logs', { status }));
    }
    if (showRaid.value) {
      const status = t(`app_bar.log_sync.status.${raidStatus.value}`);
      parts.push(t('app_bar.log_sync.summary_position', { status }));
    }
    return parts.join(' · ');
  });
  const tooltipText = computed(
    () => `${t('app_bar.log_sync.combined_title')}: ${summaryLabel.value}`
  );
  const popoverContent = computed(() => ({
    align: 'start' as const,
    sideOffset: 10,
    collisionPadding: 8,
    'aria-label': t('app_bar.log_sync.combined_title'),
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
</script>
