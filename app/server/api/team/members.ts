import {
  createError,
  defineEventHandler,
  getQuery,
  getRequestHeader,
  setResponseHeader,
  type H3Event,
} from 'h3';
import { fetchWithTimeout } from '@/server/utils/fetchWithTimeout';
import { resolveGameModeSeason } from '@/server/utils/gameModeSeason';
import { createLogger } from '@/server/utils/logger';
import {
  projectTeamMemberProfiles,
  type TeamMemberProfile,
  type TeamMemberSummaryRow,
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
import { logSharedStoreFailure } from '@/server/utils/sharedStoreFailureLogger';
import { lookupSupabaseAuthUser, normalizeAuthSupabaseUrl } from '@/server/utils/supabaseAuthUser';
import { toPositiveInteger } from '@/server/utils/tarkovAccessConfig';
import { isGameMode, type GameMode } from '@/utils/constants';
import { isUuid } from '@/utils/uuid';
import type { ApiProtectionConfig } from '@/server/middleware/api-protection';
const logger = createLogger('TeamMembers');
const REST_FETCH_TIMEOUT_MS = 8000;
const RATE_LIMIT_WINDOW_MS = 60000;
const DEFAULT_TEAM_MEMBERS_RATE_LIMIT_PER_MINUTE = 120;
const DEFAULT_TEAM_MEMBERS_CACHE_TTL_MS = 5000;
const TEAM_MEMBERS_CACHE_PREFIX = 'team-members';
const TEAM_MEMBERS_RATE_LIMIT_PREFIX = 'team-members-rate';
const isTestEnvironment = process.env.NODE_ENV === 'test';
const buildRestPath = (resource: string, params: Record<string, string | number>): string => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    searchParams.set(key, String(value));
  }
  return `${resource}?${searchParams.toString()}`;
};
type EditionRow = {
  game_edition?: unknown;
  user_id: string;
};
type MembershipRow = {
  game_mode: string;
  user_id: string;
};
type TeamMembersPayload = {
  members: string[];
  profiles: Record<string, TeamMemberProfile>;
};
type TeamMembersStore = {
  cacheTtlMs: number;
  forceRefresh: boolean;
  rateLimitPerMinute: number;
  sharedCacheHandle: SharedCacheHandle;
  trustProxy: boolean;
};
type TeamRestClient = {
  restFetch: (path: string) => Promise<Response>;
  serviceFetch: (path: string) => Promise<Response | null>;
};
type TeamSummaryScope = {
  gameMode: GameMode;
  seasonNumber: number;
  teamId: string;
};
type MemberSummaryQuery = TeamSummaryScope & {
  editionsByUserId: ReadonlyMap<string, unknown>;
};
const toErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const restResource = (path: string): string => path.split('?')[0] || 'unknown';
const isTeamMembersPayload = (value: unknown): value is TeamMembersPayload => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as TeamMembersPayload;
  return (
    Array.isArray(candidate.members) &&
    candidate.profiles !== null &&
    typeof candidate.profiles === 'object'
  );
};
const consumeRateLimit = async (
  handle: SharedCacheHandle,
  key: string,
  limit: number
): Promise<boolean> => {
  return consumeSharedRateLimit(
    handle,
    TEAM_MEMBERS_RATE_LIMIT_PREFIX,
    key,
    limit,
    RATE_LIMIT_WINDOW_MS,
    logSharedStoreFailure(logger, 'Team members rate-limit cache operation failed')
  );
};
const getCachedTeamMembers = async (
  store: TeamMembersStore,
  key: string
): Promise<TeamMembersPayload | null> => {
  if (isTestEnvironment || store.forceRefresh) {
    return null;
  }
  const payload = await readSharedCache<unknown>(
    store.sharedCacheHandle,
    TEAM_MEMBERS_CACHE_PREFIX,
    key,
    logSharedStoreFailure(logger, 'Team members cache operation failed')
  );
  return isTeamMembersPayload(payload) ? payload : null;
};
const setCachedTeamMembers = async (
  store: TeamMembersStore,
  key: string,
  payload: TeamMembersPayload
): Promise<void> => {
  if (isTestEnvironment) {
    return;
  }
  await writeSharedCache(
    store.sharedCacheHandle,
    TEAM_MEMBERS_CACHE_PREFIX,
    key,
    payload,
    store.cacheTtlMs,
    logSharedStoreFailure(logger, 'Team members cache operation failed')
  );
};
const readTeamMembersRuntime = (event: H3Event) => {
  const config = useRuntimeConfig(event);
  const supabaseUrl = normalizeAuthSupabaseUrl(config.supabaseUrl);
  const { supabaseAnonKey, supabaseServiceKey } = config;
  if (!supabaseUrl || typeof supabaseAnonKey !== 'string' || !supabaseAnonKey) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Service configuration error',
    });
  }
  return { config, supabaseAnonKey, supabaseServiceKey, supabaseUrl };
};
type TeamMembersRuntime = ReturnType<typeof readTeamMembersRuntime>;
const readTeamId = (event: H3Event): string => {
  const teamId = (getQuery(event).teamId as string | undefined)?.trim();
  if (!teamId) {
    throw createError({ statusCode: 400, statusMessage: 'teamId is required' });
  }
  if (!isUuid(teamId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid teamId' });
  }
  return teamId;
};
const readTeamMembersStore = (
  event: H3Event,
  config: TeamMembersRuntime['config']
): TeamMembersStore => {
  const typedConfig = config as ApiProtectionConfig;
  return {
    rateLimitPerMinute: toPositiveInteger(
      config.teamMembersRateLimitPerMinute,
      DEFAULT_TEAM_MEMBERS_RATE_LIMIT_PER_MINUTE
    ),
    cacheTtlMs: toPositiveInteger(config.teamMembersCacheTtlMs, DEFAULT_TEAM_MEMBERS_CACHE_TTL_MS),
    forceRefresh: getQuery(event).refresh === '1',
    trustProxy: Boolean(typedConfig.apiProtection?.trustProxy),
    sharedCacheHandle: createSharedCacheHandle(
      typedConfig.public?.appUrl,
      getRateLimiterBinding(event),
      event
    ),
  };
};
const enforceRateLimit = async (store: TeamMembersStore, key: string): Promise<void> => {
  if (isTestEnvironment) {
    return;
  }
  if (!(await consumeRateLimit(store.sharedCacheHandle, key, store.rateLimitPerMinute))) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests' });
  }
};
const readContextUserId = (event: H3Event): string | null =>
  (event.context as { auth?: { user?: { id?: string } } }).auth?.user?.id || null;
const lookupBearerUserId = async (
  authHeader: string | undefined,
  runtime: TeamMembersRuntime
): Promise<string | null> => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, statusMessage: 'Missing auth token' });
  }
  const lookup = await lookupSupabaseAuthUser({
    authHeader,
    supabaseAnonKey: runtime.supabaseAnonKey,
    supabaseUrl: runtime.supabaseUrl,
    timeoutMessage: 'Timed out while validating auth token',
    timeoutMs: REST_FETCH_TIMEOUT_MS,
  });
  return lookup.userId;
};
// A user set by the api-protection middleware wins; the bearer token is checked only without one.
const resolveRequesterUserId = async (
  event: H3Event,
  authHeader: string | undefined,
  runtime: TeamMembersRuntime
): Promise<string> => {
  const userId = readContextUserId(event) || (await lookupBearerUserId(authHeader, runtime));
  if (!isUuid(userId)) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid token' });
  }
  return userId;
};
const resolveRestAuthorization = (
  authHeader: string | undefined,
  supabaseServiceKey: string
): string => {
  const restAuthorization =
    authHeader || (supabaseServiceKey ? `Bearer ${supabaseServiceKey}` : '');
  if (!restAuthorization) {
    throw createError({ statusCode: 401, statusMessage: 'Missing auth token' });
  }
  return restAuthorization;
};
const createTeamRestClient = (
  runtime: TeamMembersRuntime,
  authHeader: string | undefined
): TeamRestClient => {
  const { supabaseServiceKey, supabaseUrl } = runtime;
  const restApiKey = supabaseServiceKey || runtime.supabaseAnonKey;
  const restAuthorization = resolveRestAuthorization(authHeader, supabaseServiceKey);
  const restFetch = async (path: string) =>
    fetchWithTimeout(
      `${supabaseUrl}/rest/v1/${path}`,
      {
        headers: {
          apikey: restApiKey,
          Authorization: restAuthorization,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      },
      REST_FETCH_TIMEOUT_MS,
      `Timed out while loading team members data (${restResource(path)})`
    );
  const serviceFetch = async (path: string): Promise<Response | null> => {
    if (!supabaseServiceKey) return null;
    return fetchWithTimeout(
      `${supabaseUrl}/rest/v1/${path}`,
      {
        headers: {
          apikey: supabaseServiceKey,
          Authorization: `Bearer ${supabaseServiceKey}`,
          Accept: 'application/json',
        },
      },
      REST_FETCH_TIMEOUT_MS,
      `Timed out while loading team metadata (${restResource(path)})`
    );
  };
  return { restFetch, serviceFetch };
};
const readMembershipRows = async (response: Response): Promise<MembershipRow[]> => {
  if (!response.ok) {
    throw createError({ statusCode: 500, statusMessage: 'Failed membership check' });
  }
  const rows = (await response.json()) as MembershipRow[];
  if (!rows?.length) {
    throw createError({ statusCode: 403, statusMessage: 'Not a team member' });
  }
  return rows;
};
const loadTeamGameMode = async (
  restFetch: TeamRestClient['restFetch'],
  teamId: string,
  userId: string
): Promise<GameMode> => {
  const rows = await readMembershipRows(
    await restFetch(
      buildRestPath('team_memberships', {
        limit: 1,
        select: 'user_id,game_mode',
        team_id: `eq.${teamId}`,
        user_id: `eq.${userId}`,
      })
    )
  );
  const gameMode = rows[0]?.game_mode;
  if (!isGameMode(gameMode)) {
    throw createError({ statusCode: 500, statusMessage: 'Team has an invalid game mode' });
  }
  return gameMode;
};
const loadTeamMemberIds = async (
  restFetch: TeamRestClient['restFetch'],
  teamId: string
): Promise<string[]> => {
  const response = await restFetch(
    buildRestPath('team_memberships', {
      select: 'user_id',
      team_id: `eq.${teamId}`,
    })
  );
  if (!response.ok) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to load members' });
  }
  const rows = (await response.json()) as Array<{ user_id: string }>;
  return Array.from(new Set(rows.map((m) => m.user_id).filter(isUuid)));
};
const memberSummaryPath = (scope: TeamSummaryScope, userFilter: string): string =>
  buildRestPath('team_member_mode_summary', {
    game_mode: `eq.${scope.gameMode}`,
    season_number: `eq.${scope.seasonNumber}`,
    select: 'user_id,display_name,level,tasks_completed',
    user_id: userFilter,
  });
const readEditionRows = async (
  response: Response | null,
  teamId: string
): Promise<EditionRow[]> => {
  if (response?.ok) {
    return (await response.json()) as EditionRow[];
  }
  logger.warn('Team edition metadata fetch failed', { status: response?.status, teamId });
  return [];
};
// Editions are optional metadata; any failure keeps the summaries with the default edition.
const loadEditionsByUserId = async (
  serviceFetch: TeamRestClient['serviceFetch'],
  idsParam: string,
  teamId: string
): Promise<Map<string, unknown>> => {
  let editions: EditionRow[] = [];
  try {
    editions = await readEditionRows(
      await serviceFetch(
        buildRestPath('user_progress', {
          select: 'user_id,game_edition',
          user_id: idsParam,
        })
      ),
      teamId
    );
  } catch (error) {
    logger.warn('Team edition metadata fetch failed', {
      error: toErrorMessage(error),
      teamId,
    });
  }
  return new Map(editions.map((row) => [row.user_id, row.game_edition]));
};
const loadMemberProfilesIndividually = async (
  restFetch: TeamRestClient['restFetch'],
  query: MemberSummaryQuery,
  memberIds: string[]
): Promise<Record<string, TeamMemberProfile>> => {
  const profiles: Record<string, TeamMemberProfile> = {};
  for (const id of memberIds) {
    const response = await restFetch(memberSummaryPath(query, `eq.${id}`));
    if (response.ok) {
      const rows = (await response.json()) as TeamMemberSummaryRow[];
      Object.assign(
        profiles,
        projectTeamMemberProfiles(rows, query.gameMode, query.editionsByUserId)
      );
    }
  }
  return profiles;
};
const loadMemberProfiles = async (
  rest: TeamRestClient,
  scope: TeamSummaryScope,
  memberIds: string[]
): Promise<Record<string, TeamMemberProfile>> => {
  const idsParam = `in.(${memberIds.map((id) => `"${id}"`).join(',')})`;
  const profilesResp = await rest.restFetch(memberSummaryPath(scope, idsParam));
  const query: MemberSummaryQuery = {
    ...scope,
    editionsByUserId: await loadEditionsByUserId(rest.serviceFetch, idsParam, scope.teamId),
  };
  if (profilesResp.ok) {
    const rows = (await profilesResp.json()) as TeamMemberSummaryRow[];
    return projectTeamMemberProfiles(rows, query.gameMode, query.editionsByUserId);
  }
  const errorText = await profilesResp.text();
  logger.error(`Profiles fetch error (${profilesResp.status}):`, errorText);
  return loadMemberProfilesIndividually(rest.restFetch, query, memberIds);
};
const loadTeamMembersPayload = async (
  rest: TeamRestClient,
  scope: TeamSummaryScope
): Promise<TeamMembersPayload> => {
  const members = await loadTeamMemberIds(rest.restFetch, scope.teamId);
  const profiles = members.length > 0 ? await loadMemberProfiles(rest, scope, members) : {};
  return { members, profiles };
};
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
  setResponseHeader(event, 'Vary', 'Authorization');
  const runtime = readTeamMembersRuntime(event);
  const teamId = readTeamId(event);
  const store = readTeamMembersStore(event, runtime.config);
  await enforceRateLimit(
    store,
    `team-members:ip:${getProxyAwareClientIdentifier(event, store.trustProxy)}`
  );
  const authHeader = getRequestHeader(event, 'authorization');
  const userId = await resolveRequesterUserId(event, authHeader, runtime);
  await enforceRateLimit(store, `team-members:user:${teamId}:${userId}`);
  // Membership is checked before the cache, so a removed member never reads cached profiles.
  const rest = createTeamRestClient(runtime, authHeader);
  const gameMode = await loadTeamGameMode(rest.restFetch, teamId, userId);
  const seasonNumber = await resolveGameModeSeason(gameMode, {
    supabaseUrl: runtime.supabaseUrl,
    supabaseServiceKey: runtime.supabaseServiceKey,
  });
  const cacheKey = `${teamId}:${userId}:${seasonNumber}`;
  const cached = await getCachedTeamMembers(store, cacheKey);
  if (cached) {
    return cached;
  }
  const payload = await loadTeamMembersPayload(rest, { gameMode, seasonNumber, teamId });
  await setCachedTeamMembers(store, cacheKey, payload);
  return payload;
});
