import { createError, defineEventHandler, setResponseHeader, type H3Event } from 'h3';
import { loadSharedProfile } from '@/server/api/profile/[userId]/[mode].get';
import { createLogger } from '@/server/utils/logger';
import { readKappaCatalog } from '@/server/utils/preparedKappaCatalog';
import { requireStreamerProfileParams } from '@/server/utils/sharedProfileHandle';
import { computeStreamerKappaMetrics } from '@/server/utils/streamerKappa';
import { projectTaskIdentityProgress } from '@/utils/taskIdentityReadModel';
import type { RawTaskCompletion } from '@/utils/taskStatus';
const logger = createLogger('StreamerKappaApi');
type TaskObjectiveProgress = { complete?: boolean; count?: number };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
const displayName = (value: unknown) =>
  typeof value === 'string' && value.trim().length ? value : null;
function normalizeProgress(value: unknown) {
  const data = isRecord(value) ? value : {};
  return {
    displayName: displayName(data.displayName),
    pmcFaction: data.pmcFaction === 'BEAR' ? ('BEAR' as const) : ('USEC' as const),
    taskCompletions: isRecord(data.taskCompletions)
      ? (data.taskCompletions as Record<string, RawTaskCompletion>)
      : {},
    taskObjectives: isRecord(data.taskObjectives)
      ? (data.taskObjectives as Record<string, TaskObjectiveProgress>)
      : {},
  };
}
const resolveStatusCode = (error: unknown): number => {
  const { statusCode, status, response } = Object(error);
  const code = statusCode ?? status ?? response?.status;
  return typeof code === 'number' ? code : 500;
};
const SHARED_PROFILE_FAILURE_MESSAGES: Partial<Record<number, string>> = {
  404: 'Profile not found',
  503: 'Shared profiles unavailable',
};
function profileStatus(error: unknown) {
  const code = resolveStatusCode(error);
  if (code !== 403) return code;
  const { statusMessage, statusText, data } = Object(error);
  const message = statusMessage ?? statusText ?? data?.statusMessage;
  return message === 'Profile is private for this mode' ? 404 : 503;
}
async function readProfile(event: H3Event) {
  try {
    // Preserve the viewer IP, auth and bindings; do not request profile navigation.
    return await loadSharedProfile(event);
  } catch (error) {
    const statusCode = profileStatus(error);
    if (statusCode >= 500) {
      logger.error('Failed to load shared profile', {
        statusCode,
        errorType: error instanceof Error ? error.name : typeof error,
      });
    }
    throw createError({
      cause: error,
      statusCode,
      statusMessage: SHARED_PROFILE_FAILURE_MESSAGES[statusCode] ?? 'Failed to load shared profile',
    });
  }
}
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
  const { userId, mode } = requireStreamerProfileParams(event);
  const profile = await readProfile(event);
  try {
    const { aliases, ...catalog } = await readKappaCatalog(event, mode);
    const progress = projectTaskIdentityProgress(normalizeProgress(profile.data), aliases);
    const metrics = computeStreamerKappaMetrics({
      ...catalog,
      gameEdition: typeof profile.gameEdition === 'number' ? profile.gameEdition : 1,
      pmcFaction: progress.pmcFaction,
      taskCompletions: progress.taskCompletions,
      taskObjectives: progress.taskObjectives,
    });
    return {
      displayName: progress.displayName,
      generatedAt: Date.now(),
      items: metrics.items,
      mode,
      tasks: metrics.tasks,
      userId,
      visibility: profile.visibility,
    };
  } catch (error) {
    if (resolveStatusCode(error) === 503) throw error;
    logger.error('Failed to compute streamer metrics', { error, mode, userId });
    throw createError({ statusCode: 500, statusMessage: 'Failed to compute streamer metrics' });
  }
});
