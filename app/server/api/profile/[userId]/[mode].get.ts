import {
  capApiTaskUpdates,
  type ApiTaskUpdateEntry,
} from '@tarkovtracker/progress-contracts/apiTaskUpdates';
import { hasMaterializedProgress } from '@tarkovtracker/progress-contracts/modeProgress';
import {
  createError,
  defineEventHandler,
  getRequestHeader,
  getRouterParam,
  type H3Event,
  setResponseHeader,
} from 'h3';
import { normalizeSupabaseUrl } from '@/server/utils/adminSupabase';
import { fetchWithTimeout, isAbortError } from '@/server/utils/fetchWithTimeout';
import { resolveGameModeSeason } from '@/server/utils/gameModeSeason';
import { createLogger } from '@/server/utils/logger';
import { fetchOverlay } from '@/server/utils/overlay';
import { projectStoryChapters } from '@/server/utils/overlayProjectors';
import { getProxyAwareClientIdentifier } from '@/server/utils/requestIdentity';
import {
  consumeSharedRateLimit,
  createSharedCacheHandle,
  getRateLimiterBinding,
  readSharedCache,
  writeSharedCache,
  type SharedCacheHandle,
} from '@/server/utils/sharedEdgeStore';
import {
  loadOtherPublicProfileModes,
  loadSharedProfileModeVisibility,
  resolveDefaultSharedMode,
  resolveSharedProfileHandle,
} from '@/server/utils/sharedProfileHandle';
import {
  readCachedHandleDefaultMode,
  readCachedHandleUserId,
  writeCachedHandleDefaultMode,
  writeCachedHandleUserId,
  type SharedProfileHandleCacheContext,
} from '@/server/utils/sharedProfileHandleCache';
import {
  loadSharedProfileSupporterBadge,
  withSharedProfileSupporterBadge,
} from '@/server/utils/sharedProfileSupporterBadge';
import { fetchTarkovJsonEndpoint, type JsonTasksPayload } from '@/server/utils/tarkov-json';
import { toPositiveInteger } from '@/server/utils/tarkovAccessConfig';
import { API_GAME_MODES, isGameMode, type GameMode } from '@/utils/constants';
import { isProfileHandle, SHARED_PROFILE_MODES_HEADER } from '@/utils/profileHandle';
import {
  isRecord,
  sanitizeDisplayName,
  sanitizeFaction,
  sanitizeHideoutModuleMap,
  sanitizeNumberMap,
  sanitizeObjectiveProgressMap,
  sanitizeStoryChaptersMap,
  sanitizeTaskCompletionMap,
  sanitizeTraderMap,
  toFiniteNumber,
} from '@/utils/progressSanitizers';
import { effectiveStoryProgress } from '@/utils/storylineCompletion';
import { sanitizeTaskAvailabilityMap } from '@/utils/taskAvailabilityConfirmation';
import { projectRecordedTaskProgress, readTaskAliasesForMode } from '@/utils/taskIdentityReadModel';
import type { ApiProtectionConfig } from '@/server/middleware/api-protection';
import type { StoryChapter } from '@/types/tarkov';
const logger = createLogger('SharedProfileApi');
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REST_FETCH_TIMEOUT_MS = 8000;
const RATE_LIMIT_WINDOW_MS = 60000;
const DEFAULT_SHARED_PROFILE_RATE_LIMIT_PER_MINUTE = 120;
const DEFAULT_SHARED_PROFILE_CACHE_TTL_MS = 15000;
const SHARED_PROFILE_CACHE_PREFIX = 'shared-profile';
const SHARED_PROFILE_RATE_LIMIT_PREFIX = 'shared-profile-rate';
const TASK_FAILURE_METADATA_CACHE_TTL_MS = 60 * 60 * 1000;
const isTestEnvironment = process.env.NODE_ENV === 'test';
type JsonFailCondition = {
  type?: string | null;
  task?: string | null;
  status?: string[] | null;
};
type JsonTaskFailureMetadata = {
  id?: string | null;
  failConditions?: JsonFailCondition[] | null;
};
type PreferencesRow = {
  streamer_mode?: boolean | null;
};
type ProgressRow = {
  game_edition?: number | null;
  user_id: string;
};
type ModeProgressRow = {
  profile_public?: boolean | null;
  progress_data?: unknown | null;
  user_id: string;
};
type SanitizedTaskCompletion = {
  complete?: boolean;
  failed?: boolean;
  manual?: boolean;
  timestamp?: number;
};
type SanitizedObjectiveProgress = {
  complete?: boolean;
  count?: number;
  timestamp?: number;
};
type SanitizedHideoutModule = {
  complete?: boolean;
  timestamp?: number;
};
type SanitizedTrader = {
  level: number;
  reputation: number;
};
type SanitizedApiUpdateMeta = {
  id: string;
  at: number;
  source: 'api';
  tasks?: ApiTaskUpdateEntry[];
  taskCount?: number;
};
type SanitizedProgressData = Partial<{
  displayName: string;
  hideoutModules: Record<string, SanitizedHideoutModule>;
  hideoutParts: Record<string, SanitizedObjectiveProgress>;
  lastApiUpdate: SanitizedApiUpdateMeta;
  level: number;
  pmcFaction: 'BEAR' | 'USEC';
  prestigeLevel: number;
  skillOffsets: Record<string, number>;
  skills: Record<string, number>;
  storyChapters: Record<
    string,
    { complete?: boolean; objectives?: Record<string, { complete?: boolean; timestamp?: number }> }
  >;
  taskCompletions: Record<string, SanitizedTaskCompletion>;
  taskAvailability: Record<string, { requirements: string; timestamp: number }>;
  taskObjectives: Record<string, SanitizedObjectiveProgress>;
  traders: Record<string, SanitizedTrader>;
}>;
type SharedProfilePayload = {
  data: SanitizedProgressData | null;
  gameEdition: number;
  mode: GameMode;
  profilePublic?: boolean;
  userId: string;
  visibility: 'owner' | 'public';
};
type TaskFailureSourcesMap = Record<string, string[]>;
type TaskFailureSourcesCacheEntry = {
  expiresAt: number;
  value: TaskFailureSourcesMap;
};
const taskFailureSourcesCache: Partial<Record<GameMode, TaskFailureSourcesCacheEntry>> = {};
const taskFailureSourcesPromises: Partial<Record<GameMode, Promise<TaskFailureSourcesMap | null>>> =
  {};
const normalizeMode = (value: string | undefined): GameMode | null =>
  isGameMode(value) ? value : null;
const toCleanString = (value: unknown, maxLength = 128): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, maxLength);
};
const cleanApiTaskUpdate = (task: unknown): unknown =>
  isRecord(task) ? { id: toCleanString(task.id, 128), state: task.state } : null;
const sanitizeApiUpdateMeta = (value: unknown): SanitizedApiUpdateMeta | null => {
  if (!isRecord(value)) {
    return null;
  }
  const id = toCleanString(value.id, 64);
  const at = toFiniteNumber(value.at);
  if (!id || at === null || value.source !== 'api') {
    return null;
  }
  const sanitized: SanitizedApiUpdateMeta = {
    id,
    at: Math.max(0, Math.trunc(at)),
    source: 'api',
  };
  const { tasks, taskCount } = capApiTaskUpdates(
    Array.isArray(value.tasks) ? value.tasks.map(cleanApiTaskUpdate) : [],
    value.taskCount
  );
  if (tasks.length > 0) {
    sanitized.tasks = tasks;
  }
  if (taskCount !== undefined) {
    sanitized.taskCount = taskCount;
  }
  return sanitized;
};
const sanitizeProgressPayload = (
  value: unknown,
  options: { includeDisplayName: boolean }
): SanitizedProgressData | null => {
  if (!isRecord(value)) {
    return null;
  }
  const sanitized: SanitizedProgressData = {};
  if (options.includeDisplayName) {
    const displayName = sanitizeDisplayName(value.displayName);
    if (displayName) {
      sanitized.displayName = displayName;
    }
  }
  const level = toFiniteNumber(value.level);
  if (level !== null) {
    sanitized.level = Math.max(1, Math.trunc(level));
  }
  if (value.pmcFaction === 'BEAR' || value.pmcFaction === 'USEC') {
    sanitized.pmcFaction = sanitizeFaction(value.pmcFaction);
  }
  const taskCompletions = sanitizeTaskCompletionMap(value.taskCompletions);
  if (Object.keys(taskCompletions).length > 0) {
    sanitized.taskCompletions = taskCompletions;
  }
  const taskObjectives = sanitizeObjectiveProgressMap(value.taskObjectives);
  if (Object.keys(taskObjectives).length > 0) {
    sanitized.taskObjectives = taskObjectives;
  }
  const hideoutParts = sanitizeObjectiveProgressMap(value.hideoutParts);
  if (Object.keys(hideoutParts).length > 0) {
    sanitized.hideoutParts = hideoutParts;
  }
  const hideoutModules = sanitizeHideoutModuleMap(value.hideoutModules);
  if (Object.keys(hideoutModules).length > 0) {
    sanitized.hideoutModules = hideoutModules;
  }
  const traders = sanitizeTraderMap(value.traders);
  if (Object.keys(traders).length > 0) {
    sanitized.traders = traders;
  }
  const skills = sanitizeNumberMap(value.skills);
  if (Object.keys(skills).length > 0) {
    sanitized.skills = skills;
  }
  const skillOffsets = sanitizeNumberMap(value.skillOffsets);
  if (Object.keys(skillOffsets).length > 0) {
    sanitized.skillOffsets = skillOffsets;
  }
  const prestigeLevel = toFiniteNumber(value.prestigeLevel);
  if (prestigeLevel !== null) {
    sanitized.prestigeLevel = Math.max(0, Math.min(6, Math.trunc(prestigeLevel)));
  }
  const storyChapters = sanitizeStoryChaptersMap(value.storyChapters);
  if (Object.keys(storyChapters).length > 0) {
    sanitized.storyChapters = storyChapters;
  }
  const taskAvailability = sanitizeTaskAvailabilityMap(value.taskAvailability);
  if (Object.keys(taskAvailability).length > 0) {
    sanitized.taskAvailability = taskAvailability;
  }
  const lastApiUpdate = sanitizeApiUpdateMeta(value.lastApiUpdate);
  if (lastApiUpdate) {
    sanitized.lastApiUpdate = lastApiUpdate;
  }
  return sanitized;
};
/** Effective read model; backups continue exporting the unmodified recorded store. */
const projectStoryReadModel = (
  data: SanitizedProgressData | null,
  chapters: StoryChapter[]
): SanitizedProgressData | null => {
  const storyChapters = effectiveStoryProgress(data?.storyChapters, chapters);
  return data || Object.keys(storyChapters).length ? { ...data, storyChapters } : data;
};
const projectSharedProfile = async (
  progress: ReturnType<typeof readSharedProgress>,
  mode: GameMode
): Promise<SanitizedProgressData | null> => {
  const { profileData, includeDisplayName } = progress;
  try {
    const { overlay } = await fetchOverlay();
    const aliases = readTaskAliasesForMode(overlay?.taskIdAliases, mode);
    const data = sanitizeProgressPayload(projectRecordedTaskProgress(profileData, aliases), {
      includeDisplayName,
    });
    if (!overlay) return data;
    const chapters = projectStoryChapters(overlay, API_GAME_MODES[mode], 'en');
    return projectStoryReadModel(data, chapters);
  } catch {
    logger.warn('Story baseline metadata unavailable; preserving recorded profile progress');
    return sanitizeProgressPayload(profileData, { includeDisplayName });
  }
};
const normalizeStatusList = (statuses: unknown): string[] => {
  if (!Array.isArray(statuses)) {
    return [];
  }
  return statuses
    .filter((status): status is string => typeof status === 'string')
    .map((status) => status.toLowerCase());
};
const hasCompleteStatus = (statuses: unknown): boolean => {
  const normalizedStatuses = normalizeStatusList(statuses);
  return normalizedStatuses.includes('complete') || normalizedStatuses.includes('completed');
};
const buildTaskFailureSourcesMap = (tasks: JsonTaskFailureMetadata[]): TaskFailureSourcesMap => {
  const sourcesByTarget: TaskFailureSourcesMap = {};
  for (const task of tasks) {
    const targetTaskId = toCleanString(task?.id, 128);
    if (!targetTaskId) {
      continue;
    }
    const failConditions = Array.isArray(task?.failConditions) ? task.failConditions : [];
    for (const objective of failConditions) {
      if (objective?.type !== 'taskStatus') {
        continue;
      }
      const sourceTaskId = toCleanString(objective.task, 128);
      if (!sourceTaskId || !hasCompleteStatus(objective.status)) {
        continue;
      }
      if (!sourcesByTarget[targetTaskId]) {
        sourcesByTarget[targetTaskId] = [];
      }
      if (!sourcesByTarget[targetTaskId]!.includes(sourceTaskId)) {
        sourcesByTarget[targetTaskId]!.push(sourceTaskId);
      }
    }
  }
  return sourcesByTarget;
};
const getTaskFailureSources = async (mode: GameMode): Promise<TaskFailureSourcesMap | null> => {
  const cached = taskFailureSourcesCache[mode];
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const pending = taskFailureSourcesPromises[mode];
  if (pending) {
    return pending;
  }
  const requestPromise = (async () => {
    try {
      const payload = await fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', {
        gameMode: API_GAME_MODES[mode],
      });
      const tasksMap = payload.tasks;
      if (!tasksMap || typeof tasksMap !== 'object' || Array.isArray(tasksMap)) {
        return null;
      }
      const tasks = Object.values(tasksMap).filter(
        (task): task is JsonTaskFailureMetadata =>
          task !== null && typeof task === 'object' && !Array.isArray(task)
      );
      const sourcesByTarget = buildTaskFailureSourcesMap(tasks);
      taskFailureSourcesCache[mode] = {
        expiresAt: now + TASK_FAILURE_METADATA_CACHE_TTL_MS,
        value: sourcesByTarget,
      };
      return sourcesByTarget;
    } catch (error) {
      logger.warn('Failed to fetch task failure metadata', {
        error: error instanceof Error ? error.message : String(error),
        mode,
      });
      return null;
    } finally {
      taskFailureSourcesPromises[mode] = undefined;
    }
  })();
  taskFailureSourcesPromises[mode] = requestPromise;
  return requestPromise;
};
const getCompletionTimestamp = (
  completion: SanitizedTaskCompletion | undefined
): number | undefined =>
  typeof completion?.timestamp === 'number' ? completion.timestamp : undefined;
const isTaskSuccessfullyCompleted = (completion: SanitizedTaskCompletion | undefined): boolean =>
  completion?.complete === true && completion?.failed !== true;
const applyDerivedTaskFailures = (
  taskCompletions: Record<string, SanitizedTaskCompletion>,
  failureSourcesByTask: TaskFailureSourcesMap
): { changed: boolean; value: Record<string, SanitizedTaskCompletion> } => {
  let changed = false;
  const mergedTaskCompletions: Record<string, SanitizedTaskCompletion> = Object.fromEntries(
    Object.entries(taskCompletions).map(([taskId, completion]) => [taskId, { ...completion }])
  );
  for (const [targetTaskId, sourceTaskIds] of Object.entries(failureSourcesByTask)) {
    const targetCompletion = mergedTaskCompletions[targetTaskId];
    if (
      targetCompletion?.failed === true ||
      !Array.isArray(sourceTaskIds) ||
      sourceTaskIds.length === 0
    ) {
      continue;
    }
    let triggerTimestamp: number | undefined;
    let shouldFailTarget = false;
    for (const sourceTaskId of sourceTaskIds) {
      const sourceCompletion = mergedTaskCompletions[sourceTaskId];
      if (!isTaskSuccessfullyCompleted(sourceCompletion)) {
        continue;
      }
      if (targetCompletion?.complete === true) {
        const targetTimestamp = getCompletionTimestamp(targetCompletion);
        const sourceTimestamp = getCompletionTimestamp(sourceCompletion);
        if (targetTimestamp === undefined || sourceTimestamp === undefined) {
          continue;
        }
        if (targetTimestamp < sourceTimestamp) {
          continue;
        }
      }
      triggerTimestamp = getCompletionTimestamp(sourceCompletion);
      shouldFailTarget = true;
      break;
    }
    if (!shouldFailTarget) {
      continue;
    }
    const nextCompletion: SanitizedTaskCompletion = {
      ...(targetCompletion ?? {}),
      complete: true,
      failed: true,
    };
    if (nextCompletion.timestamp === undefined && triggerTimestamp !== undefined) {
      nextCompletion.timestamp = triggerTimestamp;
    }
    mergedTaskCompletions[targetTaskId] = nextCompletion;
    changed = true;
  }
  return { changed, value: mergedTaskCompletions };
};
const enrichProgressTaskFailures = async (
  progressData: SanitizedProgressData | null,
  mode: GameMode
): Promise<SanitizedProgressData | null> => {
  if (!progressData?.taskCompletions || Object.keys(progressData.taskCompletions).length === 0) {
    return progressData;
  }
  const failureSourcesByTask = await getTaskFailureSources(mode);
  if (!failureSourcesByTask || Object.keys(failureSourcesByTask).length === 0) {
    return progressData;
  }
  const { changed, value } = applyDerivedTaskFailures(
    progressData.taskCompletions,
    failureSourcesByTask
  );
  if (!changed) {
    return progressData;
  }
  return {
    ...progressData,
    taskCompletions: value,
  };
};
const isSharedProfilePayload = (value: unknown): value is SharedProfilePayload => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as SharedProfilePayload;
  return (
    typeof candidate.userId === 'string' &&
    isGameMode(candidate.mode) &&
    (candidate.visibility === 'owner' || candidate.visibility === 'public') &&
    typeof candidate.gameEdition === 'number'
  );
};
const consumeRateLimit = async (
  handle: SharedCacheHandle,
  key: string,
  limit: number
): Promise<boolean> => {
  return consumeSharedRateLimit(
    handle,
    SHARED_PROFILE_RATE_LIMIT_PREFIX,
    key,
    limit,
    RATE_LIMIT_WINDOW_MS,
    ({ action, error, key: failedKey }) => {
      logger.warn('Shared profile rate-limit cache operation failed', {
        action,
        error: error instanceof Error ? error.message : String(error),
        key: failedKey,
      });
    }
  );
};
const getCachedProfile = async (
  handle: SharedCacheHandle,
  key: string
): Promise<SharedProfilePayload | null> => {
  if (isTestEnvironment) return null;
  const payload = await readSharedCache<unknown>(
    handle,
    SHARED_PROFILE_CACHE_PREFIX,
    key,
    ({ action, error, key: failedKey }) => {
      logger.warn('Shared profile cache operation failed', {
        action,
        error: error instanceof Error ? error.message : String(error),
        key: failedKey,
      });
    }
  );
  return isSharedProfilePayload(payload) ? payload : null;
};
const setCachedProfile = async (
  handle: SharedCacheHandle,
  key: string,
  payload: SharedProfilePayload,
  ttlMs: number
): Promise<void> => {
  await writeSharedCache(
    handle,
    SHARED_PROFILE_CACHE_PREFIX,
    key,
    payload,
    ttlMs,
    ({ action, error, key: failedKey }) => {
      logger.warn('Shared profile cache operation failed', {
        action,
        error: error instanceof Error ? error.message : String(error),
        key: failedKey,
      });
    }
  );
};
const resolveRequesterUserId = async (
  authHeader: string | undefined,
  supabaseAnonKey: string,
  supabaseUrl: string | null | undefined
): Promise<string | null> => {
  if (
    !authHeader ||
    !authHeader.startsWith('Bearer ') ||
    typeof supabaseUrl !== 'string' ||
    supabaseUrl.trim().length === 0
  ) {
    return null;
  }
  try {
    const authResponse = await fetchWithTimeout(
      `${supabaseUrl}/auth/v1/user`,
      {
        headers: {
          Authorization: authHeader,
          apikey: supabaseAnonKey,
        },
      },
      REST_FETCH_TIMEOUT_MS,
      'Timed out while validating shared profile access'
    );
    if (!authResponse.ok) {
      logger.warn('Auth validation returned non-OK status', { status: authResponse.status });
      return null;
    }
    const user = (await authResponse.json()) as { id?: string };
    return typeof user.id === 'string' && UUID_REGEX.test(user.id) ? user.id : null;
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      (error as { statusCode?: unknown }).statusCode === 504
    ) {
      throw error;
    }
    logger.warn('Failed to resolve requester auth context', error);
    return null;
  }
};
const createProfileRateGuard = (cache: SharedCacheHandle, limit: number) => async (key: string) => {
  if (isTestEnvironment) return;
  if (!(await consumeRateLimit(cache, key, limit))) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests' });
  }
};
const readProfilePreferences = async (preferencesResponse: Response, userId: string) => {
  let preferencesRow: PreferencesRow | null = null;
  if (preferencesResponse.ok) {
    const preferenceRows = (await preferencesResponse.json()) as PreferencesRow[];
    preferencesRow = preferenceRows[0] ?? null;
  } else {
    logger.warn('Failed to load profile sharing preferences', {
      status: preferencesResponse.status,
      userId,
    });
  }
  return preferencesRow;
};
const profilePreferencesPath = (userId: string) =>
  `user_preferences?select=streamer_mode&user_id=eq.${userId}&limit=1`;
const canIncludePublicDisplayName = (
  preferences: PreferencesRow | null,
  available: boolean
): boolean => available && preferences?.streamer_mode !== true;
const modeProgressPath = (userId: string, mode: GameMode, seasonNumber: number) =>
  `user_game_mode_progress?user_id=eq.${userId}&game_mode=eq.${mode}&season_number=eq.${seasonNumber}&limit=1`;
// These sibling lookups only supply navigation. Keep them off the required-read budget.
const PROFILE_MODE_LOOKUP_TIMEOUT_MS = 600;
const loadPublicProfileModeOptions = async (
  context: {
    userId: string;
    mode: GameMode;
    restFetch: (path: string, timeoutMs?: number) => Promise<Response>;
    visibility: SharedProfilePayload['visibility'];
    requested: boolean;
  },
  resolveSeason: () => Promise<number>
) => {
  if (!context.requested || context.visibility !== 'public') return {};
  const { userId, mode, restFetch } = context;
  try {
    const otherModes = await loadOtherPublicProfileModes(
      (path) => restFetch(path, PROFILE_MODE_LOOKUP_TIMEOUT_MS),
      userId,
      mode,
      () =>
        resolveSeason().catch((error) => {
          logger.warn('Failed to resolve shared profile navigation season', { error, userId });
          return null;
        })
    );
    return { publicModes: [mode, ...otherModes] };
  } catch (error) {
    logger.warn('Failed to load other public profile modes', { error, userId });
    return { publicModes: [mode] };
  }
};
const fetchProfileResources = async ({
  restFetch,
  abortResources,
  userId,
  mode,
  seasonNumber,
}: {
  restFetch: (path: string) => Promise<Response>;
  abortResources: () => void;
  userId: string;
  mode: GameMode;
  seasonNumber: number;
}) => {
  let progressResponse: Response;
  let modeProgressResponse: Response;
  let preferencesResponse: Response;
  const progressSelect = 'user_id,game_edition';
  try {
    [progressResponse, modeProgressResponse, preferencesResponse] = await Promise.all([
      restFetch(`user_progress?select=${progressSelect}&user_id=eq.${userId}&limit=1`),
      restFetch(
        `${modeProgressPath(userId, mode, seasonNumber)}&select=user_id,progress_data,profile_public`
      ),
      restFetch(profilePreferencesPath(userId)),
    ]);
  } catch (error) {
    abortResources();
    if (Object(error).statusCode === 504) throw error;
    if (isAbortError(error)) {
      throw createError({
        statusCode: 504,
        statusMessage: 'Timed out while loading shared profile data',
      });
    }
    logger.error('Failed to load shared profile resources', { error, userId });
    throw createError({
      statusCode: 502,
      statusMessage: 'Failed to load shared profile data',
    });
  }
  if (!progressResponse.ok || !modeProgressResponse.ok) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to load profile data' });
  }
  const progressRows = (await progressResponse.json()) as ProgressRow[];
  const progressRow = progressRows[0];
  if (!progressRow) {
    throw createError({ statusCode: 404, statusMessage: 'Profile not found' });
  }
  const modeProgressRows = (await modeProgressResponse.json()) as ModeProgressRow[];
  const modeProgressRow = modeProgressRows[0] ?? null;
  const preferencesRow = await readProfilePreferences(preferencesResponse, userId);
  return {
    progressRow,
    modeProgressRow,
    preferencesRow,
    preferencesAvailable: preferencesResponse.ok,
  };
};
const readProfileTarget = (event: H3Event) => {
  const identifier = (getRouterParam(event, 'userId') || '').trim();
  const handle = identifier.startsWith('@') ? identifier.slice(1) : null;
  const rawMode = getRouterParam(event, 'mode');
  const requestedMode = normalizeMode(rawMode);
  if (!requestedMode && !(handle && rawMode === 'default')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid profile mode' });
  }
  if (handle === null ? !UUID_REGEX.test(identifier) : !isProfileHandle(handle)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid profile id' });
  }
  return { identifier, handle, requestedMode };
};
const readProfileRuntime = (event: H3Event) => {
  const typedConfig = useRuntimeConfig(event) as ReturnType<typeof useRuntimeConfig> &
    ApiProtectionConfig;
  const { supabaseAnonKey } = typedConfig;
  const supabaseUrl = normalizeSupabaseUrl(typedConfig.supabaseUrl);
  const supabaseServiceKey =
    typeof typedConfig.supabaseServiceKey === 'string' ? typedConfig.supabaseServiceKey : '';
  if (
    typeof supabaseUrl !== 'string' ||
    !supabaseUrl ||
    typeof supabaseAnonKey !== 'string' ||
    !supabaseAnonKey
  ) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Missing Supabase configuration for shared profiles',
    });
  }
  const sharedProfileRateLimitPerMinute = toPositiveInteger(
    typedConfig.sharedProfileRateLimitPerMinute,
    DEFAULT_SHARED_PROFILE_RATE_LIMIT_PER_MINUTE
  );
  const sharedProfileCacheTtlMs = toPositiveInteger(
    typedConfig.sharedProfileCacheTtlMs,
    DEFAULT_SHARED_PROFILE_CACHE_TTL_MS
  );
  const trustProxy = Boolean(typedConfig.apiProtection?.trustProxy);
  const sharedCacheHandle = createSharedCacheHandle(
    typedConfig.public?.appUrl,
    getRateLimiterBinding(event)
  );
  const clientIdentifier = getProxyAwareClientIdentifier(event, trustProxy);
  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    sharedCacheHandle,
    clientIdentifier,
    sharedProfileCacheTtlMs,
    sharedProfileRateLimitPerMinute,
  };
};
const createProfileRestClient = ({
  supabaseUrl,
  supabaseAnonKey,
  supabaseServiceKey,
  authHeader,
  isOwner,
}: {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceKey: string;
  authHeader: string | undefined;
  isOwner: boolean;
}) => {
  const hasServiceKey = supabaseServiceKey.length > 0;
  if (!hasServiceKey && !isOwner) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Shared profiles unavailable on this environment',
    });
  }
  const restApiKey = hasServiceKey ? supabaseServiceKey : supabaseAnonKey;
  const restAuthorization = hasServiceKey ? `Bearer ${supabaseServiceKey}` : authHeader;
  if (!restAuthorization) {
    throw createError({ statusCode: 401, statusMessage: 'Missing auth token' });
  }
  const resourcesController = new AbortController();
  const restFetch = (path: string, timeoutMs = REST_FETCH_TIMEOUT_MS) =>
    fetchWithTimeout(
      `${supabaseUrl}/rest/v1/${path}`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: restAuthorization,
          'Content-Type': 'application/json',
          apikey: restApiKey,
        },
        signal: resourcesController.signal,
      },
      timeoutMs,
      'Timed out while loading shared profile data'
    );
  return { restFetch, abortResources: () => resourcesController.abort() };
};
const canViewSharedProgress = (
  { isOwner, isPublic, isHandle }: { isOwner: boolean; isPublic: boolean; isHandle: boolean },
  nameIsVisible: boolean
) => (isHandle ? isPublic && nameIsVisible : isOwner || isPublic);
const assertProfilePreferencesAvailable = (isHandle: boolean, preferencesAvailable: boolean) => {
  if (isHandle && !preferencesAvailable) {
    throw createError({ statusCode: 503, statusMessage: 'Shared profiles unavailable' });
  }
};
const readSharedProgress = ({
  modeProgressRow,
  preferencesRow,
  preferencesAvailable,
  isOwner,
  isHandle,
}: {
  modeProgressRow: ModeProgressRow | null;
  preferencesRow: PreferencesRow | null;
  preferencesAvailable: boolean;
  isOwner: boolean;
  isHandle: boolean;
}) => {
  const isPublic = modeProgressRow?.profile_public === true;
  const streamerMode = preferencesRow?.streamer_mode === true;
  if (!canViewSharedProgress({ isOwner, isPublic, isHandle }, !streamerMode)) {
    throw createError({ statusCode: 404, statusMessage: 'Profile not found' });
  }
  assertProfilePreferencesAvailable(isHandle, preferencesAvailable);
  const profileData = hasMaterializedProgress(modeProgressRow?.progress_data)
    ? modeProgressRow?.progress_data
    : null;
  const includeDisplayName =
    isOwner || canIncludePublicDisplayName(preferencesRow, preferencesAvailable);
  return { profileData, includeDisplayName };
};
type CachedPreferencesState = {
  available: boolean;
  row: PreferencesRow | null;
};
const UNLOADED_PREFERENCES: CachedPreferencesState = { available: false, row: null };
const readCachedPreferencesState = async (
  loadPreferences: () => Promise<Response>,
  userId: string
): Promise<CachedPreferencesState> => {
  try {
    const response = await loadPreferences();
    return { available: response.ok, row: await readProfilePreferences(response, userId) };
  } catch (error) {
    logger.warn('Failed to load cached profile sharing preferences', { error, userId });
    return { available: false, row: null };
  }
};
const withoutDisplayName = (cached: SharedProfilePayload): SharedProfilePayload => {
  const data = { ...cached.data };
  delete data.displayName;
  return { ...cached, data };
};
const applyCachedDisplayNamePolicy = (
  cached: SharedProfilePayload,
  preferences: CachedPreferencesState
): SharedProfilePayload => {
  if (!cached.data?.displayName) return cached;
  return canIncludePublicDisplayName(preferences.row, preferences.available)
    ? cached
    : withoutDisplayName(cached);
};
const assertCachedHandleAccess = (preferences: CachedPreferencesState): void => {
  assertProfilePreferencesAvailable(true, preferences.available);
  if (preferences.row?.streamer_mode === true) {
    throw createError({ statusCode: 404, statusMessage: 'Profile not found' });
  }
};
const applyCachedPublicPolicy = (
  cached: SharedProfilePayload,
  preferences: CachedPreferencesState,
  isHandle: boolean
): SharedProfilePayload => {
  if (isHandle) assertCachedHandleAccess(preferences);
  return applyCachedDisplayNamePolicy(cached, preferences);
};
const resolveVerifiedProfile = (
  cached: SharedProfilePayload,
  profilePublic: boolean,
  preferences: CachedPreferencesState,
  isHandle: boolean
): SharedProfilePayload => {
  if (cached.visibility === 'owner') return { ...cached, profilePublic };
  if (!profilePublic) throw createError({ statusCode: 404, statusMessage: 'Profile not found' });
  return applyCachedPublicPolicy(cached, preferences, isHandle);
};
type CachedProfileVerification = {
  isHandle: boolean;
  loadPreferences: () => Promise<Response>;
  loadVisibility: () => Promise<boolean>;
  userId: string;
};
// Cached progress is viewer-independent, so privacy is re-checked on every hit in one round trip.
const verifyCachedProfile = async (
  cached: SharedProfilePayload,
  verification: CachedProfileVerification
): Promise<SharedProfilePayload> => {
  const needsPreferences =
    verification.isHandle || (cached.visibility === 'public' && Boolean(cached.data?.displayName));
  const [profilePublic, preferences] = await Promise.all([
    verification.loadVisibility(),
    needsPreferences
      ? readCachedPreferencesState(verification.loadPreferences, verification.userId)
      : UNLOADED_PREFERENCES,
  ]);
  return resolveVerifiedProfile(cached, profilePublic, preferences, verification.isHandle);
};
// Short links must never expose the account id, even when the cached payload carries it.
const toProfileResponse = (payload: SharedProfilePayload, isHandle: boolean) =>
  isHandle
    ? {
        data: payload.data,
        gameEdition: payload.gameEdition,
        mode: payload.mode,
        visibility: payload.visibility,
      }
    : payload;
const resolveHandleUserId = async (
  restFetch: (path: string) => Promise<Response>,
  cache: SharedProfileHandleCacheContext,
  handle: string
): Promise<string> => {
  const cached = await readCachedHandleUserId(cache, handle);
  if (cached) return cached;
  const userId = await resolveSharedProfileHandle(restFetch, handle);
  await writeCachedHandleUserId(cache, handle, userId);
  return userId;
};
const resolveHandleDefaultMode = async (
  restFetch: (path: string) => Promise<Response>,
  cache: SharedProfileHandleCacheContext,
  handle: string,
  userId: string
): Promise<GameMode> => {
  const cached = await readCachedHandleDefaultMode(cache, handle, userId);
  if (cached) return cached;
  const mode = await resolveDefaultSharedMode(restFetch, userId);
  await writeCachedHandleDefaultMode(cache, handle, userId, mode);
  return mode;
};
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
  const { identifier, handle, requestedMode } = readProfileTarget(event);
  const {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    sharedCacheHandle,
    clientIdentifier,
    sharedProfileCacheTtlMs,
    sharedProfileRateLimitPerMinute,
  } = readProfileRuntime(event);
  const enforceRateLimit = createProfileRateGuard(
    sharedCacheHandle,
    sharedProfileRateLimitPerMinute
  );
  await enforceRateLimit(`shared-profile:ip:${clientIdentifier}`);
  const authHeader = getRequestHeader(event, 'authorization');
  // Short links never return owner-only fields, so they skip requester auth resolution.
  const requesterUserId = handle
    ? null
    : await resolveRequesterUserId(authHeader, supabaseAnonKey, supabaseUrl);
  const requesterKey = requesterUserId ?? clientIdentifier;
  await enforceRateLimit(
    `shared-profile:requester:${requesterKey}:${identifier}:${requestedMode ?? 'default'}`
  );
  const { restFetch, abortResources } = createProfileRestClient({
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    authHeader,
    isOwner: requesterUserId === identifier,
  });
  const handleCache: SharedProfileHandleCacheContext = {
    cache: sharedCacheHandle,
    enabled: !isTestEnvironment,
    ttlMs: sharedProfileCacheTtlMs,
  };
  const userId = handle ? await resolveHandleUserId(restFetch, handleCache, handle) : identifier;
  const mode =
    requestedMode ??
    (await (handle
      ? resolveHandleDefaultMode(restFetch, handleCache, handle, userId)
      : resolveDefaultSharedMode(restFetch, userId)));
  const seasonNumber = await resolveGameModeSeason(mode, { supabaseUrl, supabaseServiceKey });
  const visibility = requesterUserId === userId && !handle ? 'owner' : 'public';
  const requestedModes = getRequestHeader(event, SHARED_PROFILE_MODES_HEADER) === '1';
  const loadPublicModes = () =>
    loadPublicProfileModeOptions(
      { userId, mode, restFetch, visibility, requested: requestedModes },
      () =>
        resolveGameModeSeason(
          'seasonal',
          { supabaseUrl, supabaseServiceKey },
          PROFILE_MODE_LOOKUP_TIMEOUT_MS
        )
    );
  const loadSupporterBadge = () =>
    supabaseServiceKey
      ? loadSharedProfileSupporterBadge(restFetch, userId, mode, seasonNumber)
      : null;
  const isHandle = Boolean(handle);
  // Progress is cached per visibility, never per viewer, so shared links fan out to one read.
  const sharedProfileCacheKey = `${userId}:${mode}:${seasonNumber}:${visibility}`;
  const cached = await getCachedProfile(sharedCacheHandle, sharedProfileCacheKey);
  if (cached?.visibility === visibility) {
    const [verified, badge, modeOptions] = await Promise.all([
      verifyCachedProfile(cached, {
        isHandle,
        loadPreferences: () => restFetch(profilePreferencesPath(userId)),
        loadVisibility: () =>
          loadSharedProfileModeVisibility(
            restFetch,
            `${modeProgressPath(userId, mode, seasonNumber)}&select=profile_public`
          ),
        userId,
      }),
      loadSupporterBadge(),
      loadPublicModes(),
    ]);
    return withSharedProfileSupporterBadge(
      { ...toProfileResponse(verified, isHandle), ...modeOptions },
      badge
    );
  }
  const { progressRow, modeProgressRow, preferencesRow, preferencesAvailable } =
    await fetchProfileResources({
      restFetch,
      abortResources,
      userId,
      mode,
      seasonNumber,
    });
  const isOwner = visibility === 'owner';
  const recordedProgress = readSharedProgress({
    modeProgressRow,
    preferencesRow,
    preferencesAvailable,
    isOwner,
    isHandle,
  });
  const [data, badge, modeOptions] = await Promise.all([
    projectSharedProfile(recordedProgress, mode).then((progress) =>
      enrichProgressTaskFailures(progress, mode)
    ),
    loadSupporterBadge(),
    loadPublicModes(),
  ]);
  const payload: SharedProfilePayload = {
    data,
    gameEdition: typeof progressRow.game_edition === 'number' ? progressRow.game_edition : 1,
    mode,
    ...(isOwner ? { profilePublic: modeProgressRow?.profile_public === true } : {}),
    userId,
    visibility,
  };
  if (!isTestEnvironment && preferencesAvailable) {
    await setCachedProfile(
      sharedCacheHandle,
      sharedProfileCacheKey,
      payload,
      sharedProfileCacheTtlMs
    );
  }
  return withSharedProfileSupporterBadge(
    { ...toProfileResponse(payload, isHandle), ...modeOptions },
    badge
  );
});
