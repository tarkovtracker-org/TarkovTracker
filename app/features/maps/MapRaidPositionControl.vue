<template>
  <UPopover
    v-if="session?.supported.value"
    arrow
    :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
  >
    <button
      type="button"
      data-testid="map-raid-position-toggle"
      :aria-label="t('maps.raid_position.title')"
      class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
      :class="active ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
    >
      <UIcon name="i-mdi-crosshairs-gps" class="size-4 shrink-0" />
      <span class="hidden whitespace-nowrap @min-[30rem]:inline">
        {{ t('maps.raid_position.title') }}
      </span>
    </button>
    <template #content>
      <div class="w-72 max-w-[calc(100vw-2rem)] space-y-3 p-3">
        <p class="text-surface-100 text-sm font-semibold">{{ t('maps.raid_position.title') }}</p>
        <p class="text-surface-400 text-xs">{{ t('maps.raid_position.instructions') }}</p>
        <p v-if="status === 'error'" role="alert" class="text-error-400 text-xs">
          {{ t('maps.raid_position.folder_error') }}
        </p>
        <p v-if="folderStorageError" role="alert" class="text-error-400 text-xs">
          {{ folderStorageError }}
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
            {{
              position
                ? t('maps.raid_position.last_screenshot', {
                    time: formatCaptureTime(position.capturedAt),
                  })
                : t('maps.raid_position.waiting')
            }}
          </p>
          <USwitch v-model="follow" size="sm" :label="t('maps.raid_position.follow')" />
          <UButton color="neutral" size="xs" variant="soft" @click="session?.stop()">
            {{ t('maps.raid_position.stop') }}
          </UButton>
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
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession | undefined }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const status = computed(() => session?.status.value);
  const position = computed(() => session?.position.value);
  const folderStorageError = computed(() => {
    const error = session?.folderStorageError.value;
    if (!error) return null;
    return error === 'remember'
      ? t('maps.raid_position.remember_folder_error')
      : t('maps.raid_position.forget_folder_error');
  });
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
</script>
