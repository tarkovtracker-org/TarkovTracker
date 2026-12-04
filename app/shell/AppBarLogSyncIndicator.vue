<template>
  <UPopover
    v-if="liveSync.supported && liveSync.status !== 'unlinked'"
    v-model:open="open"
    :content="popoverContent"
  >
    <AppTooltip :text="tooltipText">
      <UButton
        color="neutral"
        variant="ghost"
        size="md"
        :aria-label="t('app_bar.log_sync.indicator_aria', { status: statusLabel })"
        class="h-[34px] shrink-0 gap-1.5 rounded-md px-2"
        data-testid="app-bar-log-sync"
        :data-status="liveSync.status"
      >
        <span class="relative flex size-4 items-center justify-center">
          <UIcon name="i-mdi-folder-sync-outline" class="size-4" :class="presentation.iconClass" />
          <span
            class="ring-surface-900 absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
            :class="presentation.dotClass"
          />
        </span>
        <span
          v-if="liveSync.status === 'needs_permission'"
          class="text-warning-300 hidden text-xs font-semibold sm:inline"
        >
          {{ t('app_bar.log_sync.resume_short') }}
        </span>
      </UButton>
    </AppTooltip>
    <template #content>
      <div class="w-[min(22rem,calc(100vw-16px))] space-y-3 p-4 text-sm">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-surface-100 font-semibold">
              {{ t('app_bar.log_sync.title') }}
            </p>
            <p class="text-surface-400 truncate text-xs">
              {{ liveSync.rememberedFolderName }}
              <span v-if="pinnedAccountLabel">· {{ pinnedAccountLabel }}</span>
            </p>
          </div>
          <UBadge :color="presentation.badgeColor" variant="subtle" size="xs">
            {{ statusLabel }}
          </UBadge>
        </div>
        <div
          v-if="liveSync.status === 'needs_permission'"
          class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
        >
          <p class="text-warning-200">
            {{ t('app_bar.log_sync.permission_required_body') }}
          </p>
          <UButton
            size="xs"
            color="warning"
            variant="solid"
            icon="i-mdi-lock-open-outline"
            data-testid="app-bar-log-sync-resume"
            @click="liveSync.resumeWithPermission()"
          >
            {{ t('app_bar.log_sync.resume_button') }}
          </UButton>
        </div>
        <div
          v-if="liveSync.status === 'needs_review' && liveSync.reviewReason === 'multiple_accounts'"
          class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
        >
          <p class="text-warning-200 font-medium">
            {{ t('app_bar.log_sync.select_account_prompt') }}
          </p>
          <div class="flex flex-wrap gap-1.5">
            <UButton
              v-for="accountId in liveSync.detectedAccountIds"
              :key="accountId"
              size="xs"
              color="neutral"
              variant="soft"
              @click="liveSync.selectPinnedAccount(accountId)"
            >
              {{ formatAccountName(accountId) }}
            </UButton>
          </div>
        </div>
        <div
          v-if="liveSync.status === 'needs_review' && liveSync.reviewReason === 'unknown_mode'"
          class="bg-warning-500/10 border-warning-500/30 rounded-md border p-2.5 text-xs"
        >
          <p class="text-warning-200">
            {{ t('app_bar.log_sync.unknown_mode_body') }}
          </p>
        </div>
        <div
          v-if="liveSync.status === 'error' && liveSync.errorMessage"
          class="bg-error-500/10 border-error-500/30 rounded-md border p-2.5 text-xs"
        >
          <p class="text-error-300">{{ liveSync.errorMessage }}</p>
        </div>
        <div class="border-surface-800 flex items-center justify-between gap-2 border-y py-2">
          <div>
            <p class="text-surface-200 text-xs font-semibold">
              {{ t('settings.log_import.live_sync.toggle_label') }}
            </p>
            <p class="text-surface-400 text-[11px]">
              {{ lastCheckedLabel }}
            </p>
          </div>
          <USwitch
            :model-value="liveSync.liveSyncEnabled"
            size="sm"
            :aria-label="t('settings.log_import.live_sync.toggle_label')"
            @update:model-value="onToggleLiveSync"
          />
        </div>
        <div v-if="liveSync.recentUpdates.length > 0" class="space-y-1.5">
          <p class="text-surface-400 text-xs font-semibold">
            {{ t('app_bar.log_sync.recent_updates_title') }}
          </p>
          <ul class="max-h-36 space-y-1 overflow-y-auto text-xs">
            <li
              v-for="entry in liveSync.recentUpdates.slice(0, 5)"
              :key="entry.id"
              class="flex items-center justify-between gap-2"
            >
              <span class="text-surface-200 flex min-w-0 items-center gap-1.5">
                <UIcon
                  :name="statusIcon(entry.status)"
                  :class="statusIconColor(entry.status)"
                  class="size-3.5 shrink-0"
                />
                <span class="truncate">{{ entry.title }}</span>
              </span>
              <span class="text-surface-500 shrink-0 text-[11px] tabular-nums">
                {{ formatTime(entry.syncedAt) }}
              </span>
            </li>
          </ul>
        </div>
        <div class="flex items-center justify-between gap-2 pt-1">
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            icon="i-mdi-sync"
            :loading="liveSync.status === 'syncing'"
            @click="liveSync.syncNow()"
          >
            {{ t('app_bar.log_sync.sync_now_button') }}
          </UButton>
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
  import { eftLogAccountSuffix, useEftLogAccountNames } from '@/composables/useEftLogAccountNames';
  import {
    useEftLogLiveSyncStore,
    type EftLogLiveSyncStatus,
  } from '@/stores/useEftLogLiveSyncStore';
  const props = defineProps<{ onCloseAutoFocus?: (event: Event) => void }>();
  const open = defineModel<boolean>('open', { default: false });
  const { locale, t } = useI18n({ useScope: 'global' });
  const liveSync = useEftLogLiveSyncStore();
  const accountNames = useEftLogAccountNames(() => liveSync.prefs.accountAliases);
  type Presentation = {
    iconClass: string;
    dotClass: string;
    badgeColor: 'success' | 'warning' | 'error' | 'neutral' | 'info';
  };
  const PRESENTATIONS: Record<EftLogLiveSyncStatus, Presentation> = {
    unlinked: { iconClass: 'text-surface-400', dotClass: 'bg-surface-500', badgeColor: 'neutral' },
    paused: { iconClass: 'text-surface-400', dotClass: 'bg-surface-500', badgeColor: 'neutral' },
    needs_permission: {
      iconClass: 'text-warning-400',
      dotClass: 'bg-warning-400',
      badgeColor: 'warning',
    },
    watching: { iconClass: 'text-success-400', dotClass: 'bg-success-400', badgeColor: 'success' },
    syncing: { iconClass: 'text-info-400', dotClass: 'bg-info-400', badgeColor: 'info' },
    needs_review: {
      iconClass: 'text-warning-400',
      dotClass: 'bg-warning-400',
      badgeColor: 'warning',
    },
    error: { iconClass: 'text-error-400', dotClass: 'bg-error-400', badgeColor: 'error' },
  };
  const presentation = computed(() => PRESENTATIONS[liveSync.status] ?? PRESENTATIONS.paused);
  const statusLabel = computed(() => t(`app_bar.log_sync.status.${liveSync.status}`));
  const tooltipText = computed(() => `${t('app_bar.log_sync.title')}: ${statusLabel.value}`);
  const popoverContent = computed(() => ({
    align: 'start' as const,
    sideOffset: 10,
    collisionPadding: 8,
    'aria-label': t('app_bar.log_sync.title'),
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
  function formatAccountName(accountId: string): string {
    const resolved = accountNames.resolve(accountId);
    const suffix = eftLogAccountSuffix(accountId);
    return resolved
      ? t('settings.log_import.account_with_name', { name: resolved.nickname, suffix })
      : t('settings.log_import.account_label', { suffix });
  }
  const pinnedAccountLabel = computed(() =>
    liveSync.pinnedAccountId ? formatAccountName(liveSync.pinnedAccountId) : null
  );
  watch(
    () => [liveSync.pinnedAccountId, ...liveSync.detectedAccountIds],
    (ids) => {
      const valid = ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
      if (valid.length > 0) void accountNames.resolveAccounts(valid);
    },
    { immediate: true }
  );
  const timeFormatter = computed(
    () => new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' })
  );
  const formatTime = (timestamp: number) => timeFormatter.value.format(timestamp);
  const lastCheckedLabel = computed(() => {
    if (!liveSync.lastCheckedAt) return t('app_bar.log_sync.not_checked_yet');
    return t('app_bar.log_sync.last_checked', { time: formatTime(liveSync.lastCheckedAt) });
  });
  function onToggleLiveSync(enabled: boolean) {
    if (enabled) void liveSync.enableLiveSync();
    else liveSync.disableLiveSync();
  }
  function statusIcon(taskStatus: 'completed' | 'started' | 'failed'): string {
    if (taskStatus === 'completed') return 'i-mdi-check-circle';
    if (taskStatus === 'failed') return 'i-mdi-close-circle';
    return 'i-mdi-play-circle';
  }
  function statusIconColor(taskStatus: 'completed' | 'started' | 'failed'): string {
    if (taskStatus === 'completed') return 'text-success-400';
    if (taskStatus === 'failed') return 'text-error-400';
    return 'text-info-400';
  }
</script>
