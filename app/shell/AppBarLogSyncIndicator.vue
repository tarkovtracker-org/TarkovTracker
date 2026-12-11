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
      <div class="w-92 max-w-(--reka-popper-available-width) space-y-3 p-4 text-sm">
        <AppBarLogsSection
          v-if="liveSync.supported"
          :badge-color="logsPresentation.badgeColor"
          :active-raid-map-name="activeRaidMapName"
        />
        <EftFolderAccessHint v-else @navigate="open = false" />
        <template v-if="raidSupported">
          <div v-if="liveSync.supported" class="border-surface-800 border-t" />
          <AppBarRaidPositionSection :session="raidPosition!" />
          <div class="border-surface-800 border-t" />
          <AppBarMapAutoSwitchSection :session="raidPosition!" :logs-status="liveSync.status" />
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
  import EftFolderAccessHint from '@/features/settings/EftFolderAccessHint.vue';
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
      t('app_bar.log_sync.summary_position', {
        status: t(`app_bar.log_sync.status.${raidStatus.value}`),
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
