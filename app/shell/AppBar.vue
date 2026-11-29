<template>
  <header
    class="bg-surface-900 @container fixed top-0 right-0 z-30 h-(--shell-bar-h) border-b"
    :class="modeHeaderClass"
  >
    <div
      class="grid h-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-1.5 sm:px-2 lg:grid-cols-[minmax(0,1fr)_clamp(200px,calc(100%_-_580px),520px)_minmax(0,1fr)] lg:gap-2 lg:px-3"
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
        class="flex max-w-full min-w-0 items-center gap-0.5 justify-self-end sm:gap-1"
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
        <UPopover
          v-if="isLoggedIn"
          v-model:open="activityOpen"
          :reference="compactUtilities ? (overflowAnchor ?? undefined) : undefined"
          :content="activityContent"
        >
          <template v-if="!compactUtilities" #default>
            <AppTooltip :text="t('common.activity_log')" :disabled="activityOpen">
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-lucide-bell"
                :aria-label="t('common.activity_log')"
                class="relative size-[34px] shrink-0 justify-center rounded-md"
              >
                <span
                  v-if="activityLogStore.hasUnread"
                  aria-hidden="true"
                  class="bg-supporter-500 ring-surface-900 absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2"
                />
              </UButton>
            </AppTooltip>
          </template>
          <template #content><ActivityLogPanel /></template>
        </UPopover>
        <span v-if="isLoggedIn && activityLogStore.hasUnread" class="sr-only" aria-live="polite">
          {{ t('activity_log.unread_indicator') }}
        </span>
        <GlobalHelpLauncher
          v-model:open="helpOpen"
          compact
          :show-trigger="!compactUtilities"
          :reference="overflowAnchor ?? undefined"
          :on-close-auto-focus="restorePanelFocus"
        />
        <AppBarPreferences
          v-if="!isLoggedIn"
          v-model:open="preferencesOpen"
          :logged-in="false"
          :show-trigger="!compactUtilities"
          :reference="overflowAnchor ?? undefined"
          :on-close-auto-focus="restorePanelFocus"
        />
        <span v-if="compactUtilities" ref="overflowAnchor" class="inline-flex">
          <AppTooltip :text="t('common.more')">
            <UDropdownMenu :modal="false" :items="overflowMenuItems" :content="overflowMenuContent">
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-lucide-ellipsis"
                :aria-label="t('common.more')"
                class="relative size-[34px] shrink-0 justify-center rounded-md"
              >
                <span
                  v-if="isLoggedIn && activityLogStore.hasUnread"
                  aria-hidden="true"
                  class="bg-supporter-500 ring-surface-900 absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2"
                />
              </UButton>
            </UDropdownMenu>
          </AppTooltip>
        </span>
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
    <SignOutConfirmModal v-if="isLoggedIn" />
  </header>
</template>
<script setup lang="ts">
  import { useWindowSize } from '@vueuse/core';
  import { useKeybinds } from '@/composables/useKeybinds';
  import { useLocaleSwitch } from '@/composables/useLocaleSwitch';
  import { useProgressSaveStatus } from '@/composables/useProgressSaveStatus';
  import { useSupporter } from '@/composables/useSupporter';
  import AppSearch from '@/features/omnibar/AppSearch.vue';
  import AppBarPreferences from '@/shell/AppBarPreferences.vue';
  import AppBarSupporter from '@/shell/AppBarSupporter.vue';
  import ProgressStorageIndicator from '@/shell/ProgressStorageIndicator.vue';
  import { useActivityLogStore } from '@/stores/useActivityLogStore';
  import { useAppStore } from '@/stores/useApp';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES } from '@/utils/constants';
  import { DEFAULT_KEYBINDS } from '@/utils/keybinds';
  import { SHELL_DESKTOP_BREAKPOINT_PX } from '@/utils/shellConfig';
  import type { DropdownMenuItem } from '@nuxt/ui';
  const COMPACT_UTILITIES_BREAKPOINT_PX = 440;
  const { t, te } = useI18n({ useScope: 'global' });
  type Panel = 'activity' | 'help' | 'preferences' | 'support' | 'sync';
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
  const overflowAnchor = useTemplateRef<HTMLElement>('overflowAnchor');
  let selectedOverflowPanel: 'activity' | 'help' | 'preferences' | null = null;
  function openOverflowPanel(event: Event) {
    if (!selectedOverflowPanel) return;
    event.preventDefault();
    openPanel.value = selectedOverflowPanel;
    selectedOverflowPanel = null;
  }
  const overflowMenuContent = {
    align: 'end' as const,
    sideOffset: 8,
    onCloseAutoFocus: openOverflowPanel,
  };
  const syncOpen = panelModel('sync');
  const { kind: saveStatusKind } = useProgressSaveStatus();
  const restorePanelFocus = (event: Event) => {
    if (openPanel.value) event.preventDefault();
  };
  const activityContent = computed(() => ({
    align: 'end' as const,
    sideOffset: 8,
    collisionPadding: 8,
    'aria-label': t('common.activity_log'),
    onCloseAutoFocus: restorePanelFocus,
  }));
  const appStore = useAppStore();
  const activityLogStore = useActivityLogStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const ActivityLogPanel = defineAsyncComponent(() => import('@/shell/ActivityLogPanel.vue'));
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
    selectedOverflowPanel = null;
  });
  const overflowMenuItems = computed<DropdownMenuItem[][]>(() => {
    const primaryItem: DropdownMenuItem = isLoggedIn.value
      ? {
          icon: 'i-lucide-bell',
          label: t('common.activity_log'),
          onSelect: () => {
            selectedOverflowPanel = 'activity';
          },
        }
      : {
          icon: 'i-lucide-sliders-horizontal',
          label: t('app_bar.preferences'),
          onSelect: () => {
            selectedOverflowPanel = 'preferences';
          },
        };
    return [
      [
        primaryItem,
        {
          icon: 'i-lucide-circle-help',
          label: t('app_bar.help_community_aria'),
          onSelect: () => {
            selectedOverflowPanel = 'help';
          },
        },
      ],
      [
        {
          icon: 'i-mdi-discord',
          label: t('footer.call_to_action.discord'),
          to: 'https://discord.gg/M8nBgA2sT6',
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      ],
    ];
  });
  const avatarSrc = computed(() => {
    return preferencesStore.getStreamerMode || !$supabase.user.photoURL
      ? '/img/default-avatar.svg'
      : $supabase.user.photoURL;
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
  const { width } = useWindowSize();
  const compactUtilities = computed(() => width.value < COMPACT_UTILITIES_BREAKPOINT_PX);
  const mdAndDown = computed(() => width.value < SHELL_DESKTOP_BREAKPOINT_PX);
  const isDrawerCollapsed = computed(() => {
    if (mdAndDown.value) {
      return !appStore.mobileDrawerExpanded;
    }
    return appStore.drawerRail;
  });
  const drawerToggleIcon = computed(() => {
    if (mdAndDown.value) return 'i-lucide-menu';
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
    if (event.key === 'Escape' && appStore.mobileDrawerExpanded && mdAndDown.value) {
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
    if (mdAndDown.value) {
      appStore.toggleMobileDrawerExpanded();
    } else {
      appStore.toggleDrawerRail();
    }
  }
</script>
