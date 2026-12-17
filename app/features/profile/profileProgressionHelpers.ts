import { capApiTaskUpdates } from '@tarkovtracker/progress-contracts/apiTaskUpdates';
import { computeConfidence, dampenPace } from '@/features/profile/kappaProjectionHelpers';
import { sanitizeAchievements } from '@/utils/achievementProgress';
import { isGameMode, type GameMode } from '@/utils/constants';
import { sanitizeTaskAvailabilityMap } from '@/utils/taskAvailabilityConfirmation';
import { isUuid } from '@/utils/uuid';
import type { KappaProjection } from '@/features/profile/profileTypes';
import type { ApiUpdateMeta, UserProgressData } from '@/stores/progressState';
export const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_ESTIMATE_SAMPLE = 3;
/**
 * vue-i18n `t` as the profile builders call it, with a default message or named values; injected
 * so the builders stay pure.
 */
export type ProfileTranslate = ((key: string, defaultMessage: string) => string) &
  ((key: string, named: Record<string, string>) => string);
interface ProfileCopy {
  t: ProfileTranslate;
  formatNumber: (value: number) => string;
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object');
export const normalizeMode = (value: unknown): GameMode | null => {
  if (Array.isArray(value)) {
    return normalizeMode(value[0]);
  }
  return isGameMode(value) ? value : null;
};
export const normalizeUserId = (value: unknown): string | null => {
  if (Array.isArray(value)) {
    return normalizeUserId(value[0]);
  }
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!isUuid(trimmed)) {
    return null;
  }
  return trimmed;
};
export const normalizeTimestamp = (value: number | undefined): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  if (value < 1_000_000_000_000) {
    return Math.round(value * 1000);
  }
  return Math.round(value);
};
export const countDaysInclusive = (start: number, end: number): number => {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 1;
  }
  return Math.max(1, Math.ceil((end - start) / DAY_MS));
};
const normalizeApiUpdateMeta = (value: unknown): ApiUpdateMeta | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  if (typeof value.id !== 'string' || typeof value.at !== 'number' || !Number.isFinite(value.at)) {
    return undefined;
  }
  if (value.source !== 'api') {
    return undefined;
  }
  const { tasks, taskCount } = capApiTaskUpdates(value.tasks, value.taskCount);
  return {
    at: value.at,
    id: value.id,
    source: 'api',
    tasks: Array.isArray(value.tasks) ? tasks : undefined,
    ...(taskCount !== undefined ? { taskCount } : {}),
  };
};
export const normalizeSharedProgressData = (
  value: unknown,
  defaultProgressData: UserProgressData
): UserProgressData => {
  if (!isRecord(value)) {
    return structuredClone(defaultProgressData);
  }
  const level =
    typeof value.level === 'number' && Number.isFinite(value.level)
      ? Math.max(1, Math.round(value.level))
      : 1;
  const pmcFaction = value.pmcFaction === 'BEAR' ? 'BEAR' : 'USEC';
  const traders = isRecord(value.traders)
    ? (value.traders as UserProgressData['traders'])
    : defaultProgressData.traders;
  const skills = isRecord(value.skills)
    ? (value.skills as UserProgressData['skills'])
    : defaultProgressData.skills;
  const taskObjectives = isRecord(value.taskObjectives)
    ? (value.taskObjectives as UserProgressData['taskObjectives'])
    : defaultProgressData.taskObjectives;
  const taskCompletions = isRecord(value.taskCompletions)
    ? (value.taskCompletions as UserProgressData['taskCompletions'])
    : defaultProgressData.taskCompletions;
  const hideoutParts = isRecord(value.hideoutParts)
    ? (value.hideoutParts as UserProgressData['hideoutParts'])
    : defaultProgressData.hideoutParts;
  const hideoutModules = isRecord(value.hideoutModules)
    ? (value.hideoutModules as UserProgressData['hideoutModules'])
    : defaultProgressData.hideoutModules;
  const skillOffsets = isRecord(value.skillOffsets)
    ? (value.skillOffsets as UserProgressData['skillOffsets'])
    : defaultProgressData.skillOffsets;
  const storyChapters = isRecord(value.storyChapters)
    ? (value.storyChapters as UserProgressData['storyChapters'])
    : defaultProgressData.storyChapters;
  return {
    displayName:
      typeof value.displayName === 'string' && value.displayName.trim().length > 0
        ? value.displayName
        : null,
    hideoutModules,
    hideoutParts,
    lastApiUpdate: normalizeApiUpdateMeta(value.lastApiUpdate),
    level,
    pmcFaction,
    prestigeLevel:
      typeof value.prestigeLevel === 'number' && Number.isFinite(value.prestigeLevel)
        ? Math.max(0, Math.round(value.prestigeLevel))
        : 0,
    skillOffsets,
    skills,
    achievements: sanitizeAchievements(value.achievements),
    storyChapters,
    taskCompletions,
    taskAvailability: sanitizeTaskAvailabilityMap(value.taskAvailability),
    taskObjectives,
    traders,
  };
};
/** HTTP status of a failed shared-profile `$fetch`, wherever ofetch or the server put it. */
export const sharedProfileStatusCode = (error: unknown): number | undefined =>
  (error as { statusCode?: number }).statusCode ??
  (error as { status?: number }).status ??
  (error as { response?: { status?: number } }).response?.status;
/** Kappa progress of one profile; timestamps are in milliseconds. */
interface KappaProgress {
  total: number;
  completed: number;
  completedKappaTimestamps: readonly number[];
  /** Timestamps of every completed task: the pace sample when few Kappa tasks have one. */
  completedTaskTimestamps: readonly number[];
  firstProgressTimestamp: number | null;
  /** Fewest days the remaining Kappa chain needs; walked only for a projected ETA. */
  criticalPathFloor: () => number;
}
interface KappaPaceSample {
  count: number;
  days: number;
}
interface KappaEstimate extends KappaPaceSample {
  paceBasedDays: number;
  criticalPathFloor: number;
}
const spanDays = (timestamps: readonly number[]): number =>
  countDaysInclusive(Math.min(...timestamps), Math.max(...timestamps));
const unknownKappaProjection = (detail: string, headline: string): KappaProjection => ({
  confidence: null,
  daysRemaining: null,
  detail,
  etaTimestamp: null,
  headline,
  state: 'unknown',
});
const completedKappaDetail = (
  progress: KappaProgress,
  copy: ProfileCopy
): Pick<KappaProjection, 'detail' | 'etaTimestamp'> => {
  const timestamps = progress.completedKappaTimestamps;
  if (timestamps.length < 2) {
    return {
      detail: copy.t(
        'page.profile.kappa_done_detail_simple',
        'All Kappa tasks are complete in this profile.'
      ),
      etaTimestamp: null,
    };
  }
  return {
    detail: copy.t('page.profile.kappa_done_detail', {
      days: copy.formatNumber(spanDays(timestamps)),
      total: copy.formatNumber(progress.total),
    }),
    etaTimestamp: Math.max(...timestamps),
  };
};
const completedKappaProjection = (progress: KappaProgress, copy: ProfileCopy): KappaProjection => ({
  confidence: 'high',
  daysRemaining: 0,
  ...completedKappaDetail(progress, copy),
  headline: copy.t('page.profile.kappa_done', 'Kappa complete in this mode'),
  state: 'completed',
});
/** Kappa completions set the pace once there are enough, else every completion since the start. */
const kappaPaceSample = (progress: KappaProgress): KappaPaceSample => {
  const kappaTimestamps = progress.completedKappaTimestamps;
  if (kappaTimestamps.length >= MIN_ESTIMATE_SAMPLE) {
    return { count: kappaTimestamps.length, days: spanDays(kappaTimestamps) };
  }
  const firstProgress = progress.firstProgressTimestamp;
  if (progress.completedTaskTimestamps.length >= MIN_ESTIMATE_SAMPLE && firstProgress) {
    return {
      count: progress.completedTaskTimestamps.length,
      days: countDaysInclusive(firstProgress, Date.now()),
    };
  }
  return { count: 0, days: 0 };
};
const projectedKappaDetail = (estimate: KappaEstimate, copy: ProfileCopy): string => {
  const detail = copy.t('page.profile.kappa_projected_detail', {
    sample_count: copy.formatNumber(estimate.count),
    sample_days: copy.formatNumber(estimate.days),
  });
  if (estimate.criticalPathFloor > estimate.paceBasedDays) {
    const floorNote = copy.t('page.profile.kappa_floor_note', {
      critical_path_floor: copy.formatNumber(estimate.criticalPathFloor),
    });
    return `${detail} ${floorNote}`;
  }
  return detail;
};
const projectedKappaProjection = (estimate: KappaEstimate, copy: ProfileCopy): KappaProjection => {
  const daysRemaining = Math.max(estimate.paceBasedDays, estimate.criticalPathFloor);
  const etaTimestamp = Date.now() + daysRemaining * DAY_MS;
  return {
    confidence: computeConfidence(estimate.count, estimate.days),
    daysRemaining,
    detail: projectedKappaDetail(estimate, copy),
    etaTimestamp,
    headline: copy.t('page.profile.kappa_projected_headline', {
      days_remaining: copy.formatNumber(daysRemaining),
    }),
    state: 'projected',
  };
};
const pacedKappaProjection = (
  progress: KappaProgress,
  sample: KappaPaceSample,
  copy: ProfileCopy
): KappaProjection => {
  const rawPacePerDay = sample.count / sample.days;
  if (!Number.isFinite(rawPacePerDay) || rawPacePerDay <= 0) {
    return unknownKappaProjection(
      copy.t('page.profile.kappa_pace_unavailable', 'Not enough pace data to estimate completion.'),
      copy.t('page.profile.kappa_insufficient', 'Kappa ETA needs more history')
    );
  }
  const remaining = progress.total - progress.completed;
  return projectedKappaProjection(
    {
      ...sample,
      paceBasedDays: Math.max(1, Math.ceil(remaining / dampenPace(rawPacePerDay, sample.days))),
      criticalPathFloor: progress.criticalPathFloor(),
    },
    copy
  );
};
const remainingKappaProjection = (progress: KappaProgress, copy: ProfileCopy): KappaProjection => {
  const sample = kappaPaceSample(progress);
  if (sample.count < MIN_ESTIMATE_SAMPLE || sample.days <= 0) {
    return unknownKappaProjection(
      copy.t(
        'page.profile.kappa_insufficient_detail',
        'Complete more timestamped tasks to generate an ETA.'
      ),
      copy.t('page.profile.kappa_insufficient', 'Kappa ETA needs more history')
    );
  }
  return pacedKappaProjection(progress, sample, copy);
};
/**
 * Kappa finish projection: the pace of timestamped completions sets the ETA, which is never
 * earlier than the remaining task chain and level gaps allow.
 */
export const buildKappaProjection = (
  progress: KappaProgress,
  copy: ProfileCopy
): KappaProjection => {
  if (progress.total <= 0) {
    return unknownKappaProjection(
      copy.t('page.profile.kappa_unknown_detail', 'No Kappa tasks detected for this profile.'),
      copy.t('page.profile.kappa_unknown', 'Kappa timeline unavailable')
    );
  }
  if (progress.completed >= progress.total) return completedKappaProjection(progress, copy);
  return remainingKappaProjection(progress, copy);
};
/** The share snapshot's Kappa ETA line; like the rest of the snapshot it is English-only. */
export const kappaEtaSnapshotLine = (
  projection: KappaProjection,
  formatNumber: (value: number) => string,
  formatDate: (timestamp: number | null) => string
): string => {
  if (projection.state === 'projected' && projection.daysRemaining) {
    return `Kappa ETA: ~${formatNumber(projection.daysRemaining)} days (${formatDate(projection.etaTimestamp)})`;
  }
  return projection.state === 'completed'
    ? 'Kappa ETA: Complete'
    : 'Kappa ETA: Insufficient history';
};
