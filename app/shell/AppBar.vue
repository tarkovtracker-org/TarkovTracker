<template>
  <header
    class="bg-surface-900 @container fixed top-0 right-0 z-30 h-(--shell-bar-h) border-b"
    :class="modeHeaderClass"
  >
    <div
      class="grid h-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-1.5 sm:px-2 lg:grid-cols-[1fr_minmax(0,clamp(200px,calc(100%_-_580px),520px))_1fr] lg:gap-2 lg:px-3"
    >
      <div class="flex items-center gap-0.5 justify-self-start sm:gap-1.5">
        <AppTooltip :text="t('navigation_drawer.toggle')">
          <UButton
            :icon="drawerToggleIcon"
            variant="ghost"
            color="neutral"
            :aria-label="t('navigation_drawer.toggle')"
            :aria-expanded="!isDrawerCollapsed"
            class="size-[34px] shrink-0 justify-center rounded-md"
            @click.stop="changeNavigationDrawer"
          />
        </AppTooltip>
        <span class="bg-surface-700/60 hidden h-4 w-px shrink-0 sm:block" aria-hidden="true" />
        <ProgressSaveStatusIndicator
          v-model:open="syncOpen"
          :on-close-auto-focus="restorePanelFocus"
        />
        <ProgressStorageIndicator v-if="!saveStatusKind" :logged-in="isLoggedIn" />
        <AppBarRaidClock v-if="showRaidClock" />
        <AppBarLogSyncIndicator
          v-model:open="logSyncOpen"
          :on-close-auto-focus="restorePanelFocus"
        />
        <AppTooltip v-if="dataStatus" :text="dataStatus.label">
          <span
            class="flex size-4 shrink-0 items-center justify-center"
            role="status"
            :aria-label="dataStatus.label"
          >
            <UIcon :name="dataStatus.icon" :class="dataStatus.color" class="size-3.5" />
          </span>
        </AppTooltip>
      </div>
      <div class="min-w-0 justify-self-center md:w-full">
        <AppSearch
          :shortcut-parts="omnibarShortcutParts"
          :key-shortcuts="omnibarAriaKeyshortcuts"
        />
      </div>
      <div
        ref="rightControls"
        class="flex max-w-full items-center gap-0.5 justify-self-end sm:gap-1"
        :class="{ 'xl:min-w-0': isLoggedIn }"
      >
        <AppTooltip v-if="!compactUtilities" :text="t('footer.call_to_action.discord')">
          <UButton
            to="https://discord.gg/M8nBgA2sT6"
            target="_blank"
            rel="noopener noreferrer"
            color="neutral"
            variant="ghost"
            icon="i-mdi-discord"
            :aria-label="t('footer.call_to_action.discord')"
            class="size-[34px] shrink-0 justify-center rounded-md"
            data-testid="app-bar-discord"
          />
        </AppTooltip>
        <AppBarActivityButton
          v-if="isLoggedIn"
          v-model:open="activityOpen"
          :show-trigger="!compactUtilities"
          :reference="overflowAnchor"
          :has-unread="activityLogStore.hasUnread"
          :on-close-auto-focus="restorePanelFocus"
        />
        <GlobalHelpLauncher
          v-model:open="helpOpen"
          compact
          :show-trigger="!compactUtilities"
          :reference="overflowAnchor"
          :on-close-auto-focus="restorePanelFocus"
        />
        <AppBarPreferences
          v-if="!isLoggedIn"
          v-model:open="preferencesOpen"
          :logged-in="false"
          :show-trigger="!compactUtilities"
          :show-clock-in-menu="!hasRoomForBarRaidClock"
          :reference="overflowAnchor"
          :on-close-auto-focus="restorePanelFocus"
        />
        <AppBarOverflowMenu
          v-if="compactUtilities"
          ref="overflowMenu"
          :logged-in="isLoggedIn"
          :has-unread="isLoggedIn && activityLogStore.hasUnread"
          @select="openPanel = $event"
        />
        <span
          class="bg-surface-700/60 mx-0.5 hidden h-4 w-px shrink-0 sm:mx-1 sm:block"
          aria-hidden="true"
        />
        <AppBarSupporter
          v-model:open="supportOpen"
          :tier-label="supporterBadgeLabel"
          :icon="supporterBadgeIcon"
          :logged-in="isLoggedIn"
          :anchor="rightControls"
          :on-close-auto-focus="restorePanelFocus"
        />
        <AppBarPreferences
          v-if="isLoggedIn"
          v-model:open="preferencesOpen"
          :logged-in="true"
          :show-clock-in-menu="!hasRoomForBarRaidClock"
          :display-name="userDisplayName"
          :avatar-src="effectiveAvatarSrc"
          :tier-label="supporterBadgeLabel"
          :on-close-auto-focus="restorePanelFocus"
          @avatar-error="handleAvatarError"
        />
        <NuxtLink
          v-else
          to="/login"
          :aria-label="t('app_bar.login_aria')"
          class="font-ui bg-surface-800 hover:bg-surface-700 border-surface-700 text-surface-50 focus-visible:outline-primary-300 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md border text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 xl:w-auto xl:px-3"
        >
          <UIcon name="i-lucide-log-in" class="size-4 shrink-0 xl:hidden" />
          <span class="hidden whitespace-nowrap xl:inline">
            {{ t('app_bar.sign_in') }}
          </span>
        </NuxtLink>
      </div>
    </div>
    <template v-if="appStore.winterEnabled">
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 top-full h-32 bg-linear-to-b from-sky-400/8 to-transparent print:hidden"
      />
      <WinterLights />
    </template>
    <SignOutConfirmModal v-if="isLoggedIn" />
  </header>
</template>
<script setup lang="ts">
  import { useMounted, useWindowSize } from '@vueuse/core';
  import { useKeybinds } from '@/composables/useKeybinds';
  import { useLocaleSwitch } from '@/composables/useLocaleSwitch';
  import { useProgressSaveStatus } from '@/composables/useProgressSaveStatus';
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import { useSupporter } from '@/composables/useSupporter';
  import AppSearch from '@/features/omnibar/AppSearch.vue';
  import AppBarActivityButton from '@/shell/AppBarActivityButton.vue';
  import AppBarLogSyncIndicator from '@/shell/AppBarLogSyncIndicator.vue';
  import AppBarOverflowMenu from '@/shell/AppBarOverflowMenu.vue';
  import AppBarPreferences from '@/shell/AppBarPreferences.vue';
  import AppBarRaidClock from '@/shell/AppBarRaidClock.vue';
  import AppBarSupporter from '@/shell/AppBarSupporter.vue';
  import ProgressStorageIndicator from '@/shell/ProgressStorageIndicator.vue';
  import WinterLights from '@/shell/WinterLights.vue';
  import { useActivityLogStore } from '@/stores/useActivityLogStore';
  import { useAppStore } from '@/stores/useApp';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES } from '@/utils/constants';
  import { DEFAULT_KEYBINDS } from '@/utils/keybinds';
  const COMPACT_UTILITIES_BREAKPOINT_PX = 440;
  // Matches Tailwind `sm:` so narrow bars never squeeze search or login controls.
  const RAID_CLOCK_BAR_MIN_WIDTH_PX = 640;
  const { t, te } = useI18n({ useScope: 'global' });
  type Panel = 'activity' | 'help' | 'log-sync' | 'preferences' | 'support' | 'sync';
  const openPanel = ref<Panel | null>(null);
  const panelModel = (panel: Panel) =>
    computed({
      get: () => openPanel.value === panel,
      set: (open) => {
        if (open) openPanel.value = panel;
        else if (openPanel.value === panel) openPanel.value = null;
      },
    });
  const activityOpen = panelModel('activity');
  const helpOpen = panelModel('help');
  const preferencesOpen = panelModel('preferences');
  const supportOpen = panelModel('support');
  const rightControls = useTemplateRef<HTMLElement>('rightControls');
  const overflowMenu = useTemplateRef<InstanceType<typeof AppBarOverflowMenu>>('overflowMenu');
  const overflowAnchor = computed(() => overflowMenu.value?.anchor ?? undefined);
  const syncOpen = panelModel('sync');
  const logSyncOpen = panelModel('log-sync');
  const { kind: saveStatusKind } = useProgressSaveStatus();
  const restorePanelFocus = (event: Event) => {
    if (openPanel.value) event.preventDefault();
  };
  const appStore = useAppStore();
  const activityLogStore = useActivityLogStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  // Initialize global keyboard shortcuts (Undo/Search defaults: Ctrl+Z/Ctrl+K, user-configurable)
  useKeybinds();
  const getOmnibarShortcutParts = () => {
    const shortcut = preferencesStore.getKeybindOmnibar || DEFAULT_KEYBINDS.omnibar;
    return shortcut.split('+').map((part) => part.trim());
  };
  const omnibarShortcutParts = computed(() =>
    getOmnibarShortcutParts().map((part) => {
      if (part === 'ctrl' || part === 'control') return 'Ctrl';
      if (part === 'alt') return 'Alt';
      if (part === 'shift') return 'Shift';
      if (part === 'meta') return 'Cmd';
      if (part === 'space') return 'Space';
      return part.toUpperCase();
    })
  );
  const omnibarAriaKeyshortcuts = computed(() =>
    getOmnibarShortcutParts()
      .map((part) => {
        if (part === 'ctrl') return 'Control';
        return part.charAt(0).toUpperCase() + part.slice(1);
      })
      .join('+')
  );
  // Saved preferences exist only in the browser, so wait for mount to keep hydration consistent.
  const isMounted = useMounted();
  const { width } = useWindowSize();
  const compactUtilities = computed(() => width.value < COMPACT_UTILITIES_BREAKPOINT_PX);
  const hasRoomForBarRaidClock = computed(() => width.value >= RAID_CLOCK_BAR_MIN_WIDTH_PX);
  const showRaidClock = computed(
    () => isMounted.value && preferencesStore.getShowAppBarClock && hasRoomForBarRaidClock.value
  );
  const currentMode = computed(() => tarkovStore.getCurrentGameMode());
  const modeHeaderClass = computed(() => {
    if (currentMode.value === GAME_MODES.PVE) return 'border-pve-700/60';
    if (currentMode.value === GAME_MODES.SEASONAL) {
      return 'border-warning-700/60';
    }
    return 'border-pvp-700/60';
  });
  const { activeTier, isActiveStatus } = useSupporter();
  const supporterTier = computed(() =>
    isLoggedIn.value && isActiveStatus.value ? activeTier.value : null
  );
  const supporterBadgeLabel = computed(() => {
    const tier = supporterTier.value;
    if (!tier) return '';
    if (tier === 'supporter') {
      return t('common.supporter', 'Supporter');
    }
    const tierKey = `page.supporter.tier_${tier}_name`;
    if (te(tierKey)) {
      return t(tierKey);
    }
    return tier.charAt(0).toUpperCase() + tier.slice(1);
  });
  const supporterBadgeIcon = computed(() => {
    switch (supporterTier.value) {
      case 'chad':
        return 'i-mdi-diamond';
      case 'timmy':
        return 'i-mdi-star';
      case 'scav':
        return 'i-mdi-shield-star';
      default:
        return 'i-lucide-heart';
    }
  });
  const { $supabase } = useNuxtApp();
  const isLoggedIn = computed(() => $supabase.user?.loggedIn ?? false);
  watch([isLoggedIn, () => $supabase.user?.id], () => {
    openPanel.value = null;
    overflowMenu.value?.clearPending();
  });
  const avatarSrc = computed(() => {
    return preferencesStore.getStreamerMode || !$supabase.user.avatarUrl
      ? '/img/default-avatar.svg'
      : $supabase.user.avatarUrl;
  });
  const avatarFailed = ref(false);
  const effectiveAvatarSrc = computed(() =>
    avatarFailed.value ? '/img/default-avatar.svg' : avatarSrc.value
  );
  function handleAvatarError() {
    avatarFailed.value = true;
  }
  watch(avatarSrc, () => {
    avatarFailed.value = false;
  });
  const userDisplayName = computed(() => {
    const fallbackLabel = t('app_bar.user_label');
    const hiddenLabel = t('app_bar.hidden_label');
    if (preferencesStore.getStreamerMode) return hiddenLabel;
    const displayName = tarkovStore.getDisplayName();
    if (displayName && displayName.trim() !== '') {
      return displayName;
    }
    return $supabase.user.displayName || $supabase.user.username || fallbackLabel;
  });
  const { belowMd } = useSharedBreakpoints();
  const isDrawerCollapsed = computed(() => {
    if (belowMd.value) {
      return !appStore.mobileDrawerExpanded;
    }
    return appStore.drawerRail;
  });
  const drawerToggleIcon = computed(() => {
    if (belowMd.value) return 'i-lucide-menu';
    return isDrawerCollapsed.value ? 'i-lucide-panel-left-open' : 'i-lucide-panel-left-close';
  });
  const { pending: localeSwitchPending, error: dataError } = useLocaleSwitch();
  const isLoadingData = computed(
    () => metadataStore.loading || metadataStore.hideoutLoading || localeSwitchPending.value
  );
  const dataStatus = computed(() => {
    if (dataError.value) {
      return {
        label: t('app_bar.error_loading'),
        icon: 'i-lucide-database-zap',
        color: 'text-error-500 light:text-error-800',
      };
    }
    if (isLoadingData.value) {
      return {
        label: t('app_bar.loading'),
        icon: 'i-lucide-loader-circle',
        color: 'text-primary-500 light:text-primary-800 animate-spin',
      };
    }
    return null;
  });
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && appStore.mobileDrawerExpanded && belowMd.value) {
      event.preventDefault();
      appStore.setMobileDrawerExpanded(false);
    }
  }
  onMounted(() => {
    document.addEventListener('keydown', handleKeydown);
  });
  onUnmounted(() => {
    document.removeEventListener('keydown', handleKeydown);
  });
  function changeNavigationDrawer() {
    if (belowMd.value) {
      appStore.toggleMobileDrawerExpanded();
    } else {
      appStore.toggleDrawerRail();
    }
  }
</script>
