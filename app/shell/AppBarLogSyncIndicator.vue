<template>
  <UPopover v-model:open="open" :content="popoverContent">
    <AppTooltip :text="tooltipText">
      <UButton
        color="neutral"
        variant="ghost"
        size="md"
        :aria-label="t('app_bar.log_sync.indicator_aria', { status: summaryLabel })"
        class="h-8.5 shrink-0 gap-1.5 rounded-md px-2"
        data-testid="app-bar-log-sync"
        :data-status="logsStatus"
        :data-raid-status="raidStatus"
      >
        <span
          class="relative flex size-4 items-center justify-center"
          data-testid="app-bar-logs-indicator"
          aria-hidden="true"
        >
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
          class="relative flex size-4 items-center justify-center"
          data-testid="app-bar-raid-position-indicator"
          aria-hidden="true"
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
      <div
        class="font-ui max-h-(--reka-popper-available-height) w-88 max-w-(--reka-popper-available-width) overflow-y-auto overscroll-contain text-sm"
      >
        <div class="space-y-3 px-4 py-3">
          <AppBarLogsSection
            v-if="liveSync.supported"
            :badge-color="logsPresentation.badgeColor"
            :active-raid-map-name="activeRaidMapName"
          />
          <EftFolderAccessHint v-else @navigate="open = false" />
        </div>
        <div v-if="raidSupported" class="border-surface-800 space-y-3 border-t px-4 py-3">
          <AppBarRaidPositionSection :session="raidPosition!" />
          <p class="text-surface-400 text-xs">{{ t('maps.raid_position.update_note') }}</p>
          <AppBarMapAutoSwitchSection
            compact
            :session="raidPosition!"
            :logs-status="liveSync.status"
          />
        </div>
        <div
          class="border-surface-800 flex items-center justify-between gap-2 border-t px-4 py-2.5"
        >
          <NuxtLink
            v-if="raidSupported"
            to="/tasks/maps"
            class="text-info-300 hover:text-info-200 inline-flex min-h-6 items-center gap-1.5 text-xs font-medium hover:underline"
            @click="open = false"
          >
            <UIcon name="i-mdi-map-outline" class="size-4" />
            {{ t('app_bar.log_sync.open_maps') }}
          </NuxtLink>
          <span v-else />
          <NuxtLink
            to="/settings#imports"
            prefetch-on="interaction"
            class="text-info-300 hover:text-info-200 inline-flex min-h-6 items-center gap-1.5 text-xs font-medium hover:underline"
            @click="open = false"
          >
            <UIcon name="i-mdi-cog-outline" class="size-4" />
            {{
              t(
                liveSync.supported
                  ? 'app_bar.log_sync.manage_in_settings'
                  : 'app_bar.log_sync.import_logs_once'
              )
            }}
          </NuxtLink>
        </div>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useMounted } from '@vueuse/core';
  import AppBarMapAutoSwitchSection from '@/features/maps/AppBarMapAutoSwitchSection.vue';
  import AppBarRaidPositionSection from '@/features/maps/AppBarRaidPositionSection.vue';
  import { useOptionalAppRaidPosition } from '@/features/maps/composables/useAppRaidPosition';
  import { raidStatusLabelKey } from '@/features/maps/utils/raidStatusLabelKey';
  import EftFolderAccessHint from '@/features/settings/EftFolderAccessHint.vue';
  import AppBarLogsSection from '@/shell/AppBarLogsSection.vue';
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
  const mounted = useMounted();
  const raidSupported = computed(() => Boolean(raidPosition?.supported.value));
  type WatcherStatus = EftLogLiveSyncStatus | RaidPositionWatcherStatus | 'unsupported';
  function displayStatus(supported: boolean, status: WatcherStatus): WatcherStatus {
    if (!mounted.value) return 'unlinked';
    return supported ? status : 'unsupported';
  }
  const logsStatus = computed(() => displayStatus(liveSync.supported, liveSync.status));
  const raidStatus = computed(() =>
    displayStatus(raidSupported.value, raidPosition?.watcherStatus.value ?? 'unlinked')
  );
  const anyNeedsPermission = computed(
    () => logsStatus.value === 'needs_permission' || raidStatus.value === 'needs_permission'
  );
  const activeRaidMapName = computed(() => raidPosition?.confirmedMapName?.value ?? null);
  type Presentation = {
    iconClass: string;
    dotClass: string;
    badgeColor: 'success' | 'warning' | 'error' | 'neutral' | 'info';
  };
  const INACTIVE: Presentation = {
    iconClass: 'text-surface-400',
    dotClass: 'bg-surface-500',
    badgeColor: 'neutral',
  };
  const PRESENTATIONS: Record<WatcherStatus, Presentation> = {
    unlinked: INACTIVE,
    paused: INACTIVE,
    unsupported: INACTIVE,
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
  const logsPresentation = computed(() => PRESENTATIONS[logsStatus.value]);
  const raidPresentation = computed(() => PRESENTATIONS[raidStatus.value]);
  const summaryLabel = computed(() =>
    [
      t('app_bar.log_sync.summary_logs', {
        status: t(`app_bar.log_sync.status.${logsStatus.value}`),
      }),
      t('app_bar.log_sync.summary_screenshot_position', {
        status: t(raidStatusLabelKey(raidStatus.value)),
      }),
    ].join(' · ')
  );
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
