<template>
  <UPopover v-if="session?.supported.value" arrow :content="contentOptions">
    <button
      type="button"
      data-testid="map-raid-position-toggle"
      :aria-label="triggerLabel"
      class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
      :class="triggerClass"
    >
      <span class="relative flex size-4 shrink-0 items-center justify-center">
        <UIcon name="i-mdi-crosshairs-gps" class="size-4" />
        <span
          v-if="statusDotClass"
          class="ring-surface-900 absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
          :class="statusDotClass"
          data-testid="map-raid-position-dot"
          aria-hidden="true"
        />
      </span>
      <span class="hidden whitespace-nowrap @min-[44rem]:inline">
        {{ t('maps.raid_position.screenshot_title') }}
      </span>
    </button>
    <template #content>
      <div
        class="max-h-(--reka-popover-content-available-height) w-72 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto overscroll-contain p-3"
      >
        <div class="space-y-1.5">
          <div class="flex min-h-7 items-center justify-between gap-2">
            <p class="text-surface-100 flex items-center gap-2 text-xs font-semibold">
              <span
                class="size-2 shrink-0 rounded-full"
                :class="panelDotClass"
                aria-hidden="true"
              />
              {{ statusLabel }}
            </p>
            <UButton
              v-if="active"
              color="neutral"
              size="xs"
              variant="soft"
              icon="i-mdi-stop"
              data-testid="map-raid-position-stop"
              @click="session?.disableWatching()"
            >
              {{ t('maps.raid_position.stop_watching') }}
            </UButton>
          </div>
          <p class="text-surface-300 text-xs">{{ t('maps.raid_position.update_note') }}</p>
          <p
            v-if="active"
            role="status"
            data-testid="map-raid-position-status"
            class="text-surface-200 text-xs tabular-nums"
          >
            {{ captureStatusText }}
          </p>
        </div>
        <p v-if="alertMessage" role="alert" class="text-error-400 text-xs">
          {{ alertMessage }}
        </p>
        <MapRaidPositionConnect v-if="!active" :session="session" />
        <RaidScreenshotCleanupStatus v-else :session="session" />
        <div class="border-line-subtle space-y-3 border-t pt-3">
          <div v-if="active" class="flex items-center justify-between gap-2">
            <USwitch
              v-model="follow"
              size="sm"
              :label="t('maps.raid_position.center_on_screenshots')"
            />
            <MapSettingHelp
              :name="t('maps.raid_position.center_on_screenshots')"
              :lines="[t('maps.raid_position.center_help')]"
            />
          </div>
          <AppBarMapAutoSwitchSection :session="session" :logs-status="liveSync.status" />
        </div>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import AppBarMapAutoSwitchSection from '@/features/maps/AppBarMapAutoSwitchSection.vue';
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  import MapRaidPositionConnect from '@/features/maps/MapRaidPositionConnect.vue';
  import MapSettingHelp from '@/features/maps/MapSettingHelp.vue';
  import RaidScreenshotCleanupStatus from '@/features/maps/RaidScreenshotCleanupStatus.vue';
  import { raidStatusLabelKey } from '@/features/maps/utils/raidStatusLabelKey';
  import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession | undefined }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const liveSync = useEftLogLiveSyncStore();
  const status = computed(() => session?.status.value);
  const STATUS_DOT_CLASSES: Partial<Record<string, string>> = {
    watching: 'bg-success-400',
    needs_permission: 'bg-warning-400',
    error: 'bg-error-400',
  };
  const statusDotClass = computed(() => STATUS_DOT_CLASSES[session?.watcherStatus.value ?? '']);
  const panelDotClass = computed(() => statusDotClass.value ?? 'bg-surface-500');
  const contentOptions = computed(() => ({
    'aria-label': t('maps.raid_position.screenshot_title'),
    align: 'end' as const,
    side: 'bottom' as const,
    sideOffset: 8,
  }));
  const statusLabel = computed(() =>
    t(raidStatusLabelKey(session?.watcherStatus.value ?? 'unlinked'))
  );
  const triggerLabel = computed(() => {
    const title = t('maps.raid_position.screenshot_title');
    return statusDotClass.value ? `${title}: ${statusLabel.value}` : title;
  });
  const position = computed(() => session?.position.value);
  const folderStorageError = computed(() => {
    const error = session?.folderStorageError.value;
    if (!error) return null;
    return error === 'remember'
      ? t('maps.raid_position.remember_folder_error')
      : t('maps.raid_position.forget_folder_error');
  });
  const alertMessage = computed(
    () =>
      folderStorageError.value ??
      (status.value === 'error' ? t('maps.raid_position.folder_error') : null)
  );
  const follow = computed({
    get: () => session?.follow.value ?? false,
    set: (value) => session?.setFollow(value),
  });
  const active = computed(() => status.value === 'watching');
  const triggerClass = computed(() =>
    active.value ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS
  );
  const timeFormatter = computed(
    () => new Intl.DateTimeFormat(locale.value, { timeStyle: 'medium' })
  );
  const formatCaptureTime = (capturedAt: number) => timeFormatter.value.format(capturedAt);
  const captureStatusText = computed(() =>
    position.value
      ? t('maps.raid_position.last_screenshot', {
          time: formatCaptureTime(position.value.capturedAt),
        })
      : t('maps.raid_position.waiting')
  );
</script>
