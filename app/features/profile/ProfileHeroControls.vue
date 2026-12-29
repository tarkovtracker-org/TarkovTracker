<template>
  <div class="flex w-full shrink-0 flex-col gap-2.5 lg:w-auto lg:min-w-75 lg:items-end">
    <div
      class="border-line bg-surface-950/60 grid w-full grid-cols-4 overflow-hidden rounded-md border"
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
        class="flex min-h-8 min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-semibold uppercase transition-colors last:col-span-2 focus:z-10 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:flex-row"
        :class="[item.focusClass, item.activeClass]"
        @click="emit('selectMode', item.mode)"
      >
        <GameModeBadge :active="selectedMode === item.mode" :mode="item.mode" class="-my-1" />
        <span class="min-w-0 leading-none wrap-anywhere">
          {{ item.label }}
          <SeasonIdentity v-if="item.mode === GAME_MODES.SEASONAL" class="font-ui" />
        </span>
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
    <div
      v-if="profileAccess"
      class="text-surface-400 flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-[11px] lg:justify-end"
    >
      <span
        :title="accessDescription"
        class="text-surface-300 inline-flex items-center gap-1.5 font-medium"
        data-testid="profile-access"
      >
        <UIcon :name="statusIcon" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ accessLabel }}
      </span>
      <button
        v-if="canShareProfile"
        type="button"
        class="hover:text-surface-200 focus-visible:ring-primary-400 rounded-sm underline underline-offset-2 focus:outline-hidden focus-visible:ring-2"
        @click="emit('copyLink')"
      >
        {{ t('page.profile.copy_profile_link', 'Copy profile link') }}
      </button>
      <NuxtLink
        v-else-if="canCustomize"
        to="/settings#account"
        class="text-primary-300 hover:text-primary-200 light:text-primary-700 underline underline-offset-2"
      >
        {{ t('page.profile.account_settings_link', 'Account Settings') }}
      </NuxtLink>
    </div>
  </div>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import SeasonIdentity from '@/components/SeasonIdentity.vue';
  import { ACTIVE_SEASON_UI, GAME_MODES, type GameMode } from '@/utils/constants';
  const props = defineProps<{
    selectedMode: GameMode;
    pvpToggleClass: string;
    pveToggleClass: string;
    seasonalToggleClass: string;
    canSelectMode: (mode: GameMode) => boolean;
    canCustomize: boolean;
    canShare: boolean;
    canShareProfile: boolean;
    profileAccess: 'public' | 'private' | null;
  }>();
  const emit = defineEmits<{
    selectMode: [mode: GameMode];
    openCustomize: [];
    openShare: [];
    copyLink: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const isPublic = computed(() => props.profileAccess === 'public');
  const statusIcon = computed(() => (isPublic.value ? 'i-lucide-globe' : 'i-lucide-lock'));
  const accessLabel = computed(() =>
    isPublic.value
      ? t('settings.profile_sharing.public', 'Public')
      : t('settings.profile_sharing.private', 'Private')
  );
  const accessDescription = computed(() =>
    isPublic.value
      ? t(
          'page.profile.share_public_enabled',
          'This mode is public. Anyone with the link can view it.'
        )
      : t('page.profile.share_private_enabled', 'This mode is private.')
  );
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
      label: t('game_settings.seasonal_label', 'Seasonal'),
      focusClass: ACTIVE_SEASON_UI.focus,
      activeClass: props.seasonalToggleClass,
    },
  ]);
</script>
