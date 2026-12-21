<template>
  <div class="px-3 py-6 sm:px-6">
    <div class="mx-auto max-w-350">
      <div class="mx-auto max-w-290 space-y-4 lg:space-y-0">
        <PageHeader :title="$t('common.settings')" class="lg:pb-4" />
        <div
          class="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-5 xl:grid-cols-[13.5rem_minmax(0,1fr)] xl:gap-6"
        >
          <aside
            class="bg-surface-950 sticky top-(--shell-bar-h) z-(--z-sticky) mb-3 flex min-w-0 items-center gap-2 py-1.5 lg:top-18 lg:mb-0 lg:block lg:max-h-[calc(100dvh-5.5rem)] lg:space-y-3 lg:overflow-y-auto lg:bg-transparent lg:p-0.5"
          >
            <SettingsFinder :tabs="settingsTabItems" @select="jumpToSetting" />
            <UTabs
              id="settings-tabs"
              :items="settingsTabItems"
              :model-value="activeTab"
              :content="false"
              color="neutral"
              variant="link"
              class="min-w-0 flex-1 lg:hidden"
              :ui="mobileTabsUi"
              @update:model-value="onTabChange"
            />
            <div
              role="tablist"
              aria-orientation="vertical"
              class="bg-surface-900/85 border-line-subtle hidden w-full rounded-xl border p-1.5 shadow-sm lg:block"
              :aria-label="$t('common.settings')"
            >
              <div
                v-for="(group, groupIndex) in settingsTabGroups"
                :key="group.label"
                :class="desktopTabGroupClass(groupIndex)"
              >
                <p
                  aria-hidden="true"
                  class="text-surface-400 px-3 py-1.5 text-xs font-semibold uppercase"
                >
                  {{ group.label }}
                </p>
                <div class="space-y-1">
                  <button
                    v-for="item in group.items"
                    :key="item.value"
                    type="button"
                    :data-testid="`desktop-tab-${item.value}`"
                    class="focus-visible:ring-primary-500/60 flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    :class="desktopTabClass(item.value)"
                    role="tab"
                    :aria-controls="mountedPanelId(item.value)"
                    :aria-selected="activeTab === item.value"
                    :tabindex="desktopTabIndex(item.value)"
                    :aria-current="desktopTabAriaCurrent(item.value)"
                    @keydown.up.prevent="moveDesktopTab($event, -1)"
                    @keydown.down.prevent="moveDesktopTab($event, 1)"
                    @keydown.home.prevent="moveDesktopTab($event, 'first')"
                    @keydown.end.prevent="moveDesktopTab($event, 'last')"
                    @click="onTabChange(item.value)"
                  >
                    <UIcon :name="item.icon" class="h-4 w-4 shrink-0" />
                    <span class="wrap-anywhere">{{ item.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
          <div class="isolate min-w-0">
            <!-- Leave room for the fixed app bar and sticky mobile navigation. -->
            <section
              v-if="visitedTabs.progression"
              v-show="activeTab === 'progression'"
              id="progression"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('settings.tabs.progression')"
            >
              <DisplayNameCard />
              <SkillsCard />
              <ResetProgressCard id="reset-progress" class="scroll-mt-32 lg:scroll-mt-24" />
            </section>
            <section
              v-if="showPrestigePanel"
              v-show="activeTab === 'prestige'"
              id="prestige"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.prestige')"
            >
              <PrestigeCard />
            </section>
            <section
              v-if="visitedTabs.preferences"
              v-show="activeTab === 'preferences'"
              id="preferences"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.preferences')"
            >
              <AppPreferencesCard />
              <TaskDisplayCard id="task-display" class="scroll-mt-32 lg:scroll-mt-24" />
              <MapSettingsCard id="map-settings" class="scroll-mt-32 lg:scroll-mt-24" />
              <div id="keybinds" class="scroll-mt-32 lg:scroll-mt-24">
                <KeybindsCard />
              </div>
            </section>
            <section
              v-if="visitedTabs.account"
              v-show="activeTab === 'account'"
              id="account"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.account')"
            >
              <SettingsAccountPanel />
            </section>
            <section
              v-if="visitedTabs.imports"
              v-show="activeTab === 'imports'"
              id="imports"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('settings.tabs.imports')"
            >
              <DataManagementCard view="imports" :session="dataManagementSession" />
              <RaidPositionSettingsCard id="raid-position" class="scroll-mt-32 lg:scroll-mt-24" />
            </section>
            <section
              v-if="visitedTabs['backup-restore']"
              v-show="activeTab === 'backup-restore'"
              id="backup-restore"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.backup_restore')"
            >
              <DataManagementCard view="backup" :session="dataManagementSession" />
            </section>
            <section
              v-if="visitedTabs.api"
              v-show="activeTab === 'api'"
              id="api"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.api')"
            >
              <ApiTokensCard />
            </section>
            <section
              v-if="visitedTabs['streamer-tools']"
              v-show="activeTab === 'streamer-tools'"
              id="streamer-tools"
              class="scroll-mt-32 space-y-4 lg:scroll-mt-24"
              role="tabpanel"
              :aria-label="$t('common.streamer_tools')"
            >
              <StreamerToolsPanel />
            </section>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import { useSupporterRealtime } from '@/composables/useSupporter';
  import ApiTokensCard from '@/features/settings/ApiTokensCard.vue';
  import AppPreferencesCard from '@/features/settings/AppPreferencesCard.vue';
  import DataManagementCard from '@/features/settings/DataManagementCard.vue';
  import DisplayNameCard from '@/features/settings/DisplayNameCard.vue';
  import KeybindsCard from '@/features/settings/KeybindsCard.vue';
  import MapSettingsCard from '@/features/settings/MapSettingsCard.vue';
  import PrestigeCard from '@/features/settings/PrestigeCard.vue';
  import RaidPositionSettingsCard from '@/features/settings/RaidPositionSettingsCard.vue';
  import ResetProgressCard from '@/features/settings/ResetProgressCard.vue';
  import SettingsAccountPanel from '@/features/settings/SettingsAccountPanel.vue';
  import SettingsFinder from '@/features/settings/SettingsFinder.vue';
  import SkillsCard from '@/features/settings/SkillsCard.vue';
  import TaskDisplayCard from '@/features/settings/TaskDisplayCard.vue';
  import { useDataManagementSession } from '@/features/settings/useDataManagementSession';
  import StreamerToolsPanel from '@/features/streamer-tools/StreamerToolsPanel.vue';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES } from '@/utils/constants';
  import type { TabsProps } from '@nuxt/ui';
  definePageMeta({
    usesWindowScroll: true,
    alias: ['/progression', '/prestige', '/preferences'],
  });
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const router = useRouter();
  useSupporterRealtime();
  const tarkovStore = useTarkovStore();
  type SettingsTabId =
    | 'progression'
    | 'prestige'
    | 'preferences'
    | 'account'
    | 'imports'
    | 'backup-restore'
    | 'api'
    | 'streamer-tools';
  const settingsTabIds = [
    'progression',
    'prestige',
    'preferences',
    'imports',
    'backup-restore',
    'account',
    'api',
    'streamer-tools',
  ] as const;
  const settingsRouteTabs: Partial<Record<string, SettingsTabId>> = {
    '/progression': 'progression',
    '/prestige': 'prestige',
    '/preferences': 'preferences',
    '/account': 'account',
  };
  const settingsTabHashes: Record<SettingsTabId, string> = {
    progression: '#progression',
    prestige: '#prestige',
    preferences: '#preferences',
    account: '#account',
    imports: '#imports',
    'backup-restore': '#backup-restore',
    api: '#api',
    'streamer-tools': '#streamer-tools',
  };
  const nestedTabHashes: Record<string, SettingsTabId> = {
    '#skills': 'progression',
    '#reset-progress': 'progression',
    '#task-display': 'preferences',
    '#map-settings': 'preferences',
    '#eft-logs': 'imports',
    '#raid-position': 'imports',
    '#keybinds': 'preferences',
  };
  const legacyTabHashes: Record<string, SettingsTabId> = {
    '#settings-progression': 'progression',
    '#settings-prestige': 'prestige',
    '#settings-preferences': 'preferences',
    '#settings-account': 'account',
    '#data-management': 'imports',
    '#settings-data-management': 'imports',
    '#settings-imports': 'imports',
    '#settings-backup-restore': 'backup-restore',
    '#settings-skills': 'progression',
  };
  const hashTargetIds: Record<string, string> = {
    '#settings-progression': 'progression',
    '#settings-prestige': 'prestige',
    '#settings-preferences': 'preferences',
    '#settings-account': 'account',
    '#data-management': 'imports',
    '#settings-data-management': 'imports',
    '#settings-imports': 'imports',
    '#settings-backup-restore': 'backup-restore',
    '#settings-skills': 'skills',
  };
  const legacyAccountHashes = new Set(['#settings-account']);
  const dataManagementSession = useDataManagementSession();
  const isSettingsTabId = (value: unknown): value is SettingsTabId => {
    return typeof value === 'string' && settingsTabIds.includes(value as SettingsTabId);
  };
  const shouldRedirectLegacyAccountHash = (path: string, hash: string): boolean => {
    return path === '/settings' && legacyAccountHashes.has(hash);
  };
  const getDefaultTabFromPath = (path: string): SettingsTabId => {
    return settingsRouteTabs[path] ?? 'progression';
  };
  const resolveTabFromHash = (hash: string): SettingsTabId | null => {
    const topLevelMatch = Object.entries(settingsTabHashes).find(([, value]) => value === hash);
    if (topLevelMatch?.[0] && isSettingsTabId(topLevelMatch[0])) {
      return topLevelMatch[0];
    }
    return nestedTabHashes[hash] ?? legacyTabHashes[hash] ?? null;
  };
  const showPrestigeTab = computed(() => tarkovStore.currentGameMode !== GAME_MODES.SEASONAL);
  const canonicalizeTab = (tab: SettingsTabId): SettingsTabId =>
    tab === 'prestige' && !showPrestigeTab.value ? 'progression' : tab;
  const resolveTabFromRoute = (path: string, hash: string): SettingsTabId => {
    if (shouldRedirectLegacyAccountHash(path, hash)) {
      return getDefaultTabFromPath(path);
    }
    const resolved =
      resolveTabFromHash(hash) ?? settingsRouteTabs[path] ?? getDefaultTabFromPath(path);
    return canonicalizeTab(resolved);
  };
  const activeTab = ref<SettingsTabId>(resolveTabFromRoute(route.path, route.hash));
  const settingsTabLabels = computed<Record<SettingsTabId, string>>(() => ({
    progression: t('settings.tabs.progression'),
    prestige: t('common.prestige'),
    preferences: t('common.preferences'),
    imports: t('settings.tabs.imports'),
    'backup-restore': t('common.backup_restore'),
    account: t('common.account'),
    api: t('common.api'),
    'streamer-tools': t('common.streamer_tools'),
  }));
  const settingsTabIcons: Record<SettingsTabId, string> = {
    progression: 'i-mdi-account-cog-outline',
    prestige: 'i-mdi-medal-outline',
    preferences: 'i-mdi-tune-variant',
    imports: 'i-mdi-database-import-outline',
    'backup-restore': 'i-mdi-backup-restore',
    account: 'i-mdi-account-circle-outline',
    api: 'i-mdi-api',
    'streamer-tools': 'i-heroicons-video-camera',
  };
  const settingsTabItems = computed(() =>
    settingsTabIds
      .filter((value) => value !== 'prestige' || showPrestigeTab.value)
      .map((value) => ({
        value,
        label: settingsTabLabels.value[value],
        icon: settingsTabIcons[value],
      }))
  );
  const settingsTabGroupDefinitions = [
    ['game_app', ['progression', 'prestige', 'preferences']],
    ['data_account', ['imports', 'backup-restore', 'account']],
    ['tools_integrations', ['api', 'streamer-tools']],
  ] as const;
  const settingsTabGroups = computed(() =>
    settingsTabGroupDefinitions.map(([group, values]) => ({
      label: t(`settings.tab_groups.${group}`),
      items: settingsTabItems.value.filter((item) =>
        (values as readonly string[]).includes(item.value)
      ),
    }))
  );
  const visitedTabs = reactive<Record<SettingsTabId, boolean>>({
    progression: false,
    prestige: false,
    preferences: false,
    account: false,
    imports: false,
    'backup-restore': false,
    api: false,
    'streamer-tools': false,
  });
  const mobileTabsUi: TabsProps['ui'] = {
    root: 'min-w-0',
    list: 'bg-surface-900 flex w-full gap-1 overflow-x-auto rounded-lg border border-line p-1',
    indicator: 'hidden',
    trigger:
      'text-surface-300 data-[state=active]:bg-surface-800 data-[state=active]:text-white light:data-[state=active]:text-surface-50 flex shrink-0 scroll-mx-1 items-center gap-2 rounded-md px-2 py-2 text-sm font-medium whitespace-nowrap transition-colors',
    leadingIcon: 'hidden sm:block h-4 w-4',
  };
  const scrollToHashTarget = async (hash: string) => {
    if (!import.meta.client) {
      return;
    }
    await nextTick();
    if (hash !== route.hash) {
      return;
    }
    const targetId = hashTargetIds[hash] ?? hash.replace(/^#/, '');
    // An active import can temporarily replace a card with a status message.
    const target = document.getElementById(targetId) ?? document.getElementById(activeTab.value);
    target?.scrollIntoView({ behavior: 'instant', block: 'start', inline: 'nearest' });
    // Center the label so fractional font widths cannot clip its focus outline.
    const tab = document.querySelector('#settings-tabs [role="tab"][data-state="active"]');
    if (tab?.getClientRects().length) {
      tab.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' });
    }
    return target;
  };
  const hiddenPrestigeTarget = (
    path: string,
    hash: string
  ): { path?: string; hash?: string } | null => {
    if (showPrestigeTab.value) {
      return null;
    }
    if (path === '/prestige') {
      return { path: '/progression', hash };
    }
    if (hash === settingsTabHashes.prestige) {
      return { hash: settingsTabHashes.progression };
    }
    return null;
  };
  // Hash of the latest tab-initiated navigation that has not settled yet.
  let pendingTabHash: string | null = null;
  const replaceTabHash = async (hash: string) => {
    pendingTabHash = hash;
    try {
      await router.replace({
        hash,
        query: route.query,
      });
    } finally {
      if (pendingTabHash === hash) {
        pendingTabHash = null;
      }
    }
  };
  const jumpToSetting = async (target: string) => {
    const hash = '#' + target;
    const tab = resolveTabFromHash(hash);
    if (!tab) return;
    activeTab.value = canonicalizeTab(tab);
    await replaceTabHash(hash);
    const element = await scrollToHashTarget(hash);
    if (!element) return;
    element.tabIndex = -1;
    element.focus({ preventScroll: true });
  };
  const mountedPanelId = (tab: SettingsTabId) => (visitedTabs[tab] ? tab : undefined);
  const desktopTabIndex = (tab: SettingsTabId) => (activeTab.value === tab ? 0 : -1);
  const desktopTabAriaCurrent = (tab: SettingsTabId) =>
    activeTab.value === tab ? 'page' : undefined;
  const desktopTabClass = (tab: SettingsTabId) =>
    activeTab.value === tab
      ? 'bg-primary-500/15 text-primary-300 light:text-primary-800 font-semibold'
      : 'text-surface-300 hover:bg-surface-800/80 hover:text-surface-100';
  const desktopTabGroupClass = (groupIndex: number) =>
    groupIndex > 0 ? 'border-surface-700/70 mt-2 border-t pt-2' : '';
  const showPrestigePanel = computed(() => visitedTabs.prestige && showPrestigeTab.value);
  const edgeIndex = { first: 0, last: -1 } as const;
  const moveDesktopTab = (event: KeyboardEvent, step: -1 | 1 | 'first' | 'last') => {
    const current = event.currentTarget as HTMLButtonElement;
    const list = current.closest('[role="tablist"]');
    if (!list) return;
    const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index =
      typeof step === 'number' ? (tabs.indexOf(current) + step) % tabs.length : edgeIndex[step];
    const tab = tabs.at(index);
    tab?.focus();
    tab?.click();
  };
  const onTabChange = (value: string | number) => {
    if (!isSettingsTabId(value)) {
      return;
    }
    activeTab.value = value;
    const nextHash = settingsTabHashes[value];
    // An earlier tab's replace can still be in flight and would land after this selection,
    // so only skip when the route already matches and nothing is pending. Replacing with the
    // current hash supersedes (cancels) the in-flight navigation.
    if (route.hash === nextHash) {
      // A cancelled switch leaves the hash unchanged, so the route watcher will not run.
      void scrollToHashTarget(nextHash);
      if (pendingTabHash === null) return;
    }
    void replaceTabHash(nextHash);
  };
  watch(
    showPrestigeTab,
    (visible) => {
      if (!visible && activeTab.value === 'prestige') {
        onTabChange('progression');
      }
    },
    { immediate: true }
  );
  watch(
    activeTab,
    (tab) => {
      visitedTabs[tab] = true;
    },
    { immediate: true }
  );
  watch(
    () => [route.path, route.hash] as const,
    async ([path, hash]) => {
      if (shouldRedirectLegacyAccountHash(path, hash)) {
        await router.replace({
          hash: '',
          path: '/account',
          query: route.query,
        });
        return;
      }
      const hiddenTarget = hiddenPrestigeTarget(path, hash);
      if (hiddenTarget) {
        await router.replace({
          ...hiddenTarget,
          query: route.query,
        });
        return;
      }
      activeTab.value = resolveTabFromRoute(path, hash);
      if (hash) {
        await scrollToHashTarget(hash);
      }
    },
    { immediate: true }
  );
</script>
