import { useSupabaseSync, type SupabaseSyncReturn } from '@/composables/supabase/useSupabaseSync';
import { normalizeTaskIdList } from '@/features/maps/utils/mapTaskVisibility';
import {
  buildKeepLocalOutcome,
  buildMissingRowOutcome,
  buildRemoteRowOutcome,
  canUseGuestFallback,
  describeSessionTransition,
  isAccountSwitch,
  isActiveSession,
  isPreferencesLoadError,
  readSnapshotState,
  resolveLocaleOverrideToRestore,
  resolveSnapshotPersistedAt,
  selectOwnerSnapshot,
  shouldKeepLocalState,
  type ActivePreferencesSessionTransition,
  type PreferencesRow,
  type PreferencesSessionTransition,
  type RemotePreferencesOutcome,
} from '@/stores/preferences/syncReconciliation';
import {
  clearPendingResetPreferencesSnapshot,
  getPersistedPreferencesState,
  readPersistedPreferencesSnapshot,
  readPendingResetPreferencesSnapshot,
  resetPreferencesStoreForSessionTransition,
  usePreferencesStore,
  type PersistedPreferencesSnapshot,
  type PersistedPreferencesState,
  type PreferencesState,
  type PreferencesStore,
} from '@/stores/usePreferences';
import { SKILL_SORT_MODES, TRADER_SORT_DIRECTIONS, TRADER_SORT_MODES } from '@/utils/constants';
import { logger } from '@/utils/logger';
import { migrateLegacyMapMarkerColors, normalizeMapMarkerColors } from '@/utils/theme-colors';
import type { Pinia } from 'pinia';
const NEEDED_ITEMS_CARD_STYLES = ['compact', 'expanded'] as const;
const NEEDED_ITEMS_SORT_DIRECTIONS = ['asc', 'desc'] as const;
const NEEDED_ITEMS_SORT_FIELDS = ['priority', 'name', 'category', 'count'] as const;
function normalizeEnum<T>(value: T, allowed: readonly T[]): T | null {
  return value && allowed.includes(value) ? value : null;
}
let stopUserWatch: (() => void) | null = null;
let preferencesSyncController: SupabaseSyncReturn<PreferencesState> | null = null;
/** Incremented on every auth watcher run so a load can tell a newer session change happened. */
let latestPreferencesLoadRun = 0;
type SupabasePreferencesClient = {
  from: (table: string) => {
    select: (query: string) => {
      eq: (
        column: string,
        value: string
      ) => {
        maybeSingle: () => Promise<{ data: unknown; error: { code?: string } | null }>;
      };
    };
  };
};
type SupabasePreferencesApi = {
  client: SupabasePreferencesClient;
  user: {
    loggedIn: boolean;
    id: string | null;
  };
};
const stopPreferencesSync = () => {
  if (!preferencesSyncController) return;
  preferencesSyncController.cleanup();
  preferencesSyncController = null;
};
const startPreferencesSync = (
  preferencesStore: ReturnType<typeof usePreferencesStore>,
  userId: string
) => {
  preferencesSyncController = useSupabaseSync({
    store: preferencesStore,
    table: 'user_preferences',
    debounceMs: 500,
    transform: (state) => buildPreferencesSyncPayload(state, userId),
  });
  return preferencesSyncController;
};
const applyPersistedPreferencesState = (
  preferencesStore: ReturnType<typeof usePreferencesStore>,
  state: PersistedPreferencesState
) => {
  preferencesStore.replacePersistedState(state);
};
/** Columns that describe the row itself rather than a preference. */
const PREFERENCES_ROW_METADATA_COLUMNS = new Set(['user_id', 'created_at', 'updated_at']);
const REQUIRED_KEYS_COLUMN = 'only_tasks_with_required_keys';
/** Legacy name of the required-keys filter, hydrated into the same preference. */
const SUGGESTED_KEYS_COLUMN = 'only_tasks_with_suggested_keys';
/** The legacy column is ignored while the row has a boolean required-keys column. */
const isSupersededSuggestedKeysColumn = (column: string, row: Record<string, unknown>): boolean =>
  column === SUGGESTED_KEYS_COLUMN && typeof row[REQUIRED_KEYS_COLUMN] === 'boolean';
/** A non-boolean required-keys column is ignored while the legacy column is boolean. */
const isSupersededRequiredKeysColumn = (
  column: string,
  value: unknown,
  row: Record<string, unknown>
): boolean =>
  column === REQUIRED_KEYS_COLUMN &&
  typeof value !== 'boolean' &&
  typeof row[SUGGESTED_KEYS_COLUMN] === 'boolean';
const isSkippedPreferencesColumn = (
  column: string,
  value: unknown,
  row: Record<string, unknown>
): boolean =>
  PREFERENCES_ROW_METADATA_COLUMNS.has(column) ||
  isSupersededSuggestedKeysColumn(column, row) ||
  isSupersededRequiredKeysColumn(column, value, row);
const toPreferencesStateKey = (column: string): string =>
  (column === SUGGESTED_KEYS_COLUMN ? REQUIRED_KEYS_COLUMN : column).replace(
    /_([a-z])/g,
    (_, letter: string) => letter.toUpperCase()
  );
const toPreferencesStateValue = (stateKey: string, value: unknown): unknown =>
  stateKey === 'mapMarkerColors'
    ? (migrateLegacyMapMarkerColors(value) ?? normalizeMapMarkerColors(value))
    : value;
/** Writes each row column whose camelCase name is a store key, in row order. */
const applyPreferencesRow = (
  preferencesStore: ReturnType<typeof usePreferencesStore>,
  row: Record<string, unknown>
) => {
  const state = preferencesStore.$state as unknown as Record<string, unknown>;
  for (const [column, value] of Object.entries(row)) {
    if (isSkippedPreferencesColumn(column, value, row)) continue;
    const stateKey = toPreferencesStateKey(column);
    if (stateKey in state) state[stateKey] = toPreferencesStateValue(stateKey, value);
  }
};
const buildPreferencesSyncPayload = (
  preferencesState: PreferencesState,
  userId: string
): Record<string, unknown> => {
  return {
    user_id: userId,
    streamer_mode: preferencesState.streamerMode,
    team_hide: preferencesState.teamHide,
    task_team_hide_all: preferencesState.taskTeamHideAll,
    items_team_hide_all: preferencesState.itemsTeamHideAll,
    items_team_hide_non_fir: preferencesState.itemsTeamHideNonFIR,
    items_team_hide_hideout: preferencesState.itemsTeamHideHideout,
    map_team_hide_all: preferencesState.mapTeamHideAll,
    task_primary_view: preferencesState.taskPrimaryView,
    task_map_view: preferencesState.taskMapView,
    task_trader_view: preferencesState.taskTraderView,
    task_secondary_view: preferencesState.taskSecondaryView,
    task_user_view: preferencesState.taskUserView,
    task_sort_mode: preferencesState.taskSortMode,
    task_sort_direction: preferencesState.taskSortDirection,
    task_shared_by_all_only: preferencesState.taskSharedByAllOnly,
    needed_type_view: preferencesState.neededTypeView,
    needed_items_view_mode: preferencesState.neededItemsViewMode,
    needed_items_fir_filter: preferencesState.neededItemsFirFilter,
    needed_items_group_by_item: preferencesState.neededItemsGroupByItem,
    needed_items_hide_non_fir_special_equipment:
      preferencesState.neededItemsHideNonFirSpecialEquipment,
    needed_items_kappa_only: preferencesState.neededItemsKappaOnly,
    items_hide_non_fir: preferencesState.itemsHideNonFIR,
    hide_global_tasks: preferencesState.hideGlobalTasks,
    hide_non_kappa_tasks: preferencesState.hideNonKappaTasks,
    hide_completed_map_objectives: preferencesState.hideCompletedMapObjectives,
    show_non_special_tasks: preferencesState.showNonSpecialTasks,
    show_lightkeeper_tasks: preferencesState.showLightkeeperTasks,
    only_tasks_with_required_keys: Boolean(preferencesState.onlyTasksWithRequiredKeys),
    respect_task_filters_for_impact: preferencesState.respectTaskFiltersForImpact,
    show_required_labels: preferencesState.showRequiredLabels,
    show_experience_rewards: preferencesState.showExperienceRewards,
    show_next_quests: preferencesState.showNextQuests,
    show_previous_quests: preferencesState.showPreviousQuests,
    task_collapse_default: preferencesState.taskCollapseDefault,
    hide_task_rewards: preferencesState.hideTaskRewards,
    dashboard_notice_dismissed: preferencesState.dashboardNoticeDismissed,
    show_map_extracts: preferencesState.showMapExtracts,
    map_marker_colors: normalizeMapMarkerColors(preferencesState.mapMarkerColors),
    hideout_primary_view: preferencesState.hideoutPrimaryView,
    hideout_require_station_levels: preferencesState.hideoutRequireStationLevels,
    hideout_require_skill_levels: preferencesState.hideoutRequireSkillLevels,
    hideout_require_trader_loyalty: preferencesState.hideoutRequireTraderLoyalty,
    tasks_require_trader_levels: preferencesState.tasksRequireTraderLevels,
    locale_override: preferencesState.localeOverride,
    enable_manual_task_fail: preferencesState.enableManualTaskFail,
    hide_completed_task_objectives: preferencesState.hideCompletedTaskObjectives,
    show_all_filter: preferencesState.showAllFilter,
    show_available_filter: preferencesState.showAvailableFilter,
    show_locked_filter: preferencesState.showLockedFilter,
    show_completed_filter: preferencesState.showCompletedFilter,
    show_failed_filter: preferencesState.showFailedFilter,
    needed_items_sort_by: normalizeEnum(
      preferencesState.neededItemsSortBy,
      NEEDED_ITEMS_SORT_FIELDS
    ),
    needed_items_sort_direction: normalizeEnum(
      preferencesState.neededItemsSortDirection,
      NEEDED_ITEMS_SORT_DIRECTIONS
    ),
    needed_items_hide_owned: preferencesState.neededItemsHideOwned,
    needed_items_card_style: normalizeEnum(
      preferencesState.neededItemsCardStyle,
      NEEDED_ITEMS_CARD_STYLES
    ),
    map_zoom_speed: preferencesState.mapZoomSpeed,
    map_pan_speed: preferencesState.mapPanSpeed,
    map_zone_opacity: preferencesState.mapZoneOpacity,
    map_show_self_objectives: preferencesState.mapShowSelfObjectives,
    map_show_pinned_objectives: preferencesState.mapShowPinnedObjectives,
    map_show_team_objectives: preferencesState.mapShowTeamObjectives,
    pinned_task_ids: Array.isArray(preferencesState.pinnedTaskIds)
      ? preferencesState.pinnedTaskIds.filter(
          (taskId): taskId is string => typeof taskId === 'string' && taskId.length > 0
        )
      : [],
    hidden_task_ids: normalizeTaskIdList(preferencesState.hiddenTaskIds),
    task_filter_presets: Array.isArray(preferencesState.taskFilterPresets)
      ? preferencesState.taskFilterPresets
      : [],
    skill_sort_mode: normalizeEnum(preferencesState.skillSortMode, SKILL_SORT_MODES),
    trader_sort_mode: normalizeEnum(preferencesState.traderSortMode, TRADER_SORT_MODES),
    trader_sort_direction: normalizeEnum(
      preferencesState.traderSortDirection,
      TRADER_SORT_DIRECTIONS
    ),
  };
};
type LocalRestorePlan = {
  /** Snapshot kept by a session-transition reset; cleared once sync starts for its owner. */
  pendingSnapshot: PersistedPreferencesSnapshot | null;
  restoreState: PersistedPreferencesState | null;
  persistedAt: number | null | undefined;
};
const readPendingSnapshot = (userId: string | null): PersistedPreferencesSnapshot | null =>
  userId ? readPendingResetPreferencesSnapshot(userId) : null;
const readGuestSnapshot = (
  allowGuestFallback: boolean,
  ownerSnapshot: PersistedPreferencesSnapshot | null
): PersistedPreferencesSnapshot | null =>
  allowGuestFallback && !ownerSnapshot ? readPersistedPreferencesSnapshot(null) : null;
const resolveRestoreState = (
  allowGuestFallback: boolean,
  ownerSnapshot: PersistedPreferencesSnapshot | null,
  guestSnapshot: PersistedPreferencesSnapshot | null,
  preferencesStore: PreferencesStore
): PersistedPreferencesState | null => {
  const ownerState = readSnapshotState(ownerSnapshot);
  if (ownerState || !allowGuestFallback) return ownerState;
  return readSnapshotState(guestSnapshot) ?? getPersistedPreferencesState(preferencesStore.$state);
};
const resolveLocalRestorePlan = (
  session: PreferencesSessionTransition,
  preferencesStore: PreferencesStore
): LocalRestorePlan => {
  const pendingSnapshot = readPendingSnapshot(session.userId);
  const persistedSnapshot = pendingSnapshot ?? readPersistedPreferencesSnapshot(session.userId);
  const ownerSnapshot = selectOwnerSnapshot(session.activeUserId, persistedSnapshot);
  const allowGuestFallback = canUseGuestFallback(session);
  const guestSnapshot = readGuestSnapshot(allowGuestFallback, ownerSnapshot);
  return {
    pendingSnapshot,
    restoreState: resolveRestoreState(
      allowGuestFallback,
      ownerSnapshot,
      guestSnapshot,
      preferencesStore
    ),
    persistedAt: resolveSnapshotPersistedAt(ownerSnapshot, guestSnapshot),
  };
};
const resetForSignedOutSession = (session: PreferencesSessionTransition): void => {
  // The initial logged-out run keeps guest preferences while auth hydrates.
  if (!session.isInitialRun) {
    resetPreferencesStoreForSessionTransition(session.previousUserId);
  }
};
const resetForSignedInSession = (
  preferencesStore: PreferencesStore,
  session: ActivePreferencesSessionTransition,
  restoreState: PersistedPreferencesState | null
): void => {
  if (isAccountSwitch(session)) {
    resetPreferencesStoreForSessionTransition(session.previousUserId);
    return;
  }
  if (!restoreState) {
    preferencesStore.resetToDefaults();
  }
};
/** Resets and pre-applies local preferences; returns false when no account is signed in. */
const prepareStoreForSessionTransition = (
  preferencesStore: PreferencesStore,
  session: PreferencesSessionTransition,
  restoreState: PersistedPreferencesState | null
): session is ActivePreferencesSessionTransition => {
  if (!isActiveSession(session)) {
    resetForSignedOutSession(session);
    return false;
  }
  resetForSignedInSession(preferencesStore, session, restoreState);
  if (restoreState) {
    applyPersistedPreferencesState(preferencesStore, restoreState);
  }
  return true;
};
type PreferencesRowResponse = { data: unknown; error: { code?: string } | null };
const queryPreferencesRow = (
  client: SupabasePreferencesClient,
  userId: string
): Promise<PreferencesRowResponse> =>
  client.from('user_preferences').select('*').eq('user_id', userId).maybeSingle();
/** Returns null when the remote row could not be loaded and sync must not start. */
const reconcileRemotePreferencesRow = (
  preferencesStore: PreferencesStore,
  { data, error }: PreferencesRowResponse,
  localPlan: LocalRestorePlan
): RemotePreferencesOutcome | null => {
  if (isPreferencesLoadError(error)) {
    logger.error('[PreferencesSyncPlugin] Error loading preferences from Supabase:', error);
    return null;
  }
  if (!data) return buildMissingRowOutcome(localPlan.restoreState);
  logger.debug('[PreferencesSyncPlugin] Loading preferences from Supabase:', data);
  const row = data as PreferencesRow;
  if (shouldKeepLocalState(localPlan.restoreState, localPlan.persistedAt, row)) {
    return buildKeepLocalOutcome();
  }
  applyPreferencesRow(preferencesStore, row);
  return buildRemoteRowOutcome(resolveLocaleOverrideToRestore(row, localPlan.restoreState));
};
const isCurrentSession = (user: SupabasePreferencesApi['user'], userId: string): boolean =>
  user.loggedIn && user.id === userId;
type PreferencesLoadRequest = {
  $supabase: SupabasePreferencesApi;
  preferencesStore: PreferencesStore;
  userId: string;
  localPlan: LocalRestorePlan;
  loadRun: number;
};
/** A load is stale once a later watcher run started or the signed-in account changed. */
const isCurrentPreferencesLoad = ({ $supabase, userId, loadRun }: PreferencesLoadRequest) =>
  loadRun === latestPreferencesLoadRun && isCurrentSession($supabase.user, userId);
/** Returns null when the load failed or finished after the session changed. */
const loadRemotePreferences = async (
  request: PreferencesLoadRequest
): Promise<RemotePreferencesOutcome | null> => {
  const response = await queryPreferencesRow(request.$supabase.client, request.userId);
  if (!isCurrentPreferencesLoad(request)) return null;
  return reconcileRemotePreferencesRow(request.preferencesStore, response, request.localPlan);
};
/** Sync starts only for the latest successful load in the active session. */
const canActivatePreferencesSync = (
  outcome: RemotePreferencesOutcome | null,
  user: SupabasePreferencesApi['user'],
  userId: string,
  loadRun: number
): outcome is RemotePreferencesOutcome =>
  outcome !== null && loadRun === latestPreferencesLoadRun && isCurrentSession(user, userId);
const applyPrivateShareVisibilityDefaults = (preferencesStore: PreferencesStore): void => {
  preferencesStore.setProfileSharePvePublic(false);
  preferencesStore.setProfileSharePvpPublic(false);
};
const restoreLocaleOverride = (
  preferencesStore: PreferencesStore,
  localeOverride: string | null
): void => {
  if (localeOverride && preferencesStore.localeOverride !== localeOverride) {
    preferencesStore.setLocaleOverride(localeOverride);
  }
};
const activatePreferencesSync = (
  preferencesStore: PreferencesStore,
  userId: string,
  localPlan: LocalRestorePlan,
  outcome: RemotePreferencesOutcome
): void => {
  if (outcome.shouldApplyShareVisibilityDefaults) {
    applyPrivateShareVisibilityDefaults(preferencesStore);
  }
  const syncController = startPreferencesSync(preferencesStore, userId);
  if (outcome.shouldSyncLocalStateToRemote) {
    void syncController.syncToSupabase(preferencesStore.$state);
  }
  restoreLocaleOverride(preferencesStore, outcome.localeOverrideToRestore);
  if (localPlan.pendingSnapshot) {
    clearPendingResetPreferencesSnapshot(userId);
  }
};
export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.env.MODE === 'test') return;
  const pinia = nuxtApp.$pinia as Pinia | undefined;
  const $supabase = (nuxtApp as unknown as { $supabase?: SupabasePreferencesApi }).$supabase;
  if (!pinia || !$supabase) {
    logger.warn('[PreferencesSyncPlugin] Missing pinia or supabase context');
    return;
  }
  const preferencesStore = usePreferencesStore(pinia);
  if (stopUserWatch) {
    stopUserWatch();
    stopUserWatch = null;
  }
  stopPreferencesSync();
  stopUserWatch = watch(
    () => [$supabase.user.loggedIn, $supabase.user.id] as const,
    async (current, previous) => {
      const loadRun = ++latestPreferencesLoadRun;
      const session = describeSessionTransition(current, previous);
      // Read local snapshots before any reset below replaces the pending reset snapshot.
      const localPlan = resolveLocalRestorePlan(session, preferencesStore);
      let outcome: RemotePreferencesOutcome | null;
      try {
        stopPreferencesSync();
        if (!prepareStoreForSessionTransition(preferencesStore, session, localPlan.restoreState)) {
          return;
        }
        outcome = await loadRemotePreferences({
          $supabase,
          preferencesStore,
          userId: session.activeUserId,
          localPlan,
          loadRun,
        });
      } catch (error) {
        logger.error('[PreferencesSyncPlugin] Failed to initialize preferences sync:', error);
        return;
      }
      if (!canActivatePreferencesSync(outcome, $supabase.user, session.activeUserId, loadRun))
        return;
      activatePreferencesSync(preferencesStore, session.activeUserId, localPlan, outcome);
    },
    { immediate: true }
  );
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      if (stopUserWatch) {
        stopUserWatch();
        stopUserWatch = null;
      }
      stopPreferencesSync();
    });
  }
});
