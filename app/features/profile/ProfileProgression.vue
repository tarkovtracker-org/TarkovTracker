<template>
  <div class="min-h-[calc(100vh-250px)] px-3 py-6 sm:px-6">
    <div class="mx-auto max-w-350 space-y-4 sm:space-y-6">
      <UAlert v-if="profileMetadataError" color="error" :title="t('app_bar.error_loading')" />
      <section
        class="bg-surface-900 border-line relative overflow-hidden rounded-xl border p-4 shadow-md sm:p-6"
      >
        <div class="pointer-events-none absolute inset-0" :class="modeTheme.heroBackdrop"></div>
        <div class="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex items-start gap-3 sm:gap-4">
            <div
              class="ring-default bg-surface-800 flex h-14 w-14 shrink-0 items-center justify-center rounded-lg ring-1 sm:h-16 sm:w-16"
              :class="modeTheme.iconTint"
            >
              <UIcon :name="modeTheme.icon" class="h-7 w-7 sm:h-8 sm:w-8" />
            </div>
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="light:text-surface-50 text-xl font-bold text-white sm:text-2xl">
                  {{ displayName }}
                </h1>
                <UBadge variant="soft" size="sm" :class="modeTheme.modeBadgeClass">
                  {{ modeLabel }}
                </UBadge>
                <ProfileSupporterBadge :badge="profileSupporterBadge" :holiday="showHolidayBadge" />
                <UBadge v-if="isViewingSharedProfile" color="info" variant="soft" size="sm">
                  {{ t('page.profile.shared_view', 'Shared View') }}
                </UBadge>
                <UBadge color="neutral" variant="soft" size="sm">
                  {{ modeFaction }}
                </UBadge>
                <NuxtLink
                  v-if="tarkovDevProfileUrl"
                  :to="tarkovDevProfileUrl"
                  external
                  target="_blank"
                  rel="noopener noreferrer"
                  class="bg-info-700/25 text-info-200 border-info-500/30 hover:bg-info-700/40 light:border-info-600/40 light:text-info-800 light:hover:bg-info-100/70 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors"
                >
                  <UIcon name="i-mdi-open-in-new" class="h-3 w-3" />
                  {{ t('common.view_on_tarkov_dev', 'View on Tarkov.dev') }}
                </NuxtLink>
              </div>
              <p class="text-surface-300 text-sm sm:text-base">
                {{ storyHeadline }}
              </p>
              <p class="text-surface-400 text-xs sm:text-sm">
                {{ storySubline }}
              </p>
            </div>
          </div>
          <div class="flex w-full flex-col gap-3 lg:w-auto lg:min-w-[340px]">
            <div
              class="border-line flex overflow-hidden rounded-md border"
              role="group"
              :aria-label="t('page.profile.mode_toggle_label')"
            >
              <button
                type="button"
                :aria-pressed="selectedMode === GAME_MODES.PVP"
                :disabled="!canSelectProfileMode(GAME_MODES.PVP)"
                data-profile-mode="pvp"
                class="focus:ring-pvp-400 flex min-h-8 flex-1 items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold uppercase transition-colors focus:z-10 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                :class="pvpToggleClass"
                @click="selectProfileMode(GAME_MODES.PVP)"
              >
                <GameModeBadge :mode="GAME_MODES.PVP" class="-my-1" />
                <span class="leading-none">{{ t('common.pvp', 'PvP') }}</span>
              </button>
              <button
                type="button"
                :aria-pressed="selectedMode === GAME_MODES.PVE"
                :disabled="!canSelectProfileMode(GAME_MODES.PVE)"
                data-profile-mode="pve"
                class="focus:ring-pve-400 flex min-h-8 flex-1 items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold uppercase transition-colors focus:z-10 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                :class="pveToggleClass"
                @click="selectProfileMode(GAME_MODES.PVE)"
              >
                <GameModeBadge :mode="GAME_MODES.PVE" class="-my-1" />
                <span class="leading-none">{{ t('common.pve', 'PvE') }}</span>
              </button>
              <button
                type="button"
                :aria-pressed="selectedMode === GAME_MODES.SEASONAL"
                :disabled="!canSelectProfileMode(GAME_MODES.SEASONAL)"
                data-profile-mode="seasonal"
                class="focus:ring-warning-400 flex min-h-8 flex-1 items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold uppercase transition-colors focus:z-10 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                :class="seasonalToggleClass"
                @click="selectProfileMode(GAME_MODES.SEASONAL)"
              >
                <GameModeBadge :mode="GAME_MODES.SEASONAL" class="-my-1" />
                <span class="leading-none">
                  {{ t('profile.season_short', { season: ACTIVE_SEASON_NUMBER }, 'S{season}') }}
                </span>
              </button>
            </div>
            <ProfileSharingActions
              :can-share-profile="canShareProfile"
              :can-copy-snapshot="canRenderProfileContent"
              :is-viewing-shared-profile="isViewingSharedProfile"
              :share-url="shareUrl"
              :share-is-private="shareIsPrivate"
              :share-access-label="shareAccessLabel"
              @copy-link="copyToClipboard(shareUrl)"
              @copy-snapshot="copyProfileSnapshot"
              @open-tasks="router.push('/tasks')"
            />
          </div>
        </div>
      </section>
      <UAlert
        v-if="isViewingSharedProfile && sharedProfileLoading"
        icon="i-mdi-loading"
        color="info"
        variant="soft"
        :title="t('page.profile.loading_shared_profile', 'Loading shared profile...')"
      />
      <UAlert
        v-else-if="sharedProfileError"
        icon="i-mdi-lock-alert-outline"
        color="warning"
        variant="soft"
        :title="sharedProfileError"
      />
      <UAlert
        v-else-if="showMetadataHint"
        icon="i-mdi-database-sync"
        color="info"
        variant="soft"
        :title="t('page.profile.loading_data', 'Loading progression metadata...')"
      />
      <template v-if="canRenderProfileContent">
        <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article
            v-for="card in statCards"
            :key="card.id"
            class="bg-surface-900 border-line rounded-lg border p-4"
          >
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="text-surface-400 text-xs font-semibold tracking-wider uppercase">
                {{ card.label }}
              </div>
              <div
                class="flex h-8 w-8 items-center justify-center rounded-md"
                :class="statToneClasses[card.tone].chip"
              >
                <UIcon
                  :name="card.icon"
                  class="h-4.5 w-4.5"
                  :class="statToneClasses[card.tone].icon"
                />
              </div>
            </div>
            <div class="light:text-surface-50 text-xl font-bold text-white">{{ card.value }}</div>
            <div class="text-surface-400 mt-0.5 text-xs">{{ card.meta }}</div>
            <div class="bg-surface-800/60 mt-3 h-1.5 overflow-hidden rounded-full">
              <div
                class="h-full rounded-full transition-[width] duration-300"
                :class="statToneClasses[card.tone].bar"
                :style="{ width: `${card.percentage.toFixed(2)}%` }"
              ></div>
            </div>
          </article>
        </section>
        <UTabs
          :items="profileTabItems"
          :ui="{
            label: 'max-md:sr-only',
            trailingBadge: 'max-xl:hidden',
            trigger: 'justify-center',
          }"
          :model-value="String(selectedTabIndex)"
          class="w-full"
          @update:model-value="onTabChange"
        />
        <ProfileOverviewTab
          v-if="selectedTabIndex === 0"
          :timeline-highlight="modeTheme.timelineHighlight"
          :story-highlight="modeTheme.storyHighlight"
          :first-progress-label="firstProgressLabel"
          :latest-progress-label="latestProgressLabel"
          :recent-completed-tasks="recentCompletedTasks"
          :timeline-events="timelineEvents"
          :timeline-tone-classes="timelineToneClasses"
          :story-paragraph="storyParagraph"
          :next-milestone-copy="nextMilestoneCopy"
          :total-tracked-actions="totalTrackedActions"
          :achievement-rows="achievementRows"
          :kappa-projection="kappaProjection"
          :kappa-confidence-class="kappaConfidenceClass"
          :kappa-confidence-label="kappaConfidenceLabel"
          :completed-kappa-tasks="completedKappaTasks"
          :total-kappa-tasks="totalKappaTasks"
          :format-date="formatDate"
          :format-date-time="formatDateTime"
        />
        <ProfileTasksTab
          v-else-if="selectedTabIndex === 1"
          :counted-tasks="countedTasks"
          :is-task-successful="isTaskSuccessful"
          :is-task-failed="isTaskFailed"
          :is-task-locked="isTaskLocked"
          :objective-completions="objectiveCompletions"
        />
        <ProfileHideoutTab
          v-else-if="selectedTabIndex === 2"
          :hideout-stations="profileHideoutStations"
          :hideout-module-completion-state="hideoutModuleCompletionState"
          :hideout-catalog-status="hideoutCatalogStatus"
        />
        <ProfileStorylineTab
          v-else-if="selectedTabIndex === 3"
          :chapters="profileChapters"
          :story-chapter-completion-state="storyChapterCompletionState"
          :story-objective-completion-state="storyObjectiveCompletionState"
          :read-only="!isViewingCurrentMode"
          :completed-objective-ids="storyCompletedObjectiveIds"
          @toggle-chapter="handleStoryChapterToggle"
          @toggle-objective="handleStoryObjectiveToggle"
        />
        <ProfileAchievementsTab
          v-else
          :key="selectedMode"
          :mode="selectedMode"
          :progress="modeData.achievements"
          :inactive="isInactiveOwnMode"
          :read-only="!isViewingCurrentMode"
          @change="handleAchievementChange"
        />
      </template>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computeInvalidProgress } from '@tarkovtracker/progress-contracts/progressInvalidation';
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { useProfileTaskMetadata } from '@/composables/useProfileTaskMetadata';
  import {
    computeConfidence,
    computeCriticalPathFloor,
    dampenPace,
  } from '@/features/profile/kappaProjectionHelpers';
  import ProfileAchievementsTab from '@/features/profile/ProfileAchievementsTab.vue';
  import ProfileHideoutTab from '@/features/profile/ProfileHideoutTab.vue';
  import ProfileOverviewTab from '@/features/profile/ProfileOverviewTab.vue';
  import {
    DAY_MS,
    countDaysInclusive,
    normalizeMode,
    normalizeSharedProgressData,
    normalizeTimestamp,
    normalizeUserId,
  } from '@/features/profile/profileProgressionHelpers';
  import ProfileSharingActions from '@/features/profile/ProfileSharingActions.vue';
  import {
    buildHideoutModuleCompletionState,
    getCountedTasks,
  } from '@/features/profile/profileStats';
  import ProfileStorylineTab from '@/features/profile/ProfileStorylineTab.vue';
  import ProfileSupporterBadge from '@/features/profile/ProfileSupporterBadge.vue';
  import ProfileTasksTab from '@/features/profile/ProfileTasksTab.vue';
  import { buildTaskEvaluations } from '@/stores/taskAvailability';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { ACTIVE_SEASON_NUMBER, GAME_MODES, type GameMode } from '@/utils/constants';
  import { isTaskAvailableForEdition as checkTaskEdition } from '@/utils/editionHelpers';
  import { calculatePercentageNum, useLocaleNumberFormatter } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import { buildPrestigeTaskMap } from '@/utils/prestige';
  import {
    isProfileHandle,
    profileHandlePath,
    SHARED_PROFILE_MODES_HEADER,
  } from '@/utils/profileHandle';
  import {
    getOwnProfileSupporterBadge,
    normalizeProfileSupporterBadge,
    type ProfileSupporterBadge as SupporterBadge,
  } from '@/utils/profileSupporterBadge';
  import {
    createProfileVisibility,
    fetchProfileVisibilityRows,
    isCurrentProfileVisibilityRequest,
    loadCurrentProfileVisibility,
  } from '@/utils/profileVisibility';
  import { effectiveStoryProgress } from '@/utils/storylineCompletion';
  import { orderedStoryObjectives, createStoryProgressToggles } from '@/utils/storylineObjectives';
  import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileUrl';
  import { projectTaskIdentityProgress } from '@/utils/taskIdentityReadModel';
  import { projectDuplicateObjectiveProgress } from '@/utils/taskNormalization';
  import { getCompletionFlags, isTaskActive, type RawTaskCompletion } from '@/utils/taskStatus';
  import { filterTasksByTypeSettings, type TaskTypeFilterOptions } from '@/utils/taskTypeFilters';
  import type {
    AchievementRow,
    KappaProjection,
    TimelineEvent,
    TimelineTone,
  } from '@/features/profile/profileTypes';
  import type { UserProgressData } from '@/stores/progressState';
  import type { Task } from '@/types/tarkov';
  const MIN_ESTIMATE_SAMPLE = 3;
  const TIMELINE_LIMIT = 12;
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
  type StatTone = 'info' | 'primary' | 'success' | 'warning';
  interface SharedProfileResponse {
    data: unknown;
    gameEdition: number | null;
    mode: GameMode;
    profilePublic?: boolean;
    publicModes?: GameMode[];
    supporterBadge?: unknown;
    christmas2026?: boolean;
    visibility: 'owner' | 'public';
  }
  interface StatCard {
    id: string;
    icon: string;
    label: string;
    meta: string;
    percentage: number;
    tone: StatTone;
    value: string;
  }
  interface ModeTheme {
    heroBackdrop: string;
    icon: string;
    iconTint: string;
    modeBadgeClass: string;
    storyHighlight: 'info' | 'pve' | 'pvp';
    timelineHighlight: 'info' | 'pve' | 'pvp';
  }
  const MODE_THEMES: Record<GameMode, ModeTheme> = {
    pvp: {
      heroBackdrop:
        'bg-gradient-to-r from-pvp-900 via-primary-900/35 to-surface-900 light:from-pvp-100/80 light:via-primary-100/40 light:to-surface-850',
      icon: 'i-mdi-sword-cross',
      iconTint: 'text-pvp-300 light:text-pvp-700',
      modeBadgeClass:
        'border border-pvp-500/30 bg-pvp-700/25 text-pvp-200 light:border-pvp-600/40 light:text-pvp-900',
      storyHighlight: 'pvp',
      timelineHighlight: 'pvp',
    },
    pve: {
      heroBackdrop:
        'bg-gradient-to-r from-pve-900 via-secondary-900/35 to-surface-900 light:from-pve-100/80 light:via-secondary-100/40 light:to-surface-850',
      icon: 'i-mdi-account-group',
      iconTint: 'text-pve-300 light:text-pve-700',
      modeBadgeClass:
        'border border-pve-500/30 bg-pve-700/25 text-pve-200 light:border-pve-600/40 light:text-pve-900',
      storyHighlight: 'pve',
      timelineHighlight: 'pve',
    },
    seasonal: {
      heroBackdrop:
        'bg-gradient-to-r from-warning-950 via-warning-900/25 to-surface-900 light:from-warning-100/80 light:via-warning-100/40 light:to-surface-850',
      icon: 'i-mdi-calendar-star',
      iconTint: 'text-warning-300 light:text-warning-700',
      modeBadgeClass:
        'border border-warning-500/30 bg-warning-700/20 text-warning-200 light:border-warning-600/40 light:text-warning-800',
      storyHighlight: 'pvp',
      timelineHighlight: 'pvp',
    },
  };
  const statToneClasses = {
    primary: {
      bar: 'bg-primary-500/70',
      chip: 'bg-primary-700/25',
      icon: 'text-primary-300',
    },
    info: {
      bar: 'bg-info-500/70',
      chip: 'bg-info-700/25',
      icon: 'text-info-300',
    },
    success: {
      bar: 'bg-success-500/70',
      chip: 'bg-success-700/25',
      icon: 'text-success-300',
    },
    warning: {
      bar: 'bg-warning-500/70',
      chip: 'bg-warning-700/25',
      icon: 'text-warning-300',
    },
  } as const satisfies Record<
    StatTone,
    {
      bar: string;
      chip: string;
      icon: string;
    }
  >;
  const timelineToneClasses = {
    primary: {
      chip: 'bg-primary-700/25',
      icon: 'text-primary-300',
    },
    info: {
      chip: 'bg-info-700/25',
      icon: 'text-info-300',
    },
    success: {
      chip: 'bg-success-700/25',
      icon: 'text-success-300',
    },
    error: {
      chip: 'bg-error-700/25',
      icon: 'text-error-300',
    },
  } as const satisfies Record<
    TimelineTone,
    {
      chip: string;
      icon: string;
    }
  >;
  const route = useRoute();
  const router = useRouter();
  const { t, locale } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  // Level cap comes from game data so the bar follows the game instead of a hardcoded level.
  const maxPlayerLevel = computed(() => metadataStore.maxPlayerLevel);
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const tarkovStore = useTarkovStore();
  const { copyToClipboard } = useCopyToClipboard();
  const { $supabase } = useNuxtApp();
  const {
    hasHolidayBadge,
    supporter,
    isActiveSubscriber,
    loadedUserId: loadedSupporterUserId,
  } = useSupporter();
  const formatNumber = useLocaleNumberFormatter();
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
  const selectedMode = ref<GameMode>(
    normalizeMode(route.params.mode) ??
      normalizeMode(route.query.mode) ??
      tarkovStore.getCurrentGameMode()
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
  } = useProfileTaskMetadata(
    selectedMode,
    computed(() => metadataStore.languageCode)
  );
  // Prefer the selected mode's catalog and fall back to the active mode's while
  // the mode-scoped request is pending or has failed. An empty catalog would
  // otherwise remove every edition restriction and drop edition-granted hideout
  // levels. The published overlay carries no mode-scoped editions today, so the
  // two agree in practice.
  const effectiveEditions = computed(() =>
    profileEditions.value.length > 0 ? profileEditions.value : metadataStore.editions
  );
  const profilePrestigeTaskMap = computed(() =>
    buildPrestigeTaskMap(profileTasks.value, profilePrestige.value)
  );
  const profileVisibility = reactive(createProfileVisibility());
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
  };
  const loadProfileVisibility = async () => {
    const requestId = ++profileVisibilityLoadId;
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
    () => ($supabase.user.loggedIn ? $supabase.user.id : null),
    () => void loadProfileVisibility(),
    { immediate: true }
  );
  watch(
    () => [route.params.mode, route.query.mode] as const,
    ([paramMode, queryMode]) => {
      const normalizedMode = normalizeMode(paramMode) ?? normalizeMode(queryMode);
      if (normalizedMode && normalizedMode !== selectedMode.value) {
        selectedMode.value = normalizedMode;
      }
    }
  );
  watch(selectedMode, (mode) => {
    if (sharedHandle.value) return;
    const sharedId = sharedUserId.value;
    if (sharedId) {
      const currentMode = normalizeMode(route.params.mode);
      const currentUserId = normalizeUserId(route.params.userId);
      if (currentMode === mode && currentUserId === sharedId) {
        return;
      }
      const nextQuery = { ...route.query };
      delete nextQuery.mode;
      delete nextQuery.user;
      void router.replace({
        path: `/profile/${sharedId}/${mode}`,
        query: nextQuery,
      });
      return;
    }
    const queryMode = normalizeMode(route.query.mode);
    if (queryMode === mode) {
      return;
    }
    void router.replace({
      query: {
        ...route.query,
        mode,
      },
    });
  });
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
      selectedMode.value = mode;
      return;
    }
    if (selectedMode.value !== mode || sharedProfileError.value) {
      void router.replace(profileHandlePath(handle, mode));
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
  const sharedProfileEdition = ref<number | null>(null);
  const sharedProfileData = ref<UserProgressData | null>(null);
  const sharedSupporterBadge = ref<SupporterBadge | null>(null);
  const sharedHoliday = ref(false);
  let sharedProfileRequestId = 0;
  const getAuthHeader = async (profileId: string): Promise<string | null> => {
    if (profileId.startsWith('@')) return null;
    try {
      const sessionResult = await $supabase.client.auth.getSession();
      const accessToken = sessionResult.data?.session?.access_token;
      if (!accessToken) {
        return null;
      }
      return `Bearer ${accessToken}`;
    } catch (error) {
      logger.warn('[Profile] Failed to fetch auth session for shared profile request:', error);
      return null;
    }
  };
  const sharedProfileErrorMessage = (statusCode: number | undefined) => {
    // Private and missing profiles both answer 404, so the copy must not distinguish them.
    if (statusCode === 404) {
      return t('page.profile.shared_not_found', 'Shared profile not found.');
    }
    if (statusCode === 503) {
      return t('page.profile.shared_unavailable', 'Shared profile is unavailable right now.');
    }
    return t('page.profile.shared_load_failed', 'Failed to load shared profile.');
  };
  const loadSharedProfile = async (userId: string, mode: GameMode | 'default') => {
    const requestId = ++sharedProfileRequestId;
    sharedProfileLoading.value = true;
    sharedProfilePublic.value = false;
    sharedProfileError.value = null;
    sharedProfileData.value = null;
    sharedSupporterBadge.value = null;
    sharedHoliday.value = false;
    sharedProfileEdition.value = null;
    try {
      const authHeader = await getAuthHeader(userId);
      const response = await $fetch<SharedProfileResponse>(`/api/profile/${userId}/${mode}`, {
        headers: {
          [SHARED_PROFILE_MODES_HEADER]: '1',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
      });
      if (requestId !== sharedProfileRequestId) {
        return;
      }
      sharedProfileOwner.value = response.visibility === 'owner';
      sharedPublicModes.value = response.publicModes;
      sharedProfileData.value = normalizeSharedProgressData(response.data, DEFAULT_PROGRESS_DATA);
      sharedSupporterBadge.value = normalizeProfileSupporterBadge(response.supporterBadge);
      sharedHoliday.value = response.christmas2026 === true;
      sharedProfilePublic.value =
        response.visibility === 'public' || response.profilePublic === true;
      if (mode === 'default') selectedMode.value = response.mode;
      sharedProfileEdition.value =
        typeof response.gameEdition === 'number' ? response.gameEdition : 1;
    } catch (error) {
      if (requestId !== sharedProfileRequestId) {
        return;
      }
      const statusCode =
        (error as { statusCode?: number }).statusCode ??
        (error as { status?: number }).status ??
        (error as { response?: { status?: number } }).response?.status;
      sharedProfileError.value = sharedProfileErrorMessage(statusCode);
      logger.warn('[Profile] Shared profile request failed:', {
        error,
        mode,
        statusCode,
        userId,
      });
    } finally {
      if (requestId === sharedProfileRequestId) {
        sharedProfileLoading.value = false;
      }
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
        sharedProfileLoading.value = false;
        sharedProfilePublic.value = false;
        sharedProfileError.value = null;
        sharedProfileData.value = null;
        sharedSupporterBadge.value = null;
        sharedHoliday.value = false;
        sharedProfileEdition.value = null;
        return;
      }
      void loadSharedProfile(nextSharedUserId, nextMode);
    },
    { immediate: true }
  );
  const isViewingSharedProfile = computed(() => Boolean(sharedUserId.value));
  const profileSupporterBadge = computed(() => {
    if (isViewingSharedProfile.value) return sharedSupporterBadge.value;
    if (
      preferencesStore.getStreamerMode ||
      loadedSupporterUserId.value !== $supabase.user.id ||
      !$supabase.user.loggedIn
    )
      return null;
    return getOwnProfileSupporterBadge(supporter.value, isActiveSubscriber.value);
  });
  const showHolidayBadge = computed(() =>
    isViewingSharedProfile.value
      ? sharedHoliday.value
      : !preferencesStore.getStreamerMode && !!hasHolidayBadge?.value
  );
  const canRenderProfileContent = computed(() => {
    if (!isViewingSharedProfile.value) {
      return true;
    }
    if (sharedProfileLoading.value || sharedProfileError.value) {
      return false;
    }
    return sharedProfileData.value !== null;
  });
  const modeTheme = computed(() => MODE_THEMES[selectedMode.value]);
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
    selectedMode.value === GAME_MODES.SEASONAL
      ? 'bg-warning-700 text-warning-50 shadow-inner'
      : 'bg-transparent text-warning-500 hover:bg-warning-950/50 hover:text-warning-300 light:text-warning-700 light:hover:bg-warning-100/70 light:hover:text-warning-800'
  );
  const modeData = computed<UserProgressData>(() => {
    const progress = isViewingSharedProfile.value
      ? (sharedProfileData.value ?? DEFAULT_PROGRESS_DATA)
      : tarkovStore.getModeProgressData(selectedMode.value);
    return projectTaskIdentityProgress(progress, profileTaskAliases.value);
  });
  const isViewingCurrentMode = computed(
    () => !isViewingSharedProfile.value && selectedMode.value === tarkovStore.getCurrentGameMode()
  );
  const profileGameEdition = computed(() => {
    if (isViewingSharedProfile.value) {
      return sharedProfileEdition.value ?? 1;
    }
    return tarkovStore.getGameEdition();
  });
  const displayName = computed(() => {
    const modeDisplayName = modeData.value.displayName;
    if (modeDisplayName && modeDisplayName.trim() !== '') {
      return modeDisplayName;
    }
    if (isViewingSharedProfile.value) {
      return t('page.profile.shared_player', 'Shared Player');
    }
    const fallbackName = tarkovStore.getDisplayName();
    if (fallbackName && fallbackName.trim() !== '') {
      return fallbackName;
    }
    return t('app_bar.user_label', 'User');
  });
  const modeFaction = computed(() => modeData.value.pmcFaction ?? 'USEC');
  const tarkovDevProfileUrl = computed(() => {
    if (isViewingSharedProfile.value) return undefined;
    return buildTarkovDevProfileUrl(tarkovStore.getTarkovUid(), selectedMode.value);
  });
  const profileLevel = computed(() => modeData.value.level ?? 1);
  const relevantTasks = computed<Task[]>(() => {
    const faction = modeFaction.value;
    const factionFiltered = profileTasks.value.filter((task) => {
      if (!task?.id) {
        return false;
      }
      const taskFaction = task.factionName ?? 'Any';
      if (taskFaction !== 'Any' && taskFaction !== faction) {
        return false;
      }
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
      if (task?.id) {
        lookup.set(task.id, task);
      }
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
    if (!completion || typeof completion === 'boolean') {
      return null;
    }
    return normalizeTimestamp(completion.timestamp);
  };
  const isTaskSuccessful = (taskId: string): boolean => {
    const completion = taskCompletions.value[taskId] as RawTaskCompletion;
    const flags = getCompletionFlags(completion);
    return flags.complete && !flags.failed;
  };
  const isTaskFailed = (taskId: string): boolean => {
    const completion = taskCompletions.value[taskId] as RawTaskCompletion;
    return getCompletionFlags(completion).failed;
  };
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
            traders: modeData.value.traders ?? {},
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
    )
      return false;
    return profileTaskEvaluations.value[taskId]?.profile?.available !== true;
  };
  const normalizedTaskCompletions = computed<
    Record<string, { complete?: boolean; failed?: boolean }>
  >(() => {
    const normalized: Record<string, { complete?: boolean; failed?: boolean }> = {};
    for (const [taskId, completion] of Object.entries(taskCompletions.value)) {
      const flags = getCompletionFlags(completion as RawTaskCompletion);
      normalized[taskId] = {
        complete: flags.complete,
        failed: flags.failed,
      };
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
    countedTasks.value.reduce((count, task) => {
      if (isTaskSuccessful(task.id)) {
        return count + 1;
      }
      return count;
    }, 0)
  );
  const failedTasks = computed(() =>
    relevantTasks.value.reduce((count, task) => {
      if (isTaskFailed(task.id)) {
        return count + 1;
      }
      return count;
    }, 0)
  );
  const remainingTasks = computed(() => Math.max(totalTasks.value - completedTasks.value, 0));
  const objectiveMetaById = computed(() => {
    const lookup = new Map<
      string,
      {
        description: string;
        taskName: string;
      }
    >();
    for (const task of countedTasks.value) {
      const taskName = task.name || t('common.task', 'Task');
      for (const objective of task.objectives ?? []) {
        if (!objective?.id) {
          continue;
        }
        lookup.set(objective.id, {
          description: objective.description || t('common.objective', 'Objective'),
          taskName,
        });
      }
    }
    return lookup;
  });
  const totalObjectives = computed(() => objectiveMetaById.value.size);
  const completedObjectives = computed(() => {
    let count = 0;
    for (const objectiveId of objectiveMetaById.value.keys()) {
      if (objectiveCompletions.value[objectiveId]?.complete === true) {
        count++;
      }
    }
    return count;
  });
  const hideoutModuleLabelById = computed(() => {
    const lookup = new Map<string, string>();
    for (const station of profileHideoutStations.value ?? []) {
      const stationName = station.name || t('common.hideout', 'Hideout');
      for (const level of station.levels ?? []) {
        if (!level?.id) {
          continue;
        }
        lookup.set(level.id, `${stationName} Lv.${level.level}`);
      }
    }
    return lookup;
  });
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
      if (hideoutModuleCompletionState.value[moduleId] === true) {
        count++;
      }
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
  // Own progress only: a shared profile's stranded marks are not the viewer's to act on.
  const storyCompletedObjectiveIds = (chapterId: string): string[] => {
    if (!canEditStoryProgress()) {
      return [];
    }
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
  const totalStoryChapters = computed(() => profileChapters.value.length);
  const completedStoryChapters = computed(() => {
    let count = 0;
    for (const chapterId of Object.keys(storyChapterCompletionState.value)) {
      if (storyChapterCompletionState.value[chapterId] === true) {
        count++;
      }
    }
    return count;
  });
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
        if (chapterProgress?.objectives?.[obj.id]?.complete === true) {
          count++;
        }
      }
    }
    return count;
  });
  const hideoutPartLabelById = computed(() => {
    const lookup = new Map<string, string>();
    for (const requirement of profileHideoutRequirements.value) {
      if (!requirement.id || lookup.has(requirement.id)) {
        continue;
      }
      const itemName =
        requirement.item?.name ||
        requirement.item?.shortName ||
        t('page.profile.hideout_item_fallback', 'Hideout item');
      lookup.set(requirement.id, itemName);
    }
    return lookup;
  });
  const completedHideoutParts = computed(() =>
    Object.values(hideoutPartCompletions.value).reduce((count, part) => {
      if (part?.complete === true) {
        return count + 1;
      }
      return count;
    }, 0)
  );
  const objectiveProgressCount = computed(() =>
    Object.values(objectiveCompletions.value).reduce((count, objective) => {
      return count + Math.max(0, objective?.count ?? 0);
    }, 0)
  );
  const hideoutProgressCount = computed(() =>
    Object.values(hideoutPartCompletions.value).reduce((count, part) => {
      return count + Math.max(0, part?.count ?? 0);
    }, 0)
  );
  const totalTrackedActions = computed(
    () => objectiveProgressCount.value + hideoutProgressCount.value
  );
  const totalKappaTasks = computed(
    () => countedTasks.value.filter((task) => task.kappaRequired === true).length
  );
  const completedKappaTasks = computed(() =>
    countedTasks.value.reduce((count, task) => {
      if (task.kappaRequired === true && isTaskSuccessful(task.id)) {
        return count + 1;
      }
      return count;
    }, 0)
  );
  const completedTaskIdSet = computed(() => {
    const ids = new Set<string>();
    for (const task of relevantTasks.value) {
      if (isTaskSuccessful(task.id)) {
        ids.add(task.id);
      }
    }
    return ids;
  });
  const totalLightkeeperTasks = computed(
    () => countedTasks.value.filter((task) => task.lightkeeperRequired === true).length
  );
  const completedLightkeeperTasks = computed(() =>
    countedTasks.value.reduce((count, task) => {
      if (task.lightkeeperRequired === true && isTaskSuccessful(task.id)) {
        return count + 1;
      }
      return count;
    }, 0)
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
  const timelineAllEvents = computed<TimelineEvent[]>(() => {
    const events: TimelineEvent[] = [];
    for (const task of relevantTasks.value) {
      const completion = taskCompletions.value[task.id] as RawTaskCompletion;
      if (!completion || typeof completion === 'boolean') {
        continue;
      }
      const timestamp = normalizeTimestamp(completion.timestamp);
      if (!timestamp) {
        continue;
      }
      const flags = getCompletionFlags(completion);
      if (flags.complete && !flags.failed) {
        events.push({
          key: `task:${task.id}`,
          icon: 'i-mdi-checkbox-marked-circle-outline',
          subtitle: task.trader?.name || t('page.profile.timeline_task', 'Task completion'),
          timestamp,
          title: task.name || t('common.task', 'Task'),
          tone: 'success',
        });
        continue;
      }
      if (flags.failed) {
        events.push({
          key: `task-failed:${task.id}`,
          icon: 'i-mdi-close-circle-outline',
          subtitle: t('page.profile.timeline_failed', 'Task branch failed'),
          timestamp,
          title: task.name || t('common.task', 'Task'),
          tone: 'error',
        });
      }
    }
    for (const [objectiveId, objective] of Object.entries(objectiveCompletions.value)) {
      if (!objective?.complete) {
        continue;
      }
      const timestamp = normalizeTimestamp(objective.timestamp);
      if (!timestamp) {
        continue;
      }
      const meta = objectiveMetaById.value.get(objectiveId);
      if (!meta) {
        continue;
      }
      events.push({
        key: `objective:${objectiveId}`,
        icon: 'i-mdi-bullseye-arrow',
        subtitle: meta.taskName,
        timestamp,
        title: meta.description,
        tone: 'info',
      });
    }
    for (const [moduleId, moduleProgress] of Object.entries(hideoutModuleCompletions.value)) {
      if (!moduleProgress?.complete) {
        continue;
      }
      const timestamp = normalizeTimestamp(moduleProgress.timestamp);
      if (!timestamp) {
        continue;
      }
      const moduleLabel =
        hideoutModuleLabelById.value.get(moduleId) ||
        t('page.profile.hideout_module_fallback', 'Hideout upgrade');
      events.push({
        key: `hideout-module:${moduleId}`,
        icon: 'i-mdi-home-city-outline',
        subtitle: t('page.profile.timeline_hideout', 'Hideout module completed'),
        timestamp,
        title: moduleLabel,
        tone: 'primary',
      });
    }
    for (const [partId, partProgress] of Object.entries(hideoutPartCompletions.value)) {
      if (!partProgress?.complete) {
        continue;
      }
      const timestamp = normalizeTimestamp(partProgress.timestamp);
      if (!timestamp) {
        continue;
      }
      const partLabel =
        hideoutPartLabelById.value.get(partId) ||
        t('page.profile.hideout_item_fallback', 'Hideout item');
      events.push({
        key: `hideout-part:${partId}`,
        icon: 'i-mdi-hammer-screwdriver',
        subtitle: t('page.profile.timeline_hideout_item', 'Hideout materials delivered'),
        timestamp,
        title: partLabel,
        tone: 'primary',
      });
    }
    events.sort((a, b) => b.timestamp - a.timestamp);
    return events;
  });
  const timelineEvents = computed(() => timelineAllEvents.value.slice(0, TIMELINE_LIMIT));
  const firstProgressTimestamp = computed(() => {
    if (!timelineAllEvents.value.length) {
      return null;
    }
    return timelineAllEvents.value[timelineAllEvents.value.length - 1]?.timestamp ?? null;
  });
  const latestProgressTimestamp = computed(() => {
    if (!timelineAllEvents.value.length) {
      return null;
    }
    return timelineAllEvents.value[0]?.timestamp ?? null;
  });
  const journeyDays = computed(() => {
    if (!firstProgressTimestamp.value || !latestProgressTimestamp.value) {
      return 0;
    }
    return countDaysInclusive(firstProgressTimestamp.value, latestProgressTimestamp.value);
  });
  const activeDays = computed(() => {
    if (!firstProgressTimestamp.value) {
      return 0;
    }
    return countDaysInclusive(firstProgressTimestamp.value, Date.now());
  });
  const recentCompletedTasks = computed(() => {
    const threshold = Date.now() - 7 * DAY_MS;
    return relevantTasks.value.reduce((count, task) => {
      if (!isTaskSuccessful(task.id)) {
        return count;
      }
      const timestamp = getTaskTimestamp(task.id);
      if (!timestamp || timestamp < threshold) {
        return count;
      }
      return count + 1;
    }, 0);
  });
  const nextTaskMilestone = computed(() => {
    const milestones = [25, 50, 75, 100];
    return milestones.find((milestone) => taskCompletionPct.value < milestone) ?? null;
  });
  const completedTaskTimestamps = computed(() => {
    const timestamps: number[] = [];
    for (const task of relevantTasks.value) {
      if (!isTaskSuccessful(task.id)) {
        continue;
      }
      const timestamp = getTaskTimestamp(task.id);
      if (!timestamp) {
        continue;
      }
      timestamps.push(timestamp);
    }
    return timestamps;
  });
  const completedKappaTaskTimestamps = computed(() => {
    const timestamps: number[] = [];
    for (const task of relevantTasks.value) {
      if (task.kappaRequired !== true || !isTaskSuccessful(task.id)) {
        continue;
      }
      const timestamp = getTaskTimestamp(task.id);
      if (!timestamp) {
        continue;
      }
      timestamps.push(timestamp);
    }
    return timestamps;
  });
  const kappaProjection = computed<KappaProjection>(() => {
    const total = totalKappaTasks.value;
    const completed = completedKappaTasks.value;
    if (total <= 0) {
      return {
        confidence: null,
        daysRemaining: null,
        detail: t('page.profile.kappa_unknown_detail', 'No Kappa tasks detected for this profile.'),
        etaTimestamp: null,
        headline: t('page.profile.kappa_unknown', 'Kappa timeline unavailable'),
        state: 'unknown',
      };
    }
    if (completed >= total) {
      const timestamps = completedKappaTaskTimestamps.value;
      if (timestamps.length >= 2) {
        const minTimestamp = Math.min(...timestamps);
        const maxTimestamp = Math.max(...timestamps);
        const days = countDaysInclusive(minTimestamp, maxTimestamp);
        return {
          confidence: 'high',
          daysRemaining: 0,
          detail: t('page.profile.kappa_done_detail', {
            days: formatNumber(days),
            total: formatNumber(total),
          }),
          etaTimestamp: maxTimestamp,
          headline: t('page.profile.kappa_done', 'Kappa complete in this mode'),
          state: 'completed',
        };
      }
      return {
        confidence: 'high',
        daysRemaining: 0,
        detail: t(
          'page.profile.kappa_done_detail_simple',
          'All Kappa tasks are complete in this profile.'
        ),
        etaTimestamp: null,
        headline: t('page.profile.kappa_done', 'Kappa complete in this mode'),
        state: 'completed',
      };
    }
    const remaining = total - completed;
    let sampleCount = 0;
    let sampleDays = 0;
    if (completedKappaTaskTimestamps.value.length >= MIN_ESTIMATE_SAMPLE) {
      sampleCount = completedKappaTaskTimestamps.value.length;
      const first = Math.min(...completedKappaTaskTimestamps.value);
      const last = Math.max(...completedKappaTaskTimestamps.value);
      sampleDays = countDaysInclusive(first, last);
    } else if (
      completedTaskTimestamps.value.length >= MIN_ESTIMATE_SAMPLE &&
      firstProgressTimestamp.value
    ) {
      sampleCount = completedTaskTimestamps.value.length;
      sampleDays = countDaysInclusive(firstProgressTimestamp.value, Date.now());
    }
    if (sampleCount < MIN_ESTIMATE_SAMPLE || sampleDays <= 0) {
      return {
        confidence: null,
        daysRemaining: null,
        detail: t(
          'page.profile.kappa_insufficient_detail',
          'Complete more timestamped tasks to generate an ETA.'
        ),
        etaTimestamp: null,
        headline: t('page.profile.kappa_insufficient', 'Kappa ETA needs more history'),
        state: 'unknown',
      };
    }
    const rawPacePerDay = sampleCount / sampleDays;
    if (!Number.isFinite(rawPacePerDay) || rawPacePerDay <= 0) {
      return {
        confidence: null,
        daysRemaining: null,
        detail: t(
          'page.profile.kappa_pace_unavailable',
          'Not enough pace data to estimate completion.'
        ),
        etaTimestamp: null,
        headline: t('page.profile.kappa_insufficient', 'Kappa ETA needs more history'),
        state: 'unknown',
      };
    }
    const pacePerDay = dampenPace(rawPacePerDay, sampleDays);
    const paceBasedDays = Math.max(1, Math.ceil(remaining / pacePerDay));
    const remainingKappaTasks = countedTasks.value.filter(
      (task) => task.kappaRequired === true && !isTaskSuccessful(task.id)
    );
    const { floor: criticalPathFloor } = computeCriticalPathFloor(
      remainingKappaTasks,
      allTasksById.value,
      completedTaskIdSet.value,
      profileLevel.value
    );
    const floorActive = criticalPathFloor > paceBasedDays;
    const daysRemaining = Math.max(paceBasedDays, criticalPathFloor);
    const etaTimestamp = Date.now() + daysRemaining * DAY_MS;
    const confidence = computeConfidence(sampleCount, sampleDays);
    let detail = t('page.profile.kappa_projected_detail', {
      sample_count: formatNumber(sampleCount),
      sample_days: formatNumber(sampleDays),
    });
    if (floorActive) {
      detail +=
        ' ' +
        t('page.profile.kappa_floor_note', {
          critical_path_floor: formatNumber(criticalPathFloor),
        });
    }
    return {
      confidence,
      daysRemaining,
      detail,
      etaTimestamp,
      headline: t('page.profile.kappa_projected_headline', {
        days_remaining: formatNumber(daysRemaining),
      }),
      state: 'projected',
    };
  });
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
  const storyHeadline = computed(() => {
    if (totalTasks.value <= 0) {
      return t('page.profile.story_no_tasks', 'Waiting for task metadata to build your story.');
    }
    if (completedTasks.value <= 0) {
      return t('page.profile.story_start', { mode: modeLabel.value });
    }
    if (taskCompletionPct.value >= 100) {
      return t('page.profile.story_complete', 'Main task storyline completed.');
    }
    if (taskCompletionPct.value >= 75) {
      return t('page.profile.story_late', 'Entering late-wipe progression arc.');
    }
    if (taskCompletionPct.value >= 50) {
      return t('page.profile.story_mid', 'Mid-wipe momentum is building.');
    }
    return t('page.profile.story_early', 'Early progression with steady momentum.');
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
  const storySubline = computed(() => {
    const overview = `${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)} tasks, ${formatNumber(
      completedObjectives.value
    )}/${formatNumber(totalObjectives.value)} objectives`;
    return hideoutProgressLabel.value
      ? `${overview}, ${hideoutProgressLabel.value} hideout upgrades.`
      : `${overview}.`;
  });
  const storyParagraph = computed(() => {
    if (!firstProgressTimestamp.value) {
      return t('page.profile.story_paragraph_empty', {
        mode: modeLabel.value,
        name: displayName.value,
      });
    }
    return t('page.profile.story_paragraph', {
      active_days: formatNumber(activeDays.value),
      journey_days: formatNumber(journeyDays.value),
      mode: modeLabel.value,
      name: displayName.value,
    });
  });
  const nextMilestoneCopy = computed(() => {
    if (!nextTaskMilestone.value) {
      return t('page.profile.next_milestone_done', 'All task completion milestones reached.');
    }
    const remainingPct = Math.max(0, nextTaskMilestone.value - taskCompletionPct.value);
    return t('page.profile.next_milestone_value', {
      milestone: nextTaskMilestone.value.toFixed(0),
      remaining: remainingPct.toFixed(1),
    });
  });
  const dateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value, {
        dateStyle: 'medium',
      })
  );
  const dateTimeFormatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
  );
  const formatDate = (timestamp: number | null): string => {
    if (!timestamp) {
      return t('page.profile.no_date', 'No data yet');
    }
    return dateFormatter.value.format(timestamp);
  };
  const formatDateTime = (timestamp: number): string => {
    return dateTimeFormatter.value.format(timestamp);
  };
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
  const shareUrl = computed(() => {
    if (import.meta.client && typeof window !== 'undefined') {
      return `${window.location.origin}${sharePath.value}`;
    }
    return sharePath.value;
  });
  const shareIsPrivate = computed(() => {
    if (isViewingSharedProfile.value) {
      return Boolean(sharedProfileData.value) && !sharedProfilePublic.value;
    }
    const modeIsPublic = profileVisibility[selectedMode.value];
    return !modeIsPublic;
  });
  const canShareProfile = computed(() => canRenderProfileContent.value && !shareIsPrivate.value);
  const shareAccessLabel = computed(() => {
    if (isViewingSharedProfile.value) {
      return t('page.profile.shared_mode_notice', 'Viewing shared progression for this mode.');
    }
    if (!shareIsPrivate.value) {
      return t(
        'page.profile.share_public_enabled',
        'This mode is public. Anyone with the link can view it.'
      );
    }
    return t('page.profile.share_private_enabled', 'This mode is private.');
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
      kappaProjection.value.state === 'projected' && kappaProjection.value.daysRemaining
        ? `Kappa ETA: ~${formatNumber(kappaProjection.value.daysRemaining)} days (${formatDate(kappaProjection.value.etaTimestamp)})`
        : kappaProjection.value.state === 'completed'
          ? 'Kappa ETA: Complete'
          : 'Kappa ETA: Insufficient history',
      ...(canShareProfile.value ? [`Profile link: ${shareUrl.value}`] : []),
    ];
    return lines.join('\n');
  });
  const copyProfileSnapshot = async () => {
    await copyToClipboard(shareSnapshot.value);
  };
  const statCards = computed<StatCard[]>(() => [
    {
      id: 'level',
      icon: 'i-mdi-account-star-outline',
      label: t('common.level', 'Level'),
      meta: t('page.profile.level_meta', {
        faction: modeFaction.value,
        mode: modeLabel.value,
      }),
      percentage: Math.min(100, calculatePercentageNum(profileLevel.value, maxPlayerLevel.value)),
      tone: 'primary',
      value: formatNumber(profileLevel.value),
    },
    {
      id: 'tasks',
      icon: 'i-mdi-clipboard-check-outline',
      label: t('common.tasks', 'Tasks'),
      meta: t('page.profile.tasks_meta', {
        failed: formatNumber(failedTasks.value),
        remaining: formatNumber(remainingTasks.value),
      }),
      percentage: taskCompletionPct.value,
      tone: 'success',
      value: `${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)}`,
    },
    {
      id: 'objectives',
      icon: 'i-mdi-target',
      label: t('common.objectives', 'Objectives'),
      meta: t('page.profile.objectives_meta', {
        completion_pct: objectiveCompletionPct.value.toFixed(1),
      }),
      percentage: objectiveCompletionPct.value,
      tone: 'info',
      value: `${formatNumber(completedObjectives.value)}/${formatNumber(totalObjectives.value)}`,
    },
    {
      id: 'hideout',
      icon: 'i-mdi-home-city-outline',
      label: t('common.hideout', 'Hideout'),
      meta: hideoutProgressLabel.value
        ? t('page.profile.hideout_meta', {
            completed_parts: formatNumber(completedHideoutParts.value),
          })
        : hideoutCatalogStatus.value,
      percentage: hideoutCompletionPct.value,
      tone: 'warning',
      value: hideoutProgressLabel.value ?? '—',
    },
  ]);
  const achievementRows = computed<AchievementRow[]>(() => [
    {
      barClass: 'bg-success-500/70',
      completed: completedTasks.value,
      icon: 'i-mdi-flag-checkered',
      iconClass: 'text-success-300',
      id: 'main_tasks',
      percentage: taskCompletionPct.value,
      title: t('page.profile.achievement_mainline', 'Mainline Task Progress'),
      total: totalTasks.value,
    },
    {
      barClass: 'bg-kappa-500/70',
      completed: completedKappaTasks.value,
      icon: 'i-mdi-trophy',
      iconClass: 'text-kappa-300',
      id: 'kappa',
      percentage: calculatePercentageNum(completedKappaTasks.value, totalKappaTasks.value),
      title: t('common.kappa_tasks', 'Kappa Tasks'),
      total: totalKappaTasks.value,
    },
    {
      barClass: 'bg-lightkeeper-500/70',
      completed: completedLightkeeperTasks.value,
      icon: 'i-mdi-lighthouse',
      iconClass: 'text-lightkeeper-300',
      id: 'lightkeeper',
      percentage: calculatePercentageNum(
        completedLightkeeperTasks.value,
        totalLightkeeperTasks.value
      ),
      title: t('common.lightkeeper', 'Lightkeeper'),
      total: totalLightkeeperTasks.value,
    },
    {
      barClass: 'bg-info-500/70',
      completed: completedObjectives.value,
      icon: 'i-mdi-bullseye-arrow',
      iconClass: 'text-info-300',
      id: 'objectives',
      percentage: objectiveCompletionPct.value,
      title: t('page.profile.achievement_objectives', 'Objective Completion'),
      total: totalObjectives.value,
    },
  ]);
  const showMetadataHint = computed(
    () => canRenderProfileContent.value && profileMetadataLoading.value
  );
  const isInactiveOwnMode = computed(
    () => !isViewingSharedProfile.value && !isViewingCurrentMode.value
  );
  const handleAchievementChange = (id: string, complete: boolean) => {
    if (isViewingCurrentMode.value) tarkovStore.setAchievement(id, complete);
  };
  const selectedTabIndex = ref(0);
  const profileTabItems = computed(() => [
    {
      label: t('common.overview', 'Overview'),
      icon: 'i-mdi-view-dashboard-outline',
    },
    {
      label: t('common.tasks', 'Tasks'),
      icon: 'i-mdi-clipboard-check-outline',
      badge: `${formatNumber(completedTasks.value)}/${formatNumber(totalTasks.value)}`,
    },
    {
      label: t('common.hideout', 'Hideout'),
      icon: 'i-mdi-home-city-outline',
      badge: hideoutProgressLabel.value,
    },
    {
      label: t('common.storyline', 'Storyline'),
      icon: 'i-mdi-book-open-variant',
      badge:
        totalStoryMainObjectives.value > 0
          ? `${formatNumber(completedStoryMainObjectives.value)}/${formatNumber(totalStoryMainObjectives.value)}`
          : undefined,
    },
    { label: t('page.profile.achievements'), icon: 'i-mdi-trophy-outline' },
  ]);
  const onTabChange = (val: string | number) => {
    selectedTabIndex.value = Number(val);
  };
</script>
