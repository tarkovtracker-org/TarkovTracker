<template>
  <div class="space-y-2.5" data-testid="app-bar-raid-position">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <p v-if="!embedded" class="text-surface-100 font-semibold">
          {{ t('maps.raid_position.title') }}
        </p>
        <p class="text-surface-400 truncate text-xs">
          {{ folderLabel }}
        </p>
      </div>
      <UBadge :color="badgeColor" variant="subtle" size="xs">
        {{ statusLabel }}
      </UBadge>
    </div>
    <div
      v-if="watcherStatus === 'needs_permission'"
      class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
    >
      <p class="text-warning-200">
        {{ t('app_bar.log_sync.screenshots.permission_required_body') }}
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
        {{ t('app_bar.log_sync.screenshots.resume_button') }}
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
        {{ t('app_bar.log_sync.screenshots.unlinked_hint') }}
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
      <div class="border-surface-800 flex items-center justify-between gap-2 border-y py-2">
        <div class="min-w-0">
          <p class="text-surface-200 text-xs font-semibold">
            {{ t('app_bar.log_sync.screenshots.toggle_label') }}
          </p>
          <p class="text-surface-400 text-[11px]" data-testid="app-bar-raid-position-detail">
            {{ detailLabel }}
          </p>
        </div>
        <USwitch
          v-model="watchToggle"
          size="sm"
          :disabled="busy"
          :aria-label="t('app_bar.log_sync.screenshots.toggle_label')"
          data-testid="app-bar-raid-position-toggle"
        />
      </div>
      <div v-if="watcherStatus === 'watching'" class="flex items-center justify-between gap-2">
        <p class="text-surface-200 text-xs font-semibold">
          {{ t('maps.raid_position.follow') }}
        </p>
        <USwitch
          v-model="follow"
          size="sm"
          :aria-label="t('maps.raid_position.follow')"
          data-testid="app-bar-raid-position-follow"
        />
      </div>
      <div class="flex items-center justify-between gap-2">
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
    </template>
  </div>
</template>
<script setup lang="ts">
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
  const statusLabel = computed(() => t(`app_bar.log_sync.status.${watcherStatus.value}`));
  const folderLabel = computed(
    () => session.rememberedFolder.value ?? t('app_bar.log_sync.status.unlinked')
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
  const DETAIL_KEYS = {
    paused: 'app_bar.log_sync.status.paused',
    needs_permission: 'app_bar.log_sync.status.needs_permission',
    connecting: 'app_bar.log_sync.status.connecting',
    error: 'app_bar.log_sync.status.error',
    unlinked: 'app_bar.log_sync.status.unlinked',
  } as const;
  const detailLabel = computed(() => {
    if (watcherStatus.value !== 'watching') return t(DETAIL_KEYS[watcherStatus.value]);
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
