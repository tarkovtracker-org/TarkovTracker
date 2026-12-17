import {
  createError,
  defineEventHandler,
  getRequestHeader,
  setResponseHeader,
  type H3Event,
} from 'h3';
import { useGraphBuilder } from '@/composables/useGraphBuilder';
import { fetchLocalizedCatalogs } from '@/server/utils/localizedCatalogs';
import { createLogger } from '@/server/utils/logger';
import { requireStreamerProfileParams } from '@/server/utils/sharedProfileHandle';
import { computeStreamerKappaMetrics } from '@/server/utils/streamerKappa';
import { API_GAME_MODES, type GameMode } from '@/utils/constants';
import { isGameEdition } from '@/utils/editionHelpers';
import { projectTaskIdentityProgress, readTaskAliasesForMode } from '@/utils/taskIdentityReadModel';
import type {
  GameEdition,
  TarkovTaskObjectivesQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
} from '@/types/tarkov';
import type { RawTaskCompletion } from '@/utils/taskStatus';
const logger = createLogger('StreamerKappaApi');
function throwMetricsError(error: unknown, mode: string, userId: string): never {
  if (resolveStatusCode(error) === 503) throw error;
  logger.error('Failed to compute streamer metrics', { error, mode, userId });
  throw createError({ statusCode: 500, statusMessage: 'Failed to compute streamer metrics' });
}
function validEditions(data: unknown): boolean {
  const editions = (data as { editions?: unknown } | null)?.editions;
  return Array.isArray(editions) && editions.length > 0 && editions.every(isGameEdition);
}
async function fetchStreamerCatalog(
  path: string,
  gameMode: string,
  headers: Record<string, string> | undefined
) {
  let release: string | null = null;
  const response = await $fetch<{ data: unknown }>(`/api/tarkov/${path}`, {
    headers,
    query: path === 'strings' ? { lang: 'en' } : { gameMode },
    onResponse: ({ response }) => {
      release = response.headers.get('x-catalog-release');
    },
  });
  if (path === 'editions' && !validEditions(response?.data)) {
    throw createError({ statusCode: 503, statusMessage: 'Catalog snapshot unavailable' });
  }
  return { data: response.data, release };
}
type TaskObjectiveProgress = {
  complete?: boolean;
  count?: number;
};
type SharedProfileResponse = {
  data: unknown;
  gameEdition: number | null;
  mode: GameMode;
  userId: string;
  visibility: 'owner' | 'public';
};
type SharedProgressData = {
  displayName: string | null;
  pmcFaction: 'BEAR' | 'USEC';
  taskCompletions: Record<string, RawTaskCompletion>;
  taskObjectives: Record<string, TaskObjectiveProgress>;
};
const isRecord = (value: unknown): value is Record<string, unknown> => {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
};
const normalizeSharedProgressData = (value: unknown): SharedProgressData => {
  if (!isRecord(value)) {
    logger.warn('Shared profile data is not a valid record, returning defaults', {
      valueType: typeof value,
      isNull: value === null,
    });
    return {
      displayName: null,
      pmcFaction: 'USEC',
      taskCompletions: {},
      taskObjectives: {},
    };
  }
  return {
    displayName:
      typeof value.displayName === 'string' && value.displayName.trim().length > 0
        ? value.displayName
        : null,
    pmcFaction: value.pmcFaction === 'BEAR' ? 'BEAR' : 'USEC',
    taskCompletions: isRecord(value.taskCompletions)
      ? (value.taskCompletions as Record<string, RawTaskCompletion>)
      : {},
    taskObjectives: isRecord(value.taskObjectives)
      ? (value.taskObjectives as Record<string, TaskObjectiveProgress>)
      : {},
  };
};
const resolveStatusCode = (error: unknown): number => {
  const statusCode =
    (error as { statusCode?: number }).statusCode ??
    (error as { status?: number }).status ??
    (error as { response?: { status?: number } }).response?.status;
  return typeof statusCode === 'number' ? statusCode : 500;
};
const resolveStatusMessage = (error: unknown): string => {
  const statusMessage =
    (error as { statusMessage?: string }).statusMessage ??
    (error as { statusText?: string }).statusText ??
    (error as { data?: { statusMessage?: string } }).data?.statusMessage ??
    '';
  return typeof statusMessage === 'string' ? statusMessage : '';
};
const buildSharedProfileRequestHeaders = (event: H3Event): Record<string, string> | undefined => {
  const headerNames = [
    'authorization',
    'cf-connecting-ip',
    'host',
    'x-forwarded-for',
    'x-real-ip',
  ] as const;
  const headers: Record<string, string> = {};
  for (const headerName of headerNames) {
    const headerValue = getRequestHeader(event, headerName);
    if (typeof headerValue === 'string' && headerValue.trim().length > 0) {
      headers[headerName] = headerValue;
    }
  }
  return Object.keys(headers).length > 0 ? headers : undefined;
};
type StreamerKappaRequest = {
  forwardedHeaders: Record<string, string> | undefined;
  mode: GameMode;
  userId: string;
};
const SHARED_PROFILE_FAILURE_MESSAGES: Partial<Record<number, string>> = {
  404: 'Profile not found',
  503: 'Shared profiles unavailable',
};
// Legacy private-mode 403s are concealed as not found; any other 403 means sharing is unavailable.
const resolveSharedProfileFailureStatus = (error: unknown): number => {
  const statusCode = resolveStatusCode(error);
  if (statusCode !== 403) {
    return statusCode;
  }
  return resolveStatusMessage(error) === 'Profile is private for this mode' ? 404 : 503;
};
const loadSharedProfile = async ({
  forwardedHeaders,
  mode,
  userId,
}: StreamerKappaRequest): Promise<SharedProfileResponse> => {
  try {
    return await $fetch<SharedProfileResponse>(`/api/profile/${userId}/${mode}`, {
      headers: forwardedHeaders,
    });
  } catch (error) {
    const statusCode = resolveSharedProfileFailureStatus(error);
    throw createError({
      statusCode,
      statusMessage: SHARED_PROFILE_FAILURE_MESSAGES[statusCode] ?? 'Failed to load shared profile',
    });
  }
};
const mergeTaskObjectiveData = (
  coreTasks: Task[] | undefined,
  objectiveTasks: TarkovTaskObjectivesQueryResult['tasks'] | undefined
): Task[] => {
  const objectivesByTaskId = new Map(
    (objectiveTasks ?? []).map((task) => [task.id, task] as const)
  );
  return (coreTasks ?? []).map((task) => {
    const objectiveTask = objectivesByTaskId.get(task.id);
    return {
      ...task,
      failConditions: objectiveTask?.failConditions,
      objectives: objectiveTask?.objectives,
    };
  });
};
const buildStreamerKappaResponse = async (
  sharedProfile: SharedProfileResponse,
  recordedProgress: SharedProgressData,
  { forwardedHeaders, mode, userId }: StreamerKappaRequest
) => {
  const gameMode = API_GAME_MODES[mode];
  const [tasksCore, tasksObjectives, editionCatalog] = await fetchLocalizedCatalogs<
    [TarkovTasksCoreQueryResult, TarkovTaskObjectivesQueryResult, { editions: GameEdition[] }]
  >(['tasks-core', 'tasks-objectives', 'editions'], (path) =>
    fetchStreamerCatalog(path, gameMode, forwardedHeaders)
  );
  const aliases = readTaskAliasesForMode(tasksCore.taskIdAliases, mode);
  const profileData = projectTaskIdentityProgress(recordedProgress, aliases);
  const { processTaskData } = useGraphBuilder();
  const processedTaskData = processTaskData(
    mergeTaskObjectiveData(tasksCore.tasks, tasksObjectives.tasks)
  );
  const metrics = computeStreamerKappaMetrics({
    editions: editionCatalog.editions,
    gameEdition: typeof sharedProfile.gameEdition === 'number' ? sharedProfile.gameEdition : 1,
    neededItemTaskObjectives: processedTaskData.neededItemTaskObjectives,
    pmcFaction: profileData.pmcFaction,
    taskCompletions: profileData.taskCompletions,
    taskObjectives: profileData.taskObjectives,
    tasks: processedTaskData.tasks,
  });
  return {
    displayName: profileData.displayName,
    generatedAt: Date.now(),
    items: metrics.items,
    mode,
    tasks: metrics.tasks,
    userId,
    visibility: sharedProfile.visibility,
  };
};
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
  const forwardedHeaders = buildSharedProfileRequestHeaders(event);
  const { userId, mode } = requireStreamerProfileParams(event);
  const request: StreamerKappaRequest = { forwardedHeaders, mode, userId };
  const sharedProfile = await loadSharedProfile(request);
  const recordedProgress = normalizeSharedProgressData(sharedProfile.data);
  try {
    return await buildStreamerKappaResponse(sharedProfile, recordedProgress, request);
  } catch (error) {
    throwMetricsError(error, mode, userId);
  }
});
