<template>
  <div class="min-h-[calc(100vh-250px)] px-3 py-6 sm:px-6">
    <div class="mx-auto max-w-350 space-y-4 sm:space-y-6">
      <ProfilePreviewBanner
        v-if="showPreviewBanner"
        :pending="previewSignInPending"
        @activate="activatePreviewTestAccount"
      />
      <UAlert v-if="profileMetadataError" color="error" :title="t('app_bar.error_loading')" />
      <ProfileHeroCard
        :display-name="displayName"
        :handle="displayedHandle"
        :level="profileLevel"
        :level-percentage="levelPercentage"
        :faction="modeFaction"
        :prestige-level="modeData.prestigeLevel ?? 0"
        :edition-label="editionLabel"
        :supporter-badge="profileSupporterBadge"
        :holiday-badge="showHolidayBadge"
        :founder-holiday-badge="sharedFounderHoliday"
        :selected-mode="selectedMode"
        :mode-label="modeLabel"
        :pvp-toggle-class="pvpToggleClass"
        :pve-toggle-class="pveToggleClass"
        :seasonal-toggle-class="seasonalToggleClass"
        :can-select-mode="canSelectProfileMode"
        :can-customize="!isViewingSharedProfile"
        :can-share="canRenderProfileContent && (canShareProfile || !isViewingSharedProfile)"
        :can-share-profile="canShareProfile"
        :profile-access="profileAccess"
        :tarkov-dev-profile-url="tarkovDevProfileUrl"
        :customization="activeCustomization"
        :summary-line="operatorSummaryLine"
        :achievements="achievementsList"
        @select-mode="selectProfileMode"
        @open-customize="customizeOpen = true"
        @open-share="shareModalOpen = true"
        @copy-link="copyToClipboard(shareUrl)"
      />
      <UAlert
        v-if="statusAlert"
        :icon="statusAlert.icon"
        :color="statusAlert.color"
        variant="soft"
        :title="statusAlert.title"
      />
      <div
        v-if="canRenderProfileContent"
        v-show="visibleProfileTab !== 'overview'"
        class="space-y-2"
      >
        <UButton
          icon="i-lucide-arrow-left"
          color="neutral"
          variant="ghost"
          size="sm"
          @click="onTabChange('overview')"
        >
          {{ t('page.profile.back_to_overview') }}
        </UButton>
        <UTabs
          :items="profileTabItems"
          :ui="{
            label: 'max-md:sr-only',
            trigger: 'justify-center',
          }"
          :model-value="selectedProfileTab"
          class="w-full"
          @update:model-value="onTabChange"
        />
      </div>
      <ProfileTabPanel
        :visible-tab="visibleProfileTab"
        :progress-tiles="progressStripTiles"
        :showcase-achievements="showcaseAchievements"
        :earned-achievements-count="earnedAchievements.length"
        :total-achievements-count="achievementsList.length"
        :trader-standings="traderStandings"
        :season-picks="seasonPicks"
        :can-import-picks="canImportPicks"
        :heatmap="activityHeatmap"
        :days="days"
        :hidden-modules="activeCustomization.hiddenModules"
        :first-progress-label="firstProgressLabel"
        :latest-progress-label="latestProgressLabel"
        :recent-completed-tasks="recentCompletedTasks"
        :timeline-events="timelineEvents"
        :timeline-tone-classes="timelineToneClasses"
        :kappa-projection="kappaProjection"
        :kappa-confidence-class="kappaConfidenceClass"
        :kappa-confidence-label="kappaConfidenceLabel"
        :completed-kappa-tasks="completedKappaTasks"
        :total-kappa-tasks="totalKappaTasks"
        :show-collector-link="isViewingCurrentMode"
        :completed-lightkeeper-tasks="completedLightkeeperTasks"
        :total-lightkeeper-tasks="totalLightkeeperTasks"
        :prestige-level="modeData.prestigeLevel ?? 0"
        :format-date="formatDate"
        :format-date-time="formatDateTime"
        :counted-tasks="countedTasks"
        :is-task-successful="isTaskSuccessful"
        :is-task-failed="isTaskFailed"
        :is-task-locked="isTaskLocked"
        :objective-completions="objectiveCompletions"
        :hideout-stations="profileHideoutStations"
        :hideout-module-completion-state="hideoutModuleCompletionState"
        :hideout-catalog-status="hideoutCatalogStatus"
        :chapters="profileChapters"
        :story-chapter-completion-state="storyChapterCompletionState"
        :story-objective-completion-state="storyObjectiveCompletionState"
        :is-viewing-current-mode="isViewingCurrentMode"
        :story-completed-objective-ids="storyCompletedObjectiveIds"
        :selected-mode="selectedMode"
        :achievement-progress="modeData.achievements"
        :is-inactive-own-mode="isInactiveOwnMode"
        @jump-tab="onTabChange"
        @toggle-chapter="handleStoryChapterToggle"
        @toggle-objective="handleStoryObjectiveToggle"
        @change-achievement="handleAchievementChange"
      />
      <ProfileCustomizeDrawer
        v-if="!isViewingSharedProfile"
        v-model:open="customizeOpen"
        :model-value="customization"
        :earned-achievements="earnedAchievements"
        :is-preview-test-account="isPreviewAccount"
        :publication-enabled="Boolean(publicationOwner)"
        :can-publish="canPublishAppearance"
        :publication-state="publicationState"
        :appearance-published="Boolean(publishedAppearance)"
        :public-preview-url="publicAppearancePreviewUrl"
        :can-share-tarkov-link="Boolean(ownTarkovDevProfileUrl)"
        :share-tarkov-link="shareTarkovLink"
        @update:share-tarkov-link="shareTarkovLink = $event"
        @publish="publishCurrentAppearance"
        @unpublish="unpublishAppearance"
        @update="updateCustomization"
        @reset="resetCustomization"
        @reset-preview-progress="resetPreviewSampleProgress"
      />
      <ProfileShareModal
        v-model:open="shareModalOpen"
        :can-share-profile="canShareProfile"
        :share-is-private="shareIsPrivate"
        :share-url="shareUrl"
        :card-payload="operatorCardPayload"
        @copy-link="copyToClipboard(shareUrl)"
        @copy-snapshot="copyProfileSnapshot"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computeInvalidProgress } from '@tarkovtracker/progress-contracts/progressInvalidation';
  import { useEventListener } from '@vueuse/core';
  import { computeCriticalPathFloor } from '@/features/profile/kappaProjectionHelpers';
  import {
    DEFAULT_PROFILE_CUSTOMIZATION,
    sanitizeProfileCustomization,
    useProfileCustomization,
  } from '@/features/profile/profileCustomization';
  import ProfileCustomizeDrawer from '@/features/profile/ProfileCustomizeDrawer.vue';
  import ProfileHeroCard from '@/features/profile/ProfileHeroCard.vue';
  import ProfilePreviewBanner from '@/features/profile/ProfilePreviewBanner.vue';
  import {
    DAY_MS,
    buildKappaProjection,
    kappaEtaSnapshotLine,
    normalizeMode,
    normalizeSharedProgressData,
    normalizeTimestamp,
    normalizeUserId,
    sharedProfileStatusCode,
  } from '@/features/profile/profileProgressionHelpers';
  import ProfileShareModal from '@/features/profile/ProfileShareModal.vue';
  import {
    buildActivityHeatmap,
    buildOperatorSummaryLine,
    buildTraderStandings,
    groupTimelineEvents,
    selectShowcaseAchievements,
  } from '@/features/profile/profileShowcaseHelpers';
  import {
    buildHideoutModuleCompletionState,
    getCountedTasks,
  } from '@/features/profile/profileStats';
  import ProfileTabPanel from '@/features/profile/ProfileTabPanel.vue';
  import {
    buildHideoutModuleLabelById,
    buildHideoutPartLabelById,
    buildObjectiveMetaById,
    buildTimelineEvents,
    dailyActivity,
    groupedActivity,
  } from '@/features/profile/profileTimeline';
  import { PROFILE_TAB_PANELS } from '@/features/profile/profileTypes';
  import { useAchievements } from '@/features/profile/useAchievements';
  import { useProfileTaskMetadata } from '@/features/profile/useProfileTaskMetadata';
  import { usePublishedProfileAppearance } from '@/features/profile/usePublishedProfileAppearance';
  import { useOwnSeasonPicks } from '@/features/seasonal-modifiers/seasonPicksStore';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useSystemStore } from '@/stores/useSystemStore';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { ACTIVE_SEASON_UI, GAME_MODES, type GameMode } from '@/utils/constants';
  import { getDefaultDisplayName, sanitizeDisplayName } from '@/utils/displayName';
  import { isTaskAvailableForEdition as checkTaskEdition } from '@/utils/editionHelpers';
  import { calculatePercentageNum, useLocaleNumberFormatter } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import { buildPrestigeTaskMap } from '@/utils/prestige';
  import {
    buildPreviewSampleProgress,
    hasSeededPreviewProgress,
  } from '@/utils/previewSampleProgress';
  import {
    PREVIEW_TEST_USER_ID,
    buildPreviewSharedProfile,
    readPreviewTestDb,
  } from '@/utils/previewTestAccount';
  import {
    getOwnProfileSupporterBadge,
    normalizeProfileSupporterBadge,
    type ProfileSupporterBadge as SupporterBadge,
    createProfileVisibility,
    fetchProfileVisibilityRows,
    isCurrentProfileVisibilityRequest,
    loadCurrentProfileVisibility,
  } from '@/utils/profile';
  import {
    isProfileHandle,
    profileHandlePath,
    SHARED_PROFILE_MODES_HEADER,
  } from '@/utils/profileHandle';
  import {
    effectiveStoryProgress,
    orderedStoryObjectives,
    createStoryProgressToggles,
  } from '@/utils/storyline/objectives';
  import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileSource';
  import { projectTaskIdentityProgress } from '@/utils/taskIdentityReadModel';
  import { projectDuplicateObjectiveProgress } from '@/utils/taskNormalization';
  import { buildTaskEvaluations } from '@/utils/tasks/availability';
  import { getCompletionFlags, isTaskActive, type RawTaskCompletion } from '@/utils/taskStatus';
  import { filterTasksByTypeSettings, type TaskTypeFilterOptions } from '@/utils/taskTypeFilters';
  import { effectiveTraderStanding } from '@/utils/traderProgress';
  import type { OperatorCardPayload } from '@/features/profile/profileCardCanvas';
  import type { ProgressStripTile } from '@/features/profile/ProfileProgressStrip.vue';
  import type {
    ProfileTab,
    KappaProjection,
    TimelineEvent,
    TimelineTone,
  } from '@/features/profile/profileTypes';
  import type { UserProgressData } from '@/types/progress';
  import type { Task } from '@/types/tarkov';
  import type { PicksBySeason } from '@/utils/seasonPicks';
  const TIMELINE_LIMIT = 24;
  const DEFAULT_PROGRESS_DATA: UserProgressData = {
    displayName: null,
    hideoutModules: {},
    hideoutParts: {},
    level: 1,
    pmcFaction: 'USEC',
    prestigeLevel: 0,
    skillOffsets: {},
    skills: {},
    taskCompletions: {},
    taskObjectives: {},
    traders: {},
    storyChapters: {},
  };
  /** `default` asks the server for the profile's default public mode. */
  type SharedProfileMode = GameMode | 'default';
  interface SharedProfileResponse {
    data: unknown;
    gameEdition: number | null;
    mode: GameMode;
    profilePublic?: boolean;
    appearance?: unknown;
    seasonPicks?: PicksBySeason;
    tarkovDevProfileUrl?: string;
    publicModes?: GameMode[];
    supporterBadge?: unknown;
    christmas2026?: boolean;
    founderChristmas2026?: boolean;
    visibility: 'owner' | 'public';
  }
  const timelineToneClasses = {
    primary: { chip: 'bg-primary-700/25', icon: 'text-primary-300' },
    info: { chip: 'bg-info-700/25', icon: 'text-info-300' },
    success: { chip: 'bg-success-700/25', icon: 'text-success-300' },
    error: { chip: 'bg-error-700/25', icon: 'text-error-300' },
  } as const satisfies Record<TimelineTone, { chip: string; icon: string }>;
  const route = useRoute();
  const router = useRouter();
  const { t, locale } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  // Level cap comes from game data so the bar follows the game instead of a hardcoded level.
  const maxPlayerLevel = computed(() => metadataStore.maxPlayerLevel);
  const preferencesStore = usePreferencesStore();
  const systemStore = useSystemStore();
  const progressStore = useProgressStore();
  const tarkovStore = useTarkovStore();
  const { copyToClipboard } = useCopyToClipboard();
  const { $supabase } = useNuxtApp();
  const {
    billingSubscription,
    hasHolidayBadge,
    supporter,
    isActiveSubscriber,
    loadedUserId: loadedSupporterUserId,
  } = useSupporter();
  const formatNumber = useLocaleNumberFormatter();
  const customizeOpen = ref(false);
  const shareModalOpen = ref(false);
  const previewSignInPending = ref(false);
  const isPreviewAccount = computed(() => $supabase.isPreviewTestAccount === true);
  const routeSharedUserId = computed(() => normalizeUserId(route.params.userId));
  const querySharedUserId = computed(() => normalizeUserId(route.query.user));
  const sharedHandle = computed(() =>
    isProfileHandle(route.params.handle) ? route.params.handle : null
  );
  const sharedUserId = computed(() =>
    sharedHandle.value
      ? `@${sharedHandle.value}`
      : (routeSharedUserId.value ?? querySharedUserId.value)
  );
  const { handle: ownHandle } = useOwnProfileHandle(computed(() => !sharedUserId.value));
  const routeMode = computed(
    () => normalizeMode(route.params.mode) ?? normalizeMode(route.query.mode)
  );
  const selectedMode = ref<GameMode>(routeMode.value ?? tarkovStore.getCurrentGameMode());
  const metadataResult = useProfileTaskMetadata(
    selectedMode,
    computed(() => metadataStore.languageCode)
  );
  const {
    tasks: profileTasks,
    taskAliases: profileTaskAliases,
    duplicateObjectiveIds: profileDuplicateObjectiveIds,
    chapters: profileChapters,
    editions: profileEditions,
    prestige: profilePrestige,
    hideoutStations: profileHideoutStations,
    neededItemHideoutModules: profileHideoutRequirements,
    error: profileMetadataError,
    loading: profileMetadataLoading,
  } = metadataResult;
  const profileTraders = computed(() => metadataResult.traders?.value ?? []);
  const { achievements: achievementsList, status: achievementsStatus } = useAchievements(
    () => selectedMode.value
  );
  // Prefer the selected mode's catalog and fall back to the active mode's while pending/failed.
  const effectiveEditions = computed(() =>
    profileEditions.value.length > 0 ? profileEditions.value : metadataStore.editions
  );
  const profilePrestigeTaskMap = computed(() =>
    buildPrestigeTaskMap(profileTasks.value, profilePrestige.value)
  );
  const profileVisibility = reactive(createProfileVisibility());
  const visibilityLoadedFor = ref<string | null>(null);
  let profileVisibilityLoadId = 0;
  const currentProfileUserId = () => ($supabase.user.loggedIn ? $supabase.user.id : null);
  const applyLoadedProfileVisibility = (
    result: Awaited<ReturnType<typeof loadCurrentProfileVisibility>>,
    userId: string
  ) => {
    if (!result.current) return;
    if (result.error) {
      logger.warn('[Profile] Failed to load profile visibility:', { error: result.error, userId });
      return;
    }
    Object.assign(profileVisibility, result.visibility);
    visibilityLoadedFor.value = userId;
  };
  const loadProfileVisibility = async () => {
    const requestId = ++profileVisibilityLoadId;
    visibilityLoadedFor.value = null;
    Object.assign(profileVisibility, createProfileVisibility());
    const userId = currentProfileUserId();
    if (!userId) return;
    const result = await loadCurrentProfileVisibility(
      () =>
        fetchProfileVisibilityRows($supabase.client, userId, [
          GAME_MODES.PVP,
          GAME_MODES.PVE,
          GAME_MODES.SEASONAL,
        ]),
      () =>
        isCurrentProfileVisibilityRequest(
          requestId,
          profileVisibilityLoadId,
          userId,
          currentProfileUserId()
        )
    );
    applyLoadedProfileVisibility(result, userId);
  };
  watch(
    () => [$supabase.user.loggedIn, $supabase.user.id] as const,
    () => void loadProfileVisibility(),
    { immediate: true }
  );
  watch([routeMode, sharedUserId], ([mode, userId]) => {
    if (mode) {
      selectedMode.value = mode;
      return;
    }
    // A shared handle without a mode gets its default from the profile response.
    if (!userId) selectedMode.value = tarkovStore.getCurrentGameMode();
  });
  const writeProfileMode = (mode: GameMode) => {
    const sharedId = sharedUserId.value;
    if (sharedId) {
      const currentMode = normalizeMode(route.params.mode);
      const currentUserId = normalizeUserId(route.params.userId);
      if (currentMode === mode && currentUserId === sharedId) return;
      const nextQuery = { ...route.query };
      delete nextQuery.mode;
      delete nextQuery.user;
      void router.replace({ path: `/profile/${sharedId}/${mode}`, query: nextQuery });
      return;
    }
    if (normalizeMode(route.query.mode) === mode) return;
    void router.replace({ query: { ...route.query, mode } });
  };
  const retryFailedSharedMode = (mode: GameMode): boolean => {
    const profileId = sharedUserId.value;
    if (!profileId || !sharedProfileError.value || sharedMode.value !== mode) return false;
    void loadSharedProfile(profileId, mode);
    return true;
  };
  const selectProfileMode = (mode: GameMode) => {
    if (!canSelectProfileMode(mode) || retryFailedSharedMode(mode)) return;
    const handle = sharedHandle.value;
    if (!handle) {
      if (selectedMode.value === mode) return;
      selectedMode.value = mode;
      writeProfileMode(mode);
      return;
    }
    if (selectedMode.value !== mode || sharedProfileError.value) {
      void router.replace({ path: profileHandlePath(handle, mode), query: route.query });
    }
  };
  const sharedProfileLoading = ref(false);
  const sharedProfilePublic = ref(false);
  const sharedProfileOwner = ref(false);
  const canSwitchOwnedProfile = computed(
    () =>
      sharedProfileOwner.value &&
      $supabase.user.loggedIn &&
      $supabase.user.id === sharedUserId.value
  );
  const sharedPublicModes = ref<GameMode[]>();
  const canSelectProfileMode = (mode: GameMode) =>
    !sharedUserId.value ||
    mode === selectedMode.value ||
    canSwitchOwnedProfile.value ||
    (sharedPublicModes.value?.includes(mode) ?? !sharedProfileLoading.value);
  const sharedProfileError = ref<string | null>(null);
  const sharedAppearance = shallowRef(DEFAULT_PROFILE_CUSTOMIZATION);
  const sharedSeasonPicks = shallowRef<PicksBySeason>({});
  const sharedTarkovDevProfileUrl = ref<string>();
  const sharedProfileEdition = ref<number | null>(null);
  const sharedProfileData = ref<UserProgressData | null>(null);
  const sharedSupporterBadge = ref<SupporterBadge | null>(null);
  const sharedHoliday = ref(false);
  const sharedFounderHoliday = ref(false);
  let sharedProfileRequestId = 0;
  const getAuthHeader = async (profileId: string): Promise<string | null> => {
    if (profileId.startsWith('@')) return null;
    try {
      const sessionResult = await $supabase.client.auth.getSession();
      const accessToken = sessionResult.data?.session?.access_token;
      return accessToken ? `Bearer ${accessToken}` : null;
    } catch (error) {
      logger.warn('[Profile] Failed to fetch auth session for shared profile request:', error);
      return null;
    }
  };
  const sharedProfileErrorMessage = (statusCode: number | undefined) => {
    if (statusCode === 404) return t('page.profile.shared_not_found', 'Shared profile not found.');
    if (statusCode === 503) {
      return t('page.profile.shared_unavailable', 'Shared profile is unavailable right now.');
    }
    return t('page.profile.shared_load_failed', 'Failed to load shared profile.');
  };
  const resetSharedProfileState = (loading: boolean) => {
    sharedProfileLoading.value = loading;
    sharedProfilePublic.value = false;
    sharedProfileError.value = null;
    sharedProfileData.value = null;
    sharedSupporterBadge.value = null;
    sharedHoliday.value = false;
    sharedFounderHoliday.value = false;
    sharedAppearance.value = DEFAULT_PROFILE_CUSTOMIZATION;
    sharedSeasonPicks.value = {};
    sharedTarkovDevProfileUrl.value = undefined;
    sharedProfileEdition.value = null;
  };
  const startSharedProfileRequest = () => {
    const requestId = ++sharedProfileRequestId;
    resetSharedProfileState(true);
    return (action: () => void) => {
      if (requestId === sharedProfileRequestId) action();
    };
  };
  const applySharedProfileResponse = (response: SharedProfileResponse, mode: SharedProfileMode) => {
    sharedProfileOwner.value = response.visibility === 'owner';
    sharedPublicModes.value = response.publicModes;
    sharedProfileData.value = normalizeSharedProgressData(response.data, DEFAULT_PROGRESS_DATA);
    sharedSupporterBadge.value = normalizeProfileSupporterBadge(response.supporterBadge);
    sharedHoliday.value = response.christmas2026 === true;
    sharedFounderHoliday.value = response.founderChristmas2026 === true;
    sharedAppearance.value = sanitizeProfileCustomization(response.appearance);
    sharedSeasonPicks.value = response.seasonPicks ?? {};
    sharedTarkovDevProfileUrl.value = response.tarkovDevProfileUrl;
    sharedProfilePublic.value = response.visibility === 'public' || response.profilePublic === true;
    if (mode === 'default') selectedMode.value = response.mode;
    sharedProfileEdition.value =
      typeof response.gameEdition === 'number' ? response.gameEdition : 1;
  };
  const failSharedProfileLoad = (error: unknown, userId: string, mode: SharedProfileMode) => {
    const statusCode = sharedProfileStatusCode(error);
    sharedProfileError.value = sharedProfileErrorMessage(statusCode);
    logger.warn('[Profile] Shared profile request failed:', { error, mode, statusCode, userId });
  };
  const isLocalPreviewTarget = (userId: string): boolean => {
    if ($supabase.isOfflineMode !== true || !isPreviewAccount.value) return false;
    if (userId === PREVIEW_TEST_USER_ID) return true;
    return userId === `@${readPreviewTestDb().handle}`;
  };
  const fetchSharedProfilePayload = async (
    userId: string,
    mode: SharedProfileMode
  ): Promise<SharedProfileResponse> => {
    if (isLocalPreviewTarget(userId)) {
      const local = buildPreviewSharedProfile(mode);
      if (!local) throw { statusCode: 404 };
      return local;
    }
    const authHeader = route.query.publicPreview === '1' ? undefined : await getAuthHeader(userId);
    return await $fetch<SharedProfileResponse>(`/api/profile/${userId}/${mode}`, {
      headers: {
        [SHARED_PROFILE_MODES_HEADER]: '1',
        ...(authHeader ? { Authorization: authHeader } : {}),
      },
    });
  };
  const loadSharedProfile = async (userId: string, mode: SharedProfileMode) => {
    const whenCurrent = startSharedProfileRequest();
    try {
      const response = await fetchSharedProfilePayload(userId, mode);
      whenCurrent(() => applySharedProfileResponse(response, mode));
    } catch (error) {
      whenCurrent(() => failSharedProfileLoad(error, userId, mode));
    } finally {
      whenCurrent(() => {
        sharedProfileLoading.value = false;
      });
    }
  };
  const sharedMode = computed(() =>
    sharedHandle.value ? (normalizeMode(route.params.mode) ?? 'default') : selectedMode.value
  );
  watch(
    [sharedUserId, sharedMode],
    ([nextSharedUserId, nextMode], previous) => {
      if (nextSharedUserId !== previous?.[0]) {
        sharedProfileOwner.value = false;
        sharedPublicModes.value = undefined;
      }
      if (!nextSharedUserId) {
        sharedProfileRequestId += 1;
        resetSharedProfileState(false);
        return;
      }
      void loadSharedProfile(nextSharedUserId, nextMode);
    },
    { immediate: true }
  );
  const isViewingSharedProfile = computed(() => Boolean(sharedUserId.value));
  const showPreviewBanner = computed(
    () =>
      $supabase.isOfflineMode === true &&
      !$supabase.user.loggedIn &&
      !isViewingSharedProfile.value &&
      typeof $supabase.signInAsPreviewAccount === 'function'
  );
  const activatePreviewTestAccount = async () => {
    if (!$supabase.signInAsPreviewAccount || previewSignInPending.value) return;
    previewSignInPending.value = true;
    try {
      await $supabase.signInAsPreviewAccount();
    } finally {
      previewSignInPending.value = false;
    }
  };
  const profileSupporterBadge = computed(() => {
    if (isViewingSharedProfile.value) return sharedSupporterBadge.value;
    if (
      preferencesStore.getStreamerMode ||
      loadedSupporterUserId.value !== $supabase.user.id ||
      !$supabase.user.loggedIn
    ) {
      return null;
    }
    return getOwnProfileSupporterBadge(supporter.value, isActiveSubscriber.value);
  });
  // The admin override is active subscription access without a Stripe subscription.
  const previewHolidayBadge = computed(
    () =>
      systemStore.isAdmin &&
      profileSupporterBadge.value === 'supporter' &&
      isActiveSubscriber.value &&
      !billingSubscription.value?.stripeSubscriptionId
  );
  const showHolidayBadge = computed(() => {
    if (isViewingSharedProfile.value) return sharedHoliday.value;
    if (preferencesStore.getStreamerMode) return false;
    return !!hasHolidayBadge?.value || previewHolidayBadge.value;
  });
  const canRenderProfileContent = computed(() => {
    if (!isViewingSharedProfile.value) return true;
    if (sharedProfileLoading.value || sharedProfileError.value) return false;
    return sharedProfileData.value !== null;
  });
  const showSharedProfileLoading = computed(
    () => isViewingSharedProfile.value && sharedProfileLoading.value
  );
  const modeLabel = computed(() => {
    if (selectedMode.value === GAME_MODES.PVE) return t('common.pve', 'PvE');
    if (selectedMode.value === GAME_MODES.SEASONAL) {
      return t('common.seasonal_pvp', 'Seasonal PvP');
    }
    return t('common.pvp', 'PvP');
  });
  const pvpToggleClass = computed(() =>
    selectedMode.value === GAME_MODES.PVP
      ? 'bg-pvp-800 text-pvp-100 shadow-inner'
      : 'bg-transparent text-pvp-500 hover:bg-pvp-950/50 hover:text-pvp-300 light:text-pvp-700 light:hover:bg-pvp-100/70 light:hover:text-pvp-800'
  );
  const pveToggleClass = computed(() =>
    selectedMode.value === GAME_MODES.PVE
      ? 'bg-pve-600 text-white shadow-inner'
      : 'bg-transparent text-pve-500 hover:bg-pve-950/50 hover:text-pve-300 light:text-pve-700 light:hover:bg-pve-100/70 light:hover:text-pve-800'
  );
  const seasonalToggleClass = computed(() =>
    selectedMode.value === GAME_MODES.SEASONAL ? ACTIVE_SEASON_UI.active : ACTIVE_SEASON_UI.inactive
  );
  const modeData = computed<UserProgressData>(() => {
    const progress = isViewingSharedProfile.value
      ? (sharedProfileData.value ?? DEFAULT_PROGRESS_DATA)
      : tarkovStore.getModeProgressData(selectedMode.value);
    return projectTaskIdentityProgress(progress, profileTaskAliases.value);
  });
  const previewAchievementsSeeded = new Set<GameMode>();
  const patchPreviewMode = (mode: GameMode, patch: Record<string, unknown>) => {
    tarkovStore.$patch?.((state: Record<string, unknown>) => {
      const current = (state[mode] as Record<string, unknown>) ?? {};
      state[mode] = { ...current, ...patch };
    });
  };
  const buildCurrentSample = () =>
    buildPreviewSampleProgress({
      tasks: profileTasks.value,
      hideoutStations: profileHideoutStations.value ?? [],
      traders: profileTraders.value,
      chapters: profileChapters.value,
      achievements: achievementsList.value,
      now: Date.now(),
    });
  const canSeedPreview = () => {
    if (!isPreviewAccount.value || isViewingSharedProfile.value) return false;
    return profileTasks.value.length > 0;
  };
  const hasSeededAchievements = (rawCurrent: UserProgressData): boolean =>
    Object.keys(rawCurrent.achievements ?? {}).length > 0;
  const canSeedAchievements = (mode: GameMode, rawCurrent: UserProgressData): boolean => {
    if (previewAchievementsSeeded.has(mode) || hasSeededAchievements(rawCurrent)) return false;
    return achievementsStatus.value === 'success' && achievementsList.value.length > 0;
  };
  const backfillPreviewAchievements = (mode: GameMode, rawCurrent: UserProgressData) => {
    if (!canSeedAchievements(mode, rawCurrent)) return;
    patchPreviewMode(mode, { achievements: buildCurrentSample().achievements });
    previewAchievementsSeeded.add(mode);
  };
  const markAchievementsSeeded = (mode: GameMode) => {
    if (achievementsStatus.value === 'success' && achievementsList.value.length > 0) {
      previewAchievementsSeeded.add(mode);
    }
  };
  const applyPreviewSampleProgress = (force: boolean) => {
    if (!canSeedPreview()) return;
    const mode = selectedMode.value;
    const rawCurrent = tarkovStore.getModeProgressData(mode);
    if (!force && hasSeededPreviewProgress(rawCurrent)) {
      backfillPreviewAchievements(mode, rawCurrent);
      return;
    }
    patchPreviewMode(mode, buildCurrentSample());
    markAchievementsSeeded(mode);
  };
  watch(
    [
      isPreviewAccount,
      selectedMode,
      () => profileTasks.value.length,
      () => profileHideoutStations.value?.length ?? 0,
      () => achievementsList.value.length,
      achievementsStatus,
    ],
    () => applyPreviewSampleProgress(false),
    { immediate: true }
  );
  const resetPreviewSampleProgress = () => {
    previewAchievementsSeeded.delete(selectedMode.value);
    applyPreviewSampleProgress(true);
  };
  const isViewingCurrentMode = computed(
    () => !isViewingSharedProfile.value && selectedMode.value === tarkovStore.getCurrentGameMode()
  );
  const profileGameEdition = computed(() =>
    isViewingSharedProfile.value ? (sharedProfileEdition.value ?? 1) : tarkovStore.getGameEdition()
  );
  const profileEffectiveTraders = computed(() => {
    // The viewed profile may not use the viewer's active game mode or edition.
    const editions =
      profileEditions.value.length || selectedMode.value !== tarkovStore.getCurrentGameMode()
        ? profileEditions.value
        : effectiveEditions.value;
    const edition = editions.find(({ value }) => value === profileGameEdition.value);
    const catalog = metadataResult.traderRewardsReady.value
      ? { tasks: profileTasks.value, traders: profileTraders.value }
      : undefined;
    // A failed or incomplete reward catalog is not evidence that calculated loyalty fell.
    return effectiveTraderStanding(modeData.value, catalog, edition);
  });
  const editionLabel = computed(() => {
    const match = effectiveEditions.value.find(
      (edition) => edition.value === profileGameEdition.value
    );
    return match?.title ?? null;
  });
  const displayName = computed(() => {
    const modeDisplayName = sanitizeDisplayName(modeData.value.displayName);
    if (modeDisplayName) return modeDisplayName;
    if (isViewingSharedProfile.value) return t('page.profile.shared_player', 'Shared Player');
    const { id } = $supabase.user;
    return id ? getDefaultDisplayName(selectedMode.value, id) : t('app_bar.user_label', 'User');
  });
  const displayedHandle = computed(() => {
    if (sharedHandle.value) return sharedHandle.value;
    if (!isViewingSharedProfile.value && !preferencesStore.getStreamerMode) return ownHandle.value;
    return null;
  });
  const modeFaction = computed(() => modeData.value.pmcFaction ?? 'USEC');
  const ownTarkovDevProfileUrl = computed(() =>
    buildTarkovDevProfileUrl(tarkovStore.getTarkovUid(), selectedMode.value)
  );
  const profileLevel = computed(() => modeData.value.level ?? 1);
  const levelPercentage = computed(() =>
    Math.min(100, calculatePercentageNum(profileLevel.value, maxPlayerLevel.value))
  );
  const customizationOwnerKey = computed(() =>
    $supabase.user.loggedIn && $supabase.user.id ? $supabase.user.id : 'guest'
  );
  const {
    customization,
    update: updateCustomization,
    reset: resetCustomization,
    seedDraft,
  } = useProfileCustomization(customizationOwnerKey);
  const publicationOwner = computed(() =>
    isViewingSharedProfile.value || isPreviewAccount.value ? null : currentProfileUserId()
  );
  const {
    published: publishedAppearance,
    state: publicationState,
    publish: publishAppearance,
    unpublish: unpublishAppearance,
  } = usePublishedProfileAppearance($supabase.client, publicationOwner, seedDraft);
  const shareTarkovLink = ref(false);
  watch(publishedAppearance, (value) => {
    shareTarkovLink.value = value?.tarkovUid != null;
  });
  const canPublishAppearance = computed(
    () =>
      Boolean(publicationOwner.value) &&
      profileVisibility[selectedMode.value] &&
      !preferencesStore.getStreamerMode
  );
  const publishCurrentAppearance = () => {
    if (!canPublishAppearance.value) return;
    const tarkovUid = shareTarkovLink.value ? tarkovStore.getTarkovUid() : null;
    void publishAppearance(customization.value, tarkovUid);
  };
  const tarkovDevProfileUrl = computed(() => {
    if (isViewingSharedProfile.value) return sharedTarkovDevProfileUrl.value;
    return shareTarkovLink.value || !canPublishAppearance.value
      ? ownTarkovDevProfileUrl.value
      : undefined;
  });
  const activeCustomization = computed(() =>
    isViewingSharedProfile.value ? sharedAppearance.value : customization.value
  );
  const ownSeasonPicks = useOwnSeasonPicks();
  const isSeasonalProfile = computed(() => selectedMode.value === GAME_MODES.SEASONAL);
  const canImportPicks = computed(() => isSeasonalProfile.value && !isViewingSharedProfile.value);
  const seasonPicks = computed(() => {
    if (!isSeasonalProfile.value) return {};
    return isViewingSharedProfile.value ? sharedSeasonPicks.value : ownSeasonPicks.value;
  });
  const relevantTasks = computed<Task[]>(() => {
    const faction = modeFaction.value;
    const factionFiltered = profileTasks.value.filter((task) => {
      if (!task?.id) return false;
      const taskFaction = task.factionName ?? 'Any';
      if (taskFaction !== 'Any' && taskFaction !== faction) return false;
      return checkTaskEdition(task.id, profileGameEdition.value, effectiveEditions.value);
    });
    const options: TaskTypeFilterOptions = {
      showKappa: true,
      showLightkeeper: true,
      showNonSpecial: true,
      userPrestigeLevel: modeData.value.prestigeLevel ?? 0,
      prestigeTaskMap: profilePrestigeTaskMap.value,
      excludedTaskIds: new Set(),
    };
    return filterTasksByTypeSettings(factionFiltered, options);
  });
  const allTasksById = computed(() => {
    const lookup = new Map<string, Task>();
    for (const task of profileTasks.value) {
      if (task?.id) lookup.set(task.id, task);
    }
    return lookup;
  });
  const taskCompletions = computed(() => modeData.value.taskCompletions ?? {});
  const objectiveCompletions = computed(() =>
    projectDuplicateObjectiveProgress(
      modeData.value.taskObjectives ?? {},
      profileDuplicateObjectiveIds.value
    )
  );
  const hideoutModuleCompletions = computed(() => modeData.value.hideoutModules ?? {});
  const hideoutPartCompletions = computed(() => modeData.value.hideoutParts ?? {});
  const getTaskTimestamp = (taskId: string): number | null => {
    const completion = taskCompletions.value[taskId] as RawTaskCompletion;
    if (!completion || typeof completion === 'boolean') return null;
    return normalizeTimestamp(completion.timestamp);
  };
  const isTaskSuccessful = (taskId: string): boolean => {
    const flags = getCompletionFlags(taskCompletions.value[taskId] as RawTaskCompletion);
    return flags.complete && !flags.failed;
  };
  const isTaskFailed = (taskId: string): boolean =>
    getCompletionFlags(taskCompletions.value[taskId] as RawTaskCompletion).failed;
  const profileTaskEvaluations = computed(() =>
    buildTaskEvaluations(
      profileTasks.value,
      new Map([
        [
          'profile',
          {
            mode: selectedMode.value,
            level: profileLevel.value,
            faction: modeFaction.value,
            completions: taskCompletions.value,
            confirmations: modeData.value.taskAvailability ?? {},
            traders: profileEffectiveTraders.value,
            prestigeLevel: modeData.value.prestigeLevel,
            storyCatalog: profileChapters.value,
            storyChapters: effectiveStoryProgress(
              modeData.value.storyChapters,
              profileChapters.value
            ),
          },
        ],
      ]),
      {
        requireTraderLevels:
          !isViewingSharedProfile.value && preferencesStore.getTasksRequireTraderLevels,
        prestigeTaskMap: profilePrestigeTaskMap.value,
      }
    )
  );
  const isTaskLocked = (taskId: string): boolean => {
    if (
      isTaskSuccessful(taskId) ||
      isTaskFailed(taskId) ||
      isTaskActive(taskCompletions.value[taskId] as RawTaskCompletion)
    ) {
      return false;
    }
    return profileTaskEvaluations.value[taskId]?.profile?.available !== true;
  };
  const normalizedTaskCompletions = computed<
    Record<string, { complete?: boolean; failed?: boolean }>
  >(() => {
    const normalized: Record<string, { complete?: boolean; failed?: boolean }> = {};
    for (const [taskId, completion] of Object.entries(taskCompletions.value)) {
      const flags = getCompletionFlags(completion as RawTaskCompletion);
      normalized[taskId] = { complete: flags.complete, failed: flags.failed };
    }
    return normalized;
  });
  const invalidProgress = computed(() =>
    computeInvalidProgress({
      tasks: profileTasks.value,
      taskCompletions: normalizedTaskCompletions.value,
      pmcFaction: modeFaction.value,
    })
  );
  const countedTasks = computed(() =>
    getCountedTasks(
      relevantTasks.value,
      normalizedTaskCompletions.value,
      invalidProgress.value.invalidTasks
    )
  );
  const totalTasks = computed(() => countedTasks.value.length);
  const completedTasks = computed(() =>
    countedTasks.value.reduce((count, task) => (isTaskSuccessful(task.id) ? count + 1 : count), 0)
  );
  const objectiveMetaById = computed(() => buildObjectiveMetaById(countedTasks.value, t));
  const totalObjectives = computed(() => objectiveMetaById.value.size);
  const completedObjectives = computed(() => {
    let count = 0;
    for (const objectiveId of objectiveMetaById.value.keys()) {
      if (objectiveCompletions.value[objectiveId]?.complete === true) count++;
    }
    return count;
  });
  const hideoutModuleLabelById = computed(() =>
    buildHideoutModuleLabelById(profileHideoutStations.value, t)
  );
  const totalHideoutModules = computed(() => hideoutModuleLabelById.value.size);
  const hideoutModuleCompletionState = computed<Record<string, boolean>>(() => {
    const editionData = effectiveEditions.value.find(
      (edition) => edition.value === profileGameEdition.value
    );
    return buildHideoutModuleCompletionState(
      profileHideoutStations.value ?? [],
      hideoutModuleCompletions.value,
      editionData
    );
  });
  const completedHideoutModules = computed(() => {
    let count = 0;
    for (const moduleId of hideoutModuleLabelById.value.keys()) {
      if (hideoutModuleCompletionState.value[moduleId] === true) count++;
    }
    return count;
  });
  const storyChapterCompletionState = computed<Record<string, boolean>>(() => {
    const storyProgress = effectiveStoryProgress(
      modeData.value.storyChapters,
      profileChapters.value
    );
    const state: Record<string, boolean> = {};
    for (const chapter of profileChapters.value) {
      state[chapter.id] = storyProgress[chapter.id]?.complete === true;
    }
    return state;
  });
  const storyObjectiveCompletionState = computed<Record<string, Record<string, boolean>>>(() => {
    const storyProgress = effectiveStoryProgress(
      modeData.value.storyChapters,
      profileChapters.value
    );
    const state: Record<string, Record<string, boolean>> = {};
    for (const chapter of profileChapters.value) {
      const chapterProgress = storyProgress[chapter.id];
      const objState: Record<string, boolean> = {};
      for (const obj of orderedStoryObjectives(chapter.objectives)) {
        objState[obj.id] = chapterProgress?.objectives?.[obj.id]?.complete === true;
      }
      state[chapter.id] = objState;
    }
    return state;
  });
  const canEditStoryProgress = () => !isViewingSharedProfile.value && isViewingCurrentMode.value;
  const storyCompletedObjectiveIds = (chapterId: string): string[] => {
    if (!canEditStoryProgress()) return [];
    const stored = modeData.value.storyChapters?.[chapterId]?.objectives ?? {};
    return Object.entries(stored)
      .filter(([, objective]) => objective?.complete === true)
      .map(([objectiveId]) => objectiveId);
  };
  const storyToggles = createStoryProgressToggles(
    tarkovStore,
    (chapterId, objectiveId) =>
      storyObjectiveCompletionState.value[chapterId]?.[objectiveId] === true
  );
  const handleStoryChapterToggle = (chapterId: string) => {
    if (!canEditStoryProgress()) return;
    const chapter = profileChapters.value.find((value) => value.id === chapterId);
    storyToggles.toggleChapter(
      chapterId,
      chapter,
      storyChapterCompletionState.value[chapterId] === true
    );
  };
  const handleStoryObjectiveToggle = (chapterId: string, objectiveId: string) => {
    if (!canEditStoryProgress()) return;
    const chapter = profileChapters.value.find((value) => value.id === chapterId);
    const objective = orderedStoryObjectives(chapter?.objectives).find(
      (value) => value.id === objectiveId
    );
    storyToggles.toggleObjective(chapterId, objectiveId, objective);
  };
  const totalStoryMainObjectives = computed(() => {
    let count = 0;
    for (const chapter of profileChapters.value) {
      count += orderedStoryObjectives(chapter.objectives).filter(
        (objective) => objective.type === 'main'
      ).length;
    }
    return count;
  });
  const completedStoryMainObjectives = computed(() => {
    const storyProgress = effectiveStoryProgress(
      modeData.value.storyChapters,
      profileChapters.value
    );
    let count = 0;
    for (const chapter of profileChapters.value) {
      const chapterProgress = storyProgress[chapter.id];
      for (const obj of orderedStoryObjectives(chapter.objectives).filter(
        (o) => o.type === 'main'
      )) {
        if (chapterProgress?.objectives?.[obj.id]?.complete === true) count++;
      }
    }
    return count;
  });
  const hideoutPartLabelById = computed(() =>
    buildHideoutPartLabelById(profileHideoutRequirements.value, t)
  );
  const totalKappaTasks = computed(
    () => countedTasks.value.filter((task) => task.kappaRequired === true).length
  );
  const completedKappaTasks = computed(() =>
    countedTasks.value.reduce(
      (count, task) =>
        task.kappaRequired === true && isTaskSuccessful(task.id) ? count + 1 : count,
      0
    )
  );
  const completedTaskIdSet = computed(() => {
    const ids = new Set<string>();
    for (const task of relevantTasks.value) {
      if (isTaskSuccessful(task.id)) ids.add(task.id);
    }
    return ids;
  });
  const totalLightkeeperTasks = computed(
    () => countedTasks.value.filter((task) => task.lightkeeperRequired === true).length
  );
  const completedLightkeeperTasks = computed(() =>
    countedTasks.value.reduce(
      (count, task) =>
        task.lightkeeperRequired === true && isTaskSuccessful(task.id) ? count + 1 : count,
      0
    )
  );
  const taskCompletionPct = computed(() =>
    calculatePercentageNum(completedTasks.value, totalTasks.value)
  );
  const objectiveCompletionPct = computed(() =>
    calculatePercentageNum(completedObjectives.value, totalObjectives.value)
  );
  const hideoutCompletionPct = computed(() =>
    calculatePercentageNum(completedHideoutModules.value, totalHideoutModules.value)
  );
  const timelineAllEvents = computed<TimelineEvent[]>(() =>
    buildTimelineEvents(
      {
        tasks: relevantTasks.value,
        taskCompletions: taskCompletions.value,
        objectiveCompletions: objectiveCompletions.value,
        objectiveMetaById: objectiveMetaById.value,
        hideoutModuleCompletions: hideoutModuleCompletions.value,
        hideoutModuleLabelById: hideoutModuleLabelById.value,
        hideoutPartCompletions: hideoutPartCompletions.value,
        hideoutPartLabelById: hideoutPartLabelById.value,
      },
      t
    )
  );
  const activityClock = ref(Date.now());
  let midnightTimer: ReturnType<typeof setTimeout> | undefined;
  function refreshActivityClock() {
    clearTimeout(midnightTimer);
    const now = Date.now();
    activityClock.value = now;
    const tomorrow = new Date(now);
    tomorrow.setHours(24, 0, 0, 0);
    midnightTimer = setTimeout(refreshActivityClock, tomorrow.getTime() - now);
  }
  onMounted(refreshActivityClock);
  useEventListener('pageshow', refreshActivityClock);
  useEventListener('focus', refreshActivityClock);
  useEventListener(
    () => (import.meta.client ? document : null),
    'visibilitychange',
    refreshActivityClock
  );
  onUnmounted(() => clearTimeout(midnightTimer));
  const activityHeatmap = computed(() =>
    buildActivityHeatmap(
      timelineAllEvents.value.map((event) => event.timestamp),
      undefined,
      activityClock.value
    )
  );
  const days = computed(() => dailyActivity(timelineAllEvents.value, activityClock.value));
  const timelineEvents = computed(() =>
    groupedActivity(groupTimelineEvents(timelineAllEvents.value, t), relevantTasks.value).slice(
      0,
      TIMELINE_LIMIT
    )
  );
  const firstProgressTimestamp = computed(() => {
    if (!timelineAllEvents.value.length) return null;
    return timelineAllEvents.value[timelineAllEvents.value.length - 1]?.timestamp ?? null;
  });
  const latestProgressTimestamp = computed(() => {
    if (!timelineAllEvents.value.length) return null;
    return timelineAllEvents.value[0]?.timestamp ?? null;
  });
  const recentCompletedTasks = computed(() => {
    // Midnight and resume invalidate the count even when progress has not changed.
    void activityClock.value;
    const threshold = Date.now() - 7 * DAY_MS;
    return relevantTasks.value.reduce((count, task) => {
      if (!isTaskSuccessful(task.id)) return count;
      const timestamp = getTaskTimestamp(task.id);
      return timestamp && timestamp >= threshold ? count + 1 : count;
    }, 0);
  });
  const completedTaskTimestamps = computed(() => {
    const timestamps: number[] = [];
    for (const task of relevantTasks.value) {
      if (!isTaskSuccessful(task.id)) continue;
      const timestamp = getTaskTimestamp(task.id);
      if (timestamp) timestamps.push(timestamp);
    }
    return timestamps;
  });
  const completedKappaTaskTimestamps = computed(() => {
    const timestamps: number[] = [];
    for (const task of relevantTasks.value) {
      if (task.kappaRequired !== true || !isTaskSuccessful(task.id)) continue;
      const timestamp = getTaskTimestamp(task.id);
      if (timestamp) timestamps.push(timestamp);
    }
    return timestamps;
  });
  const kappaCriticalPathFloor = () =>
    computeCriticalPathFloor(
      countedTasks.value.filter(
        (task) => task.kappaRequired === true && !isTaskSuccessful(task.id)
      ),
      allTasksById.value,
      completedTaskIdSet.value,
      profileLevel.value
    ).floor;
  const kappaProjection = computed<KappaProjection>(() =>
    buildKappaProjection(
      {
        total: totalKappaTasks.value,
        completed: completedKappaTasks.value,
        completedKappaTimestamps: completedKappaTaskTimestamps.value,
        completedTaskTimestamps: completedTaskTimestamps.value,
        firstProgressTimestamp: firstProgressTimestamp.value,
        criticalPathFloor: kappaCriticalPathFloor,
      },
      { t, formatNumber }
    )
  );
  const kappaConfidenceLabel = computed(() => {
    if (kappaProjection.value.confidence === 'high') {
      return t('page.profile.confidence_high', 'High confidence');
    }
    if (kappaProjection.value.confidence === 'medium') {
      return t('page.profile.confidence_medium', 'Medium confidence');
    }
    return t('page.profile.confidence_low', 'Low confidence');
  });
  const kappaConfidenceClass = computed(() => {
    if (kappaProjection.value.confidence === 'high') {
      return 'border border-success-500/30 bg-success-700/25 text-success-200';
    }
    if (kappaProjection.value.confidence === 'medium') {
      return 'border border-info-500/30 bg-info-700/25 text-info-200';
    }
    return 'border border-warning-500/30 bg-warning-700/25 text-warning-200';
  });
  const hideoutProgressLabel = computed(() =>
    profileHideoutStations.value
      ? `${formatNumber(completedHideoutModules.value)}/${formatNumber(totalHideoutModules.value)}`
      : undefined
  );
  const hideoutCatalogStatus = computed(() =>
    profileMetadataLoading.value
      ? t('page.profile.loading_data', 'Loading progression metadata...')
      : t('page.profile.hideout_catalog_unavailable', 'Hideout data is unavailable for this mode.')
  );
  const earnedAchievements = computed(() =>
    achievementsList.value.filter(
      (entry) => modeData.value.achievements?.[entry.id]?.complete === true
    )
  );
  const showcaseAchievements = computed(() =>
    selectShowcaseAchievements(
      achievementsList.value,
      modeData.value.achievements,
      activeCustomization.value.pinnedAchievementIds,
      locale.value
    )
  );
  const traderStandings = computed(() =>
    buildTraderStandings(profileTraders.value, profileEffectiveTraders.value)
  );
  const operatorSummaryLine = computed(() =>
    buildOperatorSummaryLine(
      {
        completedTasks: completedTasks.value,
        totalTasks: totalTasks.value,
        completedKappa: completedKappaTasks.value,
        totalKappa: totalKappaTasks.value,
      },
      t
    )
  );
  const progressStripTiles = computed<ProgressStripTile[]>(() => [
    {
      id: 'tasks',
      label: t('common.tasks', 'Tasks'),
      value: `${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)}`,
      caption: t('page.profile.strip_objectives_caption', {
        completed: formatNumber(completedObjectives.value),
        total: formatNumber(totalObjectives.value),
      }),
      percentage: taskCompletionPct.value,
      icon: 'i-mdi-clipboard-check-outline',
      iconClass: 'text-success-400',
      pctClass: 'text-success-300 light:text-success-700',
      barClass: 'bg-success-500/80',
    },
    {
      id: 'hideout',
      label: t('common.hideout', 'Hideout'),
      value: hideoutProgressLabel.value ?? '—',
      caption: hideoutProgressLabel.value
        ? t('page.profile.strip_hideout_caption')
        : hideoutCatalogStatus.value,
      percentage: hideoutCompletionPct.value,
      icon: 'i-mdi-home-city-outline',
      iconClass: 'text-warning-400',
      pctClass: 'text-warning-300 light:text-warning-700',
      barClass: 'bg-warning-500/80',
    },
    {
      id: 'storyline',
      label: t('common.storyline', 'Storyline'),
      value:
        totalStoryMainObjectives.value > 0
          ? `${formatNumber(completedStoryMainObjectives.value)}/${formatNumber(totalStoryMainObjectives.value)}`
          : '—',
      caption: t('page.profile.strip_storyline_caption'),
      percentage: calculatePercentageNum(
        completedStoryMainObjectives.value,
        totalStoryMainObjectives.value
      ),
      icon: 'i-mdi-book-open-variant',
      iconClass: 'text-info-400',
      pctClass: 'text-info-300 light:text-info-700',
      barClass: 'bg-info-500/80',
    },
    {
      id: 'achievements',
      label: t('page.profile.achievements'),
      value:
        achievementsList.value.length > 0
          ? `${formatNumber(earnedAchievements.value.length)}/${formatNumber(achievementsList.value.length)}`
          : '—',
      caption: t('page.profile.strip_achievements_caption'),
      percentage: calculatePercentageNum(
        earnedAchievements.value.length,
        achievementsList.value.length
      ),
      icon: 'i-mdi-trophy-outline',
      iconClass: 'text-primary-400',
      pctClass: 'text-primary-300 light:text-primary-700',
      barClass: 'bg-primary-500/80',
    },
  ]);
  const dateFormatter = computed(
    () => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' })
  );
  const dateTimeFormatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value, {
        timeStyle: 'short',
      })
  );
  const formatDate = (timestamp: number | null): string =>
    timestamp ? dateFormatter.value.format(timestamp) : t('page.profile.no_date', 'No data yet');
  const formatDateTime = (timestamp: number): string => dateTimeFormatter.value.format(timestamp);
  const firstProgressLabel = computed(() => formatDate(firstProgressTimestamp.value));
  const latestProgressLabel = computed(() => formatDate(latestProgressTimestamp.value));
  const profileShareUserId = computed(
    () => sharedUserId.value ?? normalizeUserId($supabase.user?.id ?? null)
  );
  const sharePath = computed(() => {
    if (sharedHandle.value) {
      return profileHandlePath(sharedHandle.value, normalizeMode(route.params.mode) ?? undefined);
    }
    if (!sharedUserId.value && ownHandle.value && !preferencesStore.getStreamerMode) {
      return profileHandlePath(ownHandle.value, selectedMode.value);
    }
    if (profileShareUserId.value) {
      return `/profile/${profileShareUserId.value}/${selectedMode.value}`;
    }
    return `/profile?mode=${selectedMode.value}`;
  });
  const shareUrl = computed(() =>
    import.meta.client && typeof window !== 'undefined'
      ? `${window.location.origin}${sharePath.value}`
      : sharePath.value
  );
  const publicAppearancePreviewUrl = computed(() =>
    canPublishAppearance.value
      ? `${sharePath.value}${sharePath.value.includes('?') ? '&' : '?'}publicPreview=1`
      : undefined
  );
  const shareIsPrivate = computed(() => {
    if (isViewingSharedProfile.value) {
      return Boolean(sharedProfileData.value) && !sharedProfilePublic.value;
    }
    return !profileVisibility[selectedMode.value];
  });
  const canShareProfile = computed(() => canRenderProfileContent.value && !shareIsPrivate.value);
  const profileAccess = computed(() => {
    if (isViewingSharedProfile.value) {
      return canRenderProfileContent.value
        ? sharedProfilePublic.value
          ? 'public'
          : 'private'
        : null;
    }
    if (!visibilityLoadedFor.value || visibilityLoadedFor.value !== currentProfileUserId())
      return null;
    return shareIsPrivate.value ? 'private' : 'public';
  });
  const shareSnapshot = computed(() => {
    const lines = [
      `${displayName.value} • ${modeLabel.value} profile`,
      `Level ${formatNumber(profileLevel.value)} ${modeFaction.value}`,
      `Tasks: ${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)} (${taskCompletionPct.value.toFixed(1)}%)`,
      `Objectives: ${formatNumber(completedObjectives.value)}/${formatNumber(totalObjectives.value)} (${objectiveCompletionPct.value.toFixed(1)}%)`,
      ...(hideoutProgressLabel.value
        ? [
            `Hideout modules: ${hideoutProgressLabel.value} (${hideoutCompletionPct.value.toFixed(1)}%)`,
          ]
        : []),
      `Kappa: ${formatNumber(completedKappaTasks.value)}/${formatNumber(totalKappaTasks.value)}`,
      `Lightkeeper: ${formatNumber(completedLightkeeperTasks.value)}/${formatNumber(totalLightkeeperTasks.value)}`,
      kappaEtaSnapshotLine(kappaProjection.value, formatNumber, formatDate),
      ...(canShareProfile.value ? [`Profile link: ${shareUrl.value}`] : []),
    ];
    return lines.join('\n');
  });
  const copyProfileSnapshot = async () => {
    await copyToClipboard(shareSnapshot.value);
  };
  const operatorCardPayload = computed<OperatorCardPayload>(() => ({
    displayName: displayName.value,
    handle: displayedHandle.value,
    modeLabel: modeLabel.value,
    faction: modeFaction.value,
    level: profileLevel.value,
    prestigeLevel: modeData.value.prestigeLevel ?? 0,
    supporterLabel:
      profileSupporterBadge.value === 'active_subscriber'
        ? t('page.profile.badge_active_subscriber', 'Active Subscriber')
        : profileSupporterBadge.value === 'supporter'
          ? t('page.profile.badge_supporter', 'Supporter')
          : null,
    bio: activeCustomization.value.bio || operatorSummaryLine.value,
    accent: activeCustomization.value.accent,
    stats: [
      {
        label: t('common.tasks', 'Tasks'),
        value: `${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)}`,
        sub: `${taskCompletionPct.value.toFixed(1)}%`,
        percent: taskCompletionPct.value,
      },
      {
        label: t('common.hideout', 'Hideout'),
        value: hideoutProgressLabel.value ?? '—',
        sub: `${hideoutCompletionPct.value.toFixed(1)}%`,
        percent: hideoutCompletionPct.value,
      },
      {
        label: t('common.kappa_tasks', 'Kappa Tasks'),
        value: `${formatNumber(completedKappaTasks.value)}/${formatNumber(totalKappaTasks.value)}`,
        sub: `${calculatePercentageNum(completedKappaTasks.value, totalKappaTasks.value).toFixed(1)}%`,
        percent: calculatePercentageNum(completedKappaTasks.value, totalKappaTasks.value),
      },
    ],
    footerUrl: canShareProfile.value ? shareUrl.value : 'tarkovtracker.org',
  }));
  const showMetadataHint = computed(
    () => canRenderProfileContent.value && profileMetadataLoading.value
  );
  const statusAlert = computed(() => {
    if (showSharedProfileLoading.value) {
      return {
        icon: 'i-mdi-loading',
        color: 'info' as const,
        title: t('page.profile.loading_shared_profile', 'Loading shared profile...'),
      };
    }
    if (sharedProfileError.value) {
      return {
        icon: 'i-mdi-lock-alert-outline',
        color: 'warning' as const,
        title: sharedProfileError.value,
      };
    }
    if (showMetadataHint.value) {
      return {
        icon: 'i-mdi-database-sync',
        color: 'info' as const,
        title: t('page.profile.loading_data', 'Loading progression metadata...'),
      };
    }
    return null;
  });
  const isInactiveOwnMode = computed(
    () => !isViewingSharedProfile.value && !isViewingCurrentMode.value
  );
  const handleAchievementChange = (id: string, complete: boolean) => {
    if (isViewingCurrentMode.value) tarkovStore.setAchievement(id, complete);
  };
  const selectedProfileTab = computed(
    () => PROFILE_TAB_PANELS.find((panel) => panel === route.query.tab) ?? 'overview'
  );
  const visibleProfileTab = computed<ProfileTab | null>(() =>
    canRenderProfileContent.value ? selectedProfileTab.value : null
  );
  const profileTabItems = computed(() => [
    {
      value: 'tasks',
      label: t('common.tasks', 'Tasks'),
      icon: 'i-mdi-clipboard-check-outline',
    },
    {
      value: 'hideout',
      label: t('common.hideout', 'Hideout'),
      icon: 'i-mdi-home-city-outline',
    },
    {
      value: 'storyline',
      label: t('common.storyline', 'Storyline'),
      icon: 'i-mdi-book-open-variant',
    },
    {
      value: 'achievements',
      label: t('page.profile.achievements'),
      icon: 'i-mdi-trophy-outline',
    },
  ]);
  const onTabChange = (value: string | number) => {
    const panel = PROFILE_TAB_PANELS.find((item) => item === value);
    if (!panel || panel === selectedProfileTab.value) return;
    const query = { ...route.query, tab: panel === 'overview' ? undefined : panel };
    void router.push({ query, hash: route.hash });
  };
</script>
