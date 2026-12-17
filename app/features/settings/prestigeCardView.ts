/**
 * View models for the prestige settings card: requirement presentation, the archived run
 * history, and which account's history the card may load. Everything here is pure; the card
 * keeps its store calls, toasts, and dialog state.
 */
import type {
  PrestigeRequirementRow,
  PrestigeRequirementStatus,
  PrestigeRunRecord,
  PrestigeRunSummary,
} from '@/stores/tarkov/prestige';
import type { GameMode } from '@/utils/constants';
type Translate = (key: string, params?: Record<string, unknown>) => string;
const DAY_MS = 24 * 60 * 60 * 1000;
const REQUIREMENT_NUMBER_FORMAT = new Intl.NumberFormat('en-US');
// Requirements
type RequirementSummaryTone = 'info' | 'neutral' | 'success' | 'warning';
type RequirementCounts = { manualCount: number; unmetTrackedCount: number };
/** No next level reads as neutral; otherwise unmet tracked rows outrank rows to check by hand. */
export const getRequirementSummaryTone = (
  nextLevel: number | null,
  counts: RequirementCounts
): RequirementSummaryTone => {
  if (nextLevel === null) return 'neutral';
  if (counts.unmetTrackedCount > 0) return 'warning';
  return counts.manualCount > 0 ? 'info' : 'success';
};
const SUMMARY_LABEL_KEYS: Record<RequirementSummaryTone, string> = {
  info: 'settings.prestige.summary.manual_check',
  neutral: 'settings.prestige.summary.max',
  success: 'settings.prestige.summary.ready',
  warning: 'settings.prestige.summary.not_ready',
};
const SUMMARY_CLASSES: Record<RequirementSummaryTone, string> = {
  info: 'border-info-500/30 bg-info-950/40 light:bg-info-100 text-info-200',
  neutral: 'border-line bg-surface-900 text-surface-300',
  success: 'border-success-500/30 bg-success-950/40 light:bg-success-100 text-success-200',
  warning: 'border-warning-500/30 bg-warning-950/40 light:bg-warning-100 text-warning-200',
};
const SUMMARY_DESCRIPTIONS: Record<
  RequirementSummaryTone,
  (counts: RequirementCounts, t: Translate) => string
> = {
  info: (counts, t) =>
    t('settings.prestige.summary_description_manual', { count: counts.manualCount }),
  neutral: () => '',
  success: (_counts, t) => t('settings.prestige.summary_description_ready'),
  warning: (counts, t) =>
    t('settings.prestige.summary_description_unmet', { count: counts.unmetTrackedCount }),
};
export const getRequirementSummaryLabel = (tone: RequirementSummaryTone, t: Translate): string =>
  t(SUMMARY_LABEL_KEYS[tone]);
export const getRequirementSummaryClasses = (tone: RequirementSummaryTone): string =>
  SUMMARY_CLASSES[tone];
export const getRequirementSummaryDescription = (
  tone: RequirementSummaryTone,
  counts: RequirementCounts,
  t: Translate
): string => SUMMARY_DESCRIPTIONS[tone](counts, t);
const REQUIREMENT_ICONS = new Map<string, string>([
  ['playerLevel', 'i-mdi-account-arrow-up'],
  ['task', 'i-mdi-clipboard-check-outline'],
  ['storyChapter', 'i-mdi-book-open-page-variant-outline'],
  ['skill', 'i-mdi-arm-flex'],
  ['hideoutStation', 'i-mdi-home-city-outline'],
  ['item', 'i-mdi-cash-multiple'],
]);
export const getRequirementIcon = (kind: PrestigeRequirementRow['kind']): string =>
  REQUIREMENT_ICONS.get(kind) ?? 'i-mdi-checkbox-blank-circle-outline';
const UNMET_REQUIREMENT_CLASSES =
  'border-warning-500/25 bg-warning-950/40 light:bg-warning-100 text-warning-200';
const REQUIREMENT_STATUS_CLASSES = new Map<string, string>([
  ['met', 'border-success-500/25 bg-success-950/40 light:bg-success-100 text-success-200'],
  ['manual', 'border-info-500/25 bg-info-950/40 light:bg-info-100 text-info-200'],
]);
/** Badge and icon colors for a requirement row; anything not met or manual reads as unmet. */
export const getRequirementStatusClasses = (status: PrestigeRequirementStatus): string =>
  REQUIREMENT_STATUS_CLASSES.get(status) ?? UNMET_REQUIREMENT_CLASSES;
const isRequirementComplete = (row: PrestigeRequirementRow): boolean =>
  row.currentValue === 'complete' || (row.currentValue !== 'incomplete' && row.status === 'met');
const formatRequirementProgress = (row: PrestigeRequirementRow, t: Translate): string | null => {
  const { currentValue, requiredValue } = row;
  if (typeof currentValue !== 'number' || typeof requiredValue !== 'number') return null;
  return t('settings.prestige.requirement_progress', {
    current: REQUIREMENT_NUMBER_FORMAT.format(currentValue),
    required: REQUIREMENT_NUMBER_FORMAT.format(requiredValue),
  });
};
/** Manual rows say so; numeric rows show progress; others read as complete or incomplete. */
export const getRequirementValueLabel = (row: PrestigeRequirementRow, t: Translate): string => {
  if (row.status === 'manual') return t('settings.prestige.requirement_state.manual');
  return (
    formatRequirementProgress(row, t) ??
    t(
      isRequirementComplete(row)
        ? 'common.complete'
        : 'settings.prestige.requirement_state.incomplete'
    )
  );
};
export const getRequirementSourceTooltip = (
  source: PrestigeRequirementRow['source'],
  t: Translate
): string => {
  const sourceKey = source === 'tarkov.dev' ? 'tarkov_dev' : source;
  return t('settings.prestige.requirement_source_tooltip', {
    source: t(`settings.prestige.requirement_source.${sourceKey}`),
  });
};
// History loading
type SessionUser = { id?: string | null; loggedIn?: boolean } | null | undefined;
/** The current account id while signed in, otherwise null. */
export const getSignedInUserId = (user: SessionUser): string | null =>
  (user?.loggedIn && user.id) || null;
/** Whose archived runs the card may show: only a signed-in account in a mode that prestiges. */
export const getPrestigeHistoryUserId = (isPrestigeMode: boolean, user: SessionUser) =>
  isPrestigeMode ? getSignedInUserId(user) : null;
export type PrestigeHistorySession = readonly [
  loggedIn: boolean,
  userId: string | null,
  mode: GameMode,
];
/** A new sign-in, another account, or another mode needs a fresh history load. */
export const hasPrestigeHistorySessionChanged = (
  current: PrestigeHistorySession,
  previous: PrestigeHistorySession
): boolean => !previous[0] || previous[1] !== current[1] || previous[2] !== current[2];
/** Keeps the selected run when a reload still has it, otherwise selects the newest run. */
export const resolveSelectedRunId = (
  runs: PrestigeRunRecord[],
  selectedRunId: string | null
): string | null =>
  runs.some((run) => run.id === selectedRunId) ? selectedRunId : (runs[0]?.id ?? null);
// History view
export type PrestigeHistoryOption = { label: string; value: string };
export type PrestigeHistorySummaryRow = { id: string; label: string; value: string };
export type PrestigeHistoryComparisonRow = {
  id: string;
  label: string;
  toneClass: string;
  value: string;
};
export const selectPrestigeRun = (
  runs: PrestigeRunRecord[],
  selectedRunId: string | null
): PrestigeRunRecord | null => runs.find((run) => run.id === selectedRunId) ?? runs[0] ?? null;
export const findPrestigeRunIndex = (
  runs: PrestigeRunRecord[],
  run: PrestigeRunRecord | null
): number => (run ? runs.findIndex((entry) => entry.id === run.id) : -1);
/** Runs are newest first, so the run after the selected one is the previous prestige. */
export const findPreviousPrestigeRun = (
  runs: PrestigeRunRecord[],
  selectedIndex: number
): PrestigeRunRecord | null => (selectedIndex < 0 ? null : (runs[selectedIndex + 1] ?? null));
const formatRunDate = (iso: string, formatter: Intl.DateTimeFormat, t: Translate): string => {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return t('settings.data_management.prestige_history_unknown_date');
  return formatter.format(parsed);
};
export const buildPrestigeRunOption = (
  run: PrestigeRunRecord,
  formatter: Intl.DateTimeFormat,
  t: Translate
): PrestigeHistoryOption => ({
  label: t('settings.data_management.prestige_history_option', {
    from: run.prestigeFrom,
    to: run.prestigeTo,
    when: formatRunDate(run.createdAt, formatter, t),
  }),
  value: run.id,
});
type RunCountField =
  | 'completedHideoutModules'
  | 'completedObjectives'
  | 'completedStoryChapters'
  | 'completedTasks'
  | 'failedTasks'
  | 'level';
const RUN_METRICS = {
  level: { field: 'level', labelKey: 'common.level' },
  tasks: {
    field: 'completedTasks',
    labelKey: 'settings.data_management.prestige_history_completed_tasks',
  },
  objectives: {
    field: 'completedObjectives',
    labelKey: 'settings.data_management.prestige_history_completed_objectives',
  },
  hideout_modules: {
    field: 'completedHideoutModules',
    labelKey: 'settings.data_management.prestige_history_completed_hideout_modules',
  },
  story_chapters: {
    field: 'completedStoryChapters',
    labelKey: 'settings.data_management.prestige_history_completed_story_chapters',
  },
  failed_tasks: {
    field: 'failedTasks',
    labelKey: 'settings.data_management.prestige_history_failed_tasks',
  },
} satisfies Record<string, { field: RunCountField; labelKey: string }>;
type RunMetric = keyof typeof RUN_METRICS;
const SUMMARY_METRICS: RunMetric[] = [
  'level',
  'tasks',
  'objectives',
  'hideout_modules',
  'story_chapters',
];
const COMPARISON_METRICS: RunMetric[] = [
  'tasks',
  'objectives',
  'hideout_modules',
  'story_chapters',
  'failed_tasks',
  'level',
];
const isActionTime = (value: number | null): value is number => Number.isFinite(value);
/** Whole days the run spanned, at least one, or null when its action times are unusable. */
const getRunDurationDays = (summary: PrestigeRunSummary): number | null => {
  const { firstActionAt, lastActionAt } = summary;
  if (!isActionTime(firstActionAt) || !isActionTime(lastActionAt)) return null;
  if (lastActionAt < firstActionAt) return null;
  return Math.max(1, Math.ceil((lastActionAt - firstActionAt) / DAY_MS));
};
const formatRunDuration = (summary: PrestigeRunSummary, t: Translate): string => {
  const days = getRunDurationDays(summary);
  if (days === null) return t('common.unknown');
  return t('settings.data_management.prestige_history_days_value', { days });
};
export const buildRunSummaryRows = (
  summary: PrestigeRunSummary,
  t: Translate
): PrestigeHistorySummaryRow[] => [
  ...SUMMARY_METRICS.map((id) => ({
    id,
    label: t(RUN_METRICS[id].labelKey),
    value: String(summary[RUN_METRICS[id].field]),
  })),
  {
    id: 'duration',
    label: t('settings.data_management.prestige_history_duration'),
    value: formatRunDuration(summary, t),
  },
];
const formatSignedDelta = (value: number): string => `${value > 0 ? '+' : ''}${value}`;
export const buildRunComparisonRows = (
  current: PrestigeRunSummary,
  previous: PrestigeRunSummary,
  t: Translate
): PrestigeHistoryComparisonRow[] =>
  COMPARISON_METRICS.map((id) => {
    const { field, labelKey } = RUN_METRICS[id];
    const delta = current[field] - previous[field];
    return {
      id,
      label: t(labelKey),
      toneClass: delta >= 0 ? 'text-success-300' : 'text-warning-300',
      value: formatSignedDelta(delta),
    };
  });
const getRunPrestigeTo = (run: PrestigeRunRecord | null): number => run?.prestigeTo ?? 0;
export const getRunComparisonParams = (
  selected: PrestigeRunRecord | null,
  previous: PrestigeRunRecord | null
) => ({ from: getRunPrestigeTo(selected), to: getRunPrestigeTo(previous) });
