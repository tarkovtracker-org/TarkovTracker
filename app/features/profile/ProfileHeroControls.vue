<template>
  <div class="flex w-full shrink-0 flex-col gap-2.5 lg:w-auto lg:min-w-75 lg:items-end">
    <div
      class="border-line bg-surface-950/60 flex w-full overflow-hidden rounded-md border"
      role="group"
      :aria-label="t('page.profile.mode_toggle_label')"
    >
      <button
        v-for="item in modeOptions"
        :key="item.mode"
        type="button"
        :aria-pressed="selectedMode === item.mode"
        :disabled="!canSelectMode(item.mode)"
        :data-profile-mode="item.mode"
        class="flex min-h-8 flex-1 items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold uppercase transition-colors focus:z-10 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        :class="[item.focusClass, item.activeClass]"
        @click="emit('selectMode', item.mode)"
      >
        <GameModeBadge :mode="item.mode" class="-my-1" />
        <span class="leading-none">{{ item.label }}</span>
      </button>
    </div>
    <div class="flex w-full flex-wrap items-center justify-end gap-2">
      <UButton
        v-if="canCustomize"
        icon="i-lucide-sliders-horizontal"
        color="neutral"
        variant="soft"
        size="sm"
        @click="emit('openCustomize')"
      >
        {{ t('page.profile.customize_button') }}
      </UButton>
      <UButton
        v-if="canShare"
        icon="i-lucide-share-2"
        color="primary"
        size="sm"
        @click="emit('openShare')"
      >
        {{ t('page.profile.share_button') }}
      </UButton>
    </div>
    <div class="text-surface-400 flex max-w-full items-center gap-1.5 text-[11px]">
      <button
        v-if="canShareProfile"
        type="button"
        class="hover:text-surface-200 inline-flex max-w-full items-center gap-1.5 transition-colors"
        :title="t('page.profile.copy_profile_link')"
        @click="emit('copyLink')"
      >
        <UIcon name="i-lucide-globe" class="h-3.5 w-3.5 shrink-0" />
        <span class="truncate font-mono">{{ shareUrl }}</span>
      </button>
      <template v-else-if="showPrivateSettingsLink">
        <UIcon name="i-lucide-lock" class="h-3.5 w-3.5 shrink-0" />
        <span>{{ t('page.profile.visibility_private_short') }}</span>
        <NuxtLink
          to="/settings#account"
          class="text-primary-300 hover:text-primary-200 light:text-primary-700 underline underline-offset-2"
        >
          {{ t('page.profile.account_settings_link', 'Account Settings') }}
        </NuxtLink>
      </template>
      <template v-else>
        <UIcon :name="statusIcon" class="h-3.5 w-3.5 shrink-0" />
        <span>{{ visibilityLabel }}</span>
      </template>
    </div>
  </div>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { ACTIVE_SEASON_NUMBER, GAME_MODES, type GameMode } from '@/utils/constants';
  const props = defineProps<{
    selectedMode: GameMode;
    pvpToggleClass: string;
    pveToggleClass: string;
    seasonalToggleClass: string;
    canSelectMode: (mode: GameMode) => boolean;
    canCustomize: boolean;
    canShare: boolean;
    canShareProfile: boolean;
    shareUrl: string;
    shareIsPrivate: boolean;
    isViewingSharedProfile: boolean;
    visibilityLabel: string;
  }>();
  const emit = defineEmits<{
    selectMode: [mode: GameMode];
    openCustomize: [];
    openShare: [];
    copyLink: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const showPrivateSettingsLink = computed(
    () => props.shareIsPrivate && !props.isViewingSharedProfile
  );
  const statusIcon = computed(() => (props.shareIsPrivate ? 'i-lucide-lock' : 'i-lucide-globe'));
  const modeOptions = computed(() => [
    {
      mode: GAME_MODES.PVP,
      label: t('common.pvp', 'PvP'),
      focusClass: 'focus:ring-pvp-400',
      activeClass: props.pvpToggleClass,
    },
    {
      mode: GAME_MODES.PVE,
      label: t('common.pve', 'PvE'),
      focusClass: 'focus:ring-pve-400',
      activeClass: props.pveToggleClass,
    },
    {
      mode: GAME_MODES.SEASONAL,
      label: t('profile.season_short', { season: ACTIVE_SEASON_NUMBER }, 'S{season}'),
      focusClass: 'focus:ring-warning-400',
      activeClass: props.seasonalToggleClass,
    },
  ]);
</script>
