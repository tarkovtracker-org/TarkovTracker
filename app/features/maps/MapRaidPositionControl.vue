<template>
  <UPopover
    v-if="session?.supported.value"
    arrow
    :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
  >
    <button
      type="button"
      data-testid="map-raid-position-toggle"
      :aria-label="triggerLabel"
      class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
      :class="active ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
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
        <p class="text-surface-100 text-sm font-semibold">
          {{ t('maps.raid_position.screenshot_title') }}
        </p>
        <p class="text-surface-400 text-xs">
          {{ t('maps.raid_position.screenshot_instructions') }}
        </p>
        <p v-if="alertMessage" role="alert" class="text-error-400 text-xs">
          {{ alertMessage }}
        </p>
        <UFormField
          :label="t('maps.raid_position.auto_switch')"
          :help="t('maps.raid_position.auto_switch_help')"
          size="xs"
        >
          <USelect v-model="autoSwitchMode" :items="autoSwitchItems" class="w-full" />
        </UFormField>
        <template v-if="active">
          <p
            role="status"
            data-testid="map-raid-position-status"
            class="text-surface-200 text-xs tabular-nums"
          >
            {{ captureStatusText }}
          </p>
          <USwitch
            v-model="follow"
            size="sm"
            :label="t('maps.raid_position.center_on_screenshots')"
          />
          <UButton color="neutral" size="xs" variant="soft" @click="session?.disableWatching()">
            {{ t('maps.raid_position.stop_watching') }}
          </UButton>
          <RaidScreenshotCleanupStatus v-if="session" :session="session" />
        </template>
        <MapRaidPositionConnect v-else-if="session" :session="session" />
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  import MapRaidPositionConnect from '@/features/maps/MapRaidPositionConnect.vue';
  import RaidScreenshotCleanupStatus from '@/features/maps/RaidScreenshotCleanupStatus.vue';
  import { raidStatusLabelKey } from '@/features/maps/utils/raidStatusLabelKey';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession | undefined }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const status = computed(() => session?.status.value);
  const STATUS_DOT_CLASSES: Partial<Record<string, string>> = {
    watching: 'bg-success-400',
    needs_permission: 'bg-warning-400',
    error: 'bg-error-400',
  };
  const statusDotClass = computed(() => STATUS_DOT_CLASSES[session?.watcherStatus.value ?? '']);
  const triggerLabel = computed(() => {
    const title = t('maps.raid_position.screenshot_title');
    if (!session || !statusDotClass.value) return title;
    return `${title}: ${t(raidStatusLabelKey(session.watcherStatus.value))}`;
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
  const autoSwitchMode = computed({
    get: () => session?.autoSwitchMode.value ?? 'off',
    set: (value) => {
      session?.setAutoSwitchMode(value);
    },
  });
  const autoSwitchItems = computed(() => [
    { value: 'off', label: t('maps.raid_position.auto_switch_off') },
    { value: 'raid_start', label: t('maps.raid_position.auto_switch_raid_start') },
    { value: 'screenshot', label: t('maps.raid_position.auto_switch_screenshot') },
  ]);
  const active = computed(() => status.value === 'watching');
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
