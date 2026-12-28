import { hasMaterializedProgress } from '@tarkovtracker/progress-contracts/modeProgress';
import {
  createError,
  defineEventHandler,
  getRequestHeader,
  getRouterParam,
  type H3Event,
  setResponseHeader,
} from 'h3';
import { fetchWithTimeout, isAbortError } from '@/server/utils/fetchWithTimeout';
import { resolveGameModeSeason } from '@/server/utils/gameModeSeason';
import { createLogger } from '@/server/utils/logger';
import { fetchOverlay } from '@/server/utils/overlay';
import { projectStoryChapters } from '@/server/utils/overlayProjectors';
import {
  applyTaskFailureSources,
  buildTaskFailureSourcesMap,
  hasTaskCompletions,
  projectStoryReadModel,
  sanitizeSharedProfileProgress,
  type JsonTaskFailureMetadata,
  type SanitizedProgressData,
  type TaskFailureSourcesMap,
} from '@/server/utils/progressProjection';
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
  loadSharedProfileAppearance,
  projectSharedProfileAppearance,
} from '@/server/utils/sharedProfileAppearance';
import {
  loadOtherPublicProfileModes,
  loadSharedProfileModeVisibility,
  resolveDefaultSharedMode,
  resolveSharedProfileHandle,
} from '@/server/utils/sharedProfileHandle';
import {
  loadSharedProfileSupporterBadge,
  withSharedProfileSupporterBadge,
} from '@/server/utils/sharedProfileSupporterBadge';
import { loadSharedSeasonPicks, projectSharedSeasonPicks } from '@/server/utils/sharedSeasonPicks';
import { logSharedStoreFailure } from '@/server/utils/sharedStoreFailureLogger';
import { lookupSupabaseAuthUser, normalizeAuthSupabaseUrl } from '@/server/utils/supabaseAuthUser';
import { fetchTarkovJsonEndpoint, type JsonTasksPayload } from '@/server/utils/tarkov-json';
import { toPositiveInteger } from '@/server/utils/tarkovAccessConfig';
import { API_GAME_MODES, isGameMode, type GameMode } from '@/utils/constants';
import { isProfileHandle, SHARED_PROFILE_MODES_HEADER } from '@/utils/profileHandle';
import { projectRecordedTaskProgress, readTaskAliasesForMode } from '@/utils/taskIdentityReadModel';
import { isUuid } from '@/utils/uuid';
import type { ApiProtectionConfig } from '@/server/middleware/api-protection';
const logger = createLogger('SharedProfileApi');
const REST_FETCH_TIMEOUT_MS = 8000;
const RATE_LIMIT_WINDOW_MS = 60000;
const DEFAULT_SHARED_PROFILE_RATE_LIMIT_PER_MINUTE = 120;
const DEFAULT_SHARED_PROFILE_CACHE_TTL_MS = 15000;
const SHARED_PROFILE_CACHE_PREFIX = 'shared-profile';
const SHARED_PROFILE_RATE_LIMIT_PREFIX = 'shared-profile-rate';
const TASK_FAILURE_METADATA_CACHE_TTL_MS = 60 * 60 * 1000;
const isTestEnvironment = process.env.NODE_ENV === 'test';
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
type SharedProfilePayload = {
  data: SanitizedProgressData | null;
  gameEdition: number;
  mode: GameMode;
  profilePublic?: boolean;
  userId: string;
  visibility: 'owner' | 'public';
};
type TaskFailureSourcesCacheEntry = {
  expiresAt: number;
  value: TaskFailureSourcesMap;
};
const taskFailureSourcesCache: Partial<Record<GameMode, TaskFailureSourcesCacheEntry>> = {};
const taskFailureSourcesPromises: Partial<Record<GameMode, Promise<TaskFailureSourcesMap | null>>> =
  {};
const normalizeMode = (value: string | undefined): GameMode | null =>
  isGameMode(value) ? value : null;
const projectSharedProfile = async (
  progress: ReturnType<typeof readSharedProgress>,
  mode: GameMode
): Promise<SanitizedProgressData | null> => {
  const { profileData, includeDisplayName } = progress;
  try {
    const { overlay } = await fetchOverlay();
    const aliases = readTaskAliasesForMode(overlay?.taskIdAliases, mode);
    const data = sanitizeSharedProfileProgress(projectRecordedTaskProgress(profileData, aliases), {
      includeDisplayName,
    });
    if (!overlay) return data;
    const chapters = projectStoryChapters(overlay, API_GAME_MODES[mode], 'en');
    return projectStoryReadModel(data, chapters);
  } catch {
    logger.warn('Story baseline metadata unavailable; preserving recorded profile progress');
    return sanitizeSharedProfileProgress(profileData, { includeDisplayName });
  }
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
const enrichProgressTaskFailures = async (
  progressData: SanitizedProgressData | null,
  mode: GameMode
): Promise<SanitizedProgressData | null> => {
  if (!hasTaskCompletions(progressData)) {
    return progressData;
  }
  return applyTaskFailureSources(progressData, await getTaskFailureSources(mode));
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
    logSharedStoreFailure(logger, 'Shared profile rate-limit cache operation failed')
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
    logSharedStoreFailure(logger, 'Shared profile cache operation failed')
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
    logSharedStoreFailure(logger, 'Shared profile cache operation failed')
  );
};
const hasBearerAuth = (authHeader: string | undefined): authHeader is string =>
  authHeader?.startsWith('Bearer ') === true;
const hasSupabaseUrl = (supabaseUrl: string | null | undefined): supabaseUrl is string =>
  typeof supabaseUrl === 'string' && supabaseUrl.trim().length > 0;
const isGatewayTimeoutError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'statusCode' in error &&
  (error as { statusCode?: unknown }).statusCode === 504;
const lookupRequesterUserId = async (
  request: Parameters<typeof lookupSupabaseAuthUser>[0]
): Promise<string | null> => {
  try {
    const lookup = await lookupSupabaseAuthUser(request);
    if (!lookup.ok) {
      logger.warn('Auth validation returned non-OK status', { status: lookup.status });
      return null;
    }
    return lookup.userId;
  } catch (error) {
    if (isGatewayTimeoutError(error)) {
      throw error;
    }
    logger.warn('Failed to resolve requester auth context', error);
    return null;
  }
};
const resolveRequesterUserId = async (
  authHeader: string | undefined,
  supabaseAnonKey: string,
  supabaseUrl: string | null | undefined
): Promise<string | null> => {
  if (!hasBearerAuth(authHeader) || !hasSupabaseUrl(supabaseUrl)) {
    return null;
  }
  return lookupRequesterUserId({
    authHeader,
    supabaseAnonKey,
    supabaseUrl,
    timeoutMessage: 'Timed out while validating shared profile access',
    timeoutMs: REST_FETCH_TIMEOUT_MS,
  });
};
export function createProfileRateGuard(consume: (key: string) => Promise<boolean>) {
  return async (
    client: string,
    target: string,
    handle: boolean,
    resolve: () => Promise<string | null>
  ) => {
    if (!(await consume(`shared-profile:ip:${client}`))) throw profileRateError();
    const requester = handle ? null : await resolve();
    if (requester === null) return null;
    if (!(await consume(`shared-profile:requester:${requester}:${target}`)))
      throw profileRateError();
    return requester;
  };
}
function profileRateError() {
  return createError({ statusCode: 429, statusMessage: 'Too many requests' });
}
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
  if (handle === null ? !isUuid(identifier) : !isProfileHandle(handle)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid profile id' });
  }
  return { identifier, handle, requestedMode };
};
const readProfileRuntime = (event: H3Event) => {
  const typedConfig = useRuntimeConfig(event) as ReturnType<typeof useRuntimeConfig> &
    ApiProtectionConfig;
  const { supabaseAnonKey } = typedConfig;
  const supabaseUrl = normalizeAuthSupabaseUrl(typedConfig.supabaseUrl);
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
    getRateLimiterBinding(event),
    event
  );
  const clientIdentifier = getProxyAwareClientIdentifier(event, trustProxy);
  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    profileChristmasFounderUserId: typedConfig.profileChristmasFounderUserId,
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
) => {
  const needsPreferences = verification.isHandle || cached.visibility === 'public';
  const [profilePublic, preferences] = await Promise.all([
    verification.loadVisibility(),
    needsPreferences
      ? readCachedPreferencesState(verification.loadPreferences, verification.userId)
      : UNLOADED_PREFERENCES,
  ]);
  return {
    payload: resolveVerifiedProfile(cached, profilePublic, preferences, verification.isHandle),
    preferences,
  };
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
export async function loadSharedProfile(event: H3Event, includeNavigation = false) {
  const { identifier, handle, requestedMode } = readProfileTarget(event);
  const {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    sharedCacheHandle,
    clientIdentifier,
    sharedProfileCacheTtlMs,
    sharedProfileRateLimitPerMinute,
    profileChristmasFounderUserId,
  } = readProfileRuntime(event);
  const enforceRateLimit = createProfileRateGuard((key) =>
    isTestEnvironment
      ? Promise.resolve(true)
      : consumeRateLimit(sharedCacheHandle, key, sharedProfileRateLimitPerMinute)
  );
  const authHeader = getRequestHeader(event, 'authorization');
  const requesterUserId = await enforceRateLimit(
    clientIdentifier,
    `${identifier}:${requestedMode ?? 'default'}`,
    Boolean(handle),
    () => resolveRequesterUserId(authHeader, supabaseAnonKey, supabaseUrl)
  );
  const { restFetch, abortResources } = createProfileRestClient({
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceKey,
    authHeader,
    isOwner: requesterUserId === identifier,
  });
  // Handle ownership can change even when the previous owner's profile remains public.
  const userId = handle ? await resolveSharedProfileHandle(restFetch, handle) : identifier;
  const mode = requestedMode ?? (await resolveDefaultSharedMode(restFetch, userId));
  const seasonNumber = await resolveGameModeSeason(mode, { supabaseUrl, supabaseServiceKey });
  const visibility = requesterUserId === userId && !handle ? 'owner' : 'public';
  const requestedModes =
    includeNavigation && getRequestHeader(event, SHARED_PROFILE_MODES_HEADER) === '1';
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
      ? loadSharedProfileSupporterBadge(
          restFetch,
          userId,
          mode,
          seasonNumber,
          userId === profileChristmasFounderUserId
        )
      : null;
  const loadPublicDetails = async ({ available, row }: CachedPreferencesState) => {
    if (visibility !== 'public' || !available || row?.streamer_mode !== false) return {};
    const [appearanceRow, picks] = await Promise.all([
      loadSharedProfileAppearance(restFetch, userId),
      loadSharedSeasonPicks(restFetch, userId, mode),
    ]);
    const appearance = projectSharedProfileAppearance(appearanceRow, mode);
    return { ...appearance, ...projectSharedSeasonPicks(picks, appearance) };
  };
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
      {
        ...toProfileResponse(verified.payload, isHandle),
        ...modeOptions,
        ...(await loadPublicDetails(verified.preferences)),
      },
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
  const [data, badge, modeOptions, publicDetails] = await Promise.all([
    projectSharedProfile(recordedProgress, mode).then((progress) =>
      enrichProgressTaskFailures(progress, mode)
    ),
    loadSupporterBadge(),
    loadPublicModes(),
    loadPublicDetails({ available: preferencesAvailable, row: preferencesRow }),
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
    { ...toProfileResponse(payload, isHandle), ...modeOptions, ...publicDetails },
    badge
  );
}
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
  return loadSharedProfile(event, true);
});
