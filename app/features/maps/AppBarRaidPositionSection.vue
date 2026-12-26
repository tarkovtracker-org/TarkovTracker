<template>
  <div class="space-y-2.5" data-testid="app-bar-raid-position">
    <div class="flex items-center justify-between gap-2">
      <h3 v-if="!embedded" class="text-surface-100 flex items-center gap-2 font-semibold">
        <UIcon name="i-mdi-crosshairs-gps" class="text-surface-400 size-4 shrink-0" />
        {{ t('maps.raid_position.screenshot_title') }}
      </h3>
      <p v-else class="text-surface-400 min-w-0 truncate text-xs">
        {{ folderLabel }}
      </p>
      <UBadge :color="badgeColor" variant="subtle" size="xs">
        {{ statusLabel }}
      </UBadge>
    </div>
    <component
      :is="embedded ? 'div' : 'details'"
      v-if="watcherStatus !== 'unlinked'"
      class="group open:space-y-2"
      :class="{ '-mt-1.5': !embedded }"
    >
      <summary
        v-if="!embedded"
        class="text-surface-400 hover:text-surface-200 focus-visible:outline-primary-400 flex w-fit max-w-full cursor-pointer items-center gap-1 rounded ps-6 text-xs focus-visible:outline-2"
      >
        <span class="truncate">
          {{ folderLabel }}
        </span>
        <UIcon name="i-mdi-chevron-down" class="size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          :disabled="busy || !session.rememberedFolder.value"
          data-testid="app-bar-raid-position-forget"
          @click="session.forgetFolder()"
        >
          {{ t('maps.raid_position.forget_folder') }}
        </UButton>
        <UButton
          size="xs"
          color="primary"
          variant="soft"
          :disabled="busy || session.status.value === 'connecting'"
          data-testid="app-bar-raid-position-change"
          @click="session.changeFolder()"
        >
          {{ t('app_bar.log_sync.screenshots.change_folder') }}
        </UButton>
      </div>
    </component>
    <div
      v-if="watcherStatus === 'needs_permission'"
      class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
    >
      <p class="text-warning-200">
        {{ t('app_bar.log_sync.screenshots.read_permission_hint') }}
      </p>
      <UButton
        size="xs"
        color="warning"
        variant="solid"
        icon="i-mdi-lock-open-outline"
        data-testid="app-bar-raid-position-resume"
        :disabled="busy || session.status.value === 'connecting'"
        @click="session.resumeWithPermission()"
      >
        {{ t('app_bar.log_sync.screenshots.resume_watching') }}
      </UButton>
    </div>
    <div
      v-if="errorText"
      role="alert"
      class="bg-error-500/10 border-error-500/30 rounded-md border p-2.5 text-xs"
    >
      <p class="text-error-300">{{ errorText }}</p>
    </div>
    <template v-if="watcherStatus === 'unlinked'">
      <p class="text-surface-400 text-xs">
        {{ t('app_bar.log_sync.screenshots.position_hint') }}
      </p>
      <div class="flex justify-end">
        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-mdi-folder-open-outline"
          :disabled="busy"
          data-testid="app-bar-raid-position-choose"
          @click="session.start(true)"
        >
          {{ t('maps.raid_position.choose_folder') }}
        </UButton>
      </div>
    </template>
    <template v-else>
      <USwitch
        v-model="watchToggle"
        size="sm"
        :disabled="busy"
        :label="t('app_bar.log_sync.screenshots.toggle_label')"
        :description="detailLabel"
        data-testid="app-bar-raid-position-toggle"
      />
      <USwitch
        v-if="watcherStatus === 'watching'"
        v-model="follow"
        size="sm"
        :label="t('maps.raid_position.center_on_screenshots')"
        data-testid="app-bar-raid-position-follow"
      />
    </template>
  </div>
</template>
<script setup lang="ts">
  import { raidStatusLabelKey } from '@/features/maps/utils/raidStatusLabelKey';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session, embedded = false } = defineProps<{
    session: RaidPositionSession;
    embedded?: boolean;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const watcherStatus = computed(() => session.watcherStatus.value);
  const busy = computed(() => session.folderStorageBusy.value || session.pickingFolder.value);
  const BADGE_COLORS = {
    unlinked: 'neutral',
    paused: 'neutral',
    needs_permission: 'warning',
    connecting: 'info',
    watching: 'success',
    error: 'error',
  } as const;
  const badgeColor = computed(() => BADGE_COLORS[watcherStatus.value]);
  const statusLabel = computed(() => t(raidStatusLabelKey(watcherStatus.value)));
  const folderLabel = computed(
    () =>
      session.rememberedFolder.value ??
      t(
        embedded
          ? 'maps.raid_position.screenshots_folder'
          : 'app_bar.log_sync.screenshots.manage_folder'
      )
  );
  const hasFolderError = computed(
    () => watcherStatus.value === 'error' || session.folderPickerError.value
  );
  const errorText = computed(() => {
    const storage = session.folderStorageError.value;
    if (storage) return t(`maps.raid_position.${storage}_folder_error`);
    return hasFolderError.value ? t('maps.raid_position.folder_error') : null;
  });
  const timeFormatter = computed(
    () => new Intl.DateTimeFormat(locale.value, { timeStyle: 'medium' })
  );
  const detailLabel = computed(() => {
    if (watcherStatus.value !== 'watching') return undefined;
    const position = session.position.value;
    if (!position) return t('maps.raid_position.waiting');
    return t('maps.raid_position.last_screenshot', {
      time: timeFormatter.value.format(position.capturedAt),
    });
  });
  const watchToggle = computed({
    get: () =>
      ['watching', 'connecting'].includes(watcherStatus.value) || session.watchEnabled.value,
    set: (enabled: boolean) => {
      if (enabled) void session.enableWatching();
      else session.disableWatching();
    },
  });
  const follow = computed({
    get: () => session.follow.value,
    set: (value: boolean) => session.setFollow(value),
  });
</script>
