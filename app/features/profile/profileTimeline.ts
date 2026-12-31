import { localActivityDay } from '@/features/profile/profileActivityDays';
import {
  normalizeTimestamp,
  type ProfileTranslate,
} from '@/features/profile/profileProgressionHelpers';
import { getCompletionFlags, type RawTaskCompletion } from '@/utils/taskStatus';
import type { TimelineEvent, TimelineTone } from '@/features/profile/profileTypes';
import type { HideoutStation, NeededItemHideoutModule, TarkovItem, Task } from '@/types/tarkov';
/** Objective text on its timeline event: the description, under the owning task's name. */
interface ObjectiveMeta {
  description: string;
  taskName: string;
}
interface CompletionRecord {
  complete?: boolean;
  timestamp?: number;
}
type CompletionRecords = Readonly<Record<string, CompletionRecord | undefined>>;
/** Progress records and catalog lookups the profile activity timeline is assembled from. */
interface TimelineSources {
  tasks: readonly Task[];
  taskCompletions: Readonly<Record<string, RawTaskCompletion>>;
  objectiveCompletions: CompletionRecords;
  objectiveMetaById: ReadonlyMap<string, ObjectiveMeta>;
  hideoutModuleCompletions: CompletionRecords;
  hideoutModuleLabelById: ReadonlyMap<string, string>;
  hideoutPartCompletions: CompletionRecords;
  hideoutPartLabelById: ReadonlyMap<string, string>;
}
type EventText = Pick<TimelineEvent, 'subtitle' | 'title'>;
/** Objective, hideout module, and hideout part completions share one event shape. */
interface ProgressEventKind {
  keyPrefix: string;
  icon: string;
  tone: TimelineTone;
  records: CompletionRecords;
  /** Text for a completed record, or null to leave the record off the timeline. */
  describe: (id: string) => EventText | null;
}
type TaskOutcome = 'completed' | 'failed';
const TASK_EVENT_STYLES = {
  completed: { keyPrefix: 'task', icon: 'i-mdi-checkbox-marked-circle-outline', tone: 'success' },
  failed: { keyPrefix: 'task-failed', icon: 'i-mdi-close-circle-outline', tone: 'error' },
} as const satisfies Record<TaskOutcome, Pick<ProgressEventKind, 'icon' | 'keyPrefix' | 'tone'>>;
const present = <T>(values: (T | null)[]): T[] =>
  values.filter((value): value is T => value !== null);
/** Status time of an object-form task record; legacy boolean records carry none. */
const taskStatusTimestamp = (completion: RawTaskCompletion): number | null => {
  if (!completion || typeof completion === 'boolean') return null;
  return normalizeTimestamp(completion.timestamp);
};
/** Failed takes precedence over completed, the rule documented in `@/utils/taskStatus`. */
const taskOutcome = (completion: RawTaskCompletion): TaskOutcome | null => {
  const flags = getCompletionFlags(completion);
  if (flags.failed) return 'failed';
  return flags.complete ? 'completed' : null;
};
const taskEventSubtitle = (task: Task, outcome: TaskOutcome, t: ProfileTranslate): string => {
  if (outcome === 'failed') return t('page.profile.timeline_failed', 'Task branch failed');
  return task.trader?.name || t('page.profile.timeline_task', 'Task completion');
};
const taskEvent = (
  task: Task,
  completion: RawTaskCompletion,
  t: ProfileTranslate
): TimelineEvent | null => {
  const timestamp = taskStatusTimestamp(completion);
  if (!timestamp) return null;
  const outcome = taskOutcome(completion);
  if (!outcome) return null;
  const style = TASK_EVENT_STYLES[outcome];
  return {
    key: `${style.keyPrefix}:${task.id}`,
    icon: style.icon,
    subtitle: taskEventSubtitle(task, outcome, t),
    timestamp,
    title: task.name || t('common.task', 'Task'),
    tone: style.tone,
  };
};
const taskEvents = (sources: TimelineSources, t: ProfileTranslate): TimelineEvent[] =>
  present(sources.tasks.map((task) => taskEvent(task, sources.taskCompletions[task.id], t)));
const completedAt = (record: CompletionRecord | undefined): number | null =>
  record?.complete ? normalizeTimestamp(record.timestamp) : null;
const progressEvent = (
  kind: ProgressEventKind,
  id: string,
  record: CompletionRecord | undefined
): TimelineEvent | null => {
  const timestamp = completedAt(record);
  if (!timestamp) return null;
  const text = kind.describe(id);
  if (!text) return null;
  return {
    key: `${kind.keyPrefix}:${id}`,
    icon: kind.icon,
    subtitle: text.subtitle,
    timestamp,
    title: text.title,
    tone: kind.tone,
  };
};
const progressEvents = (kind: ProgressEventKind): TimelineEvent[] =>
  present(Object.entries(kind.records).map(([id, record]) => progressEvent(kind, id, record)));
/** Objectives outside the counted tasks have no text, so they stay off the timeline. */
const objectiveEventText = (meta: ObjectiveMeta | undefined): EventText | null =>
  meta ? { subtitle: meta.taskName, title: meta.description } : null;
const progressEventKinds = (sources: TimelineSources, t: ProfileTranslate): ProgressEventKind[] => [
  {
    keyPrefix: 'objective',
    icon: 'i-mdi-bullseye-arrow',
    tone: 'info',
    records: sources.objectiveCompletions,
    describe: (id) => objectiveEventText(sources.objectiveMetaById.get(id)),
  },
  {
    keyPrefix: 'hideout-module',
    icon: 'i-mdi-home-city-outline',
    tone: 'primary',
    records: sources.hideoutModuleCompletions,
    describe: (id) => ({
      title:
        sources.hideoutModuleLabelById.get(id) ||
        t('page.profile.hideout_module_fallback', 'Hideout upgrade'),
      subtitle: t('page.profile.timeline_hideout', 'Hideout module completed'),
    }),
  },
  {
    keyPrefix: 'hideout-part',
    icon: 'i-mdi-hammer-screwdriver',
    tone: 'primary',
    records: sources.hideoutPartCompletions,
    describe: (id) => ({
      title:
        sources.hideoutPartLabelById.get(id) ||
        t('page.profile.hideout_item_fallback', 'Hideout item'),
      subtitle: t('page.profile.timeline_hideout_item', 'Hideout materials delivered'),
    }),
  },
];
/**
 * Every timestamped task outcome and objective, hideout module, and hideout part completion,
 * newest first. Equal timestamps keep source order: tasks, objectives, modules, then parts.
 */
export const buildTimelineEvents = (
  sources: TimelineSources,
  t: ProfileTranslate
): TimelineEvent[] =>
  [
    ...taskEvents(sources, t),
    ...progressEventKinds(sources, t).flatMap((kind) => progressEvents(kind)),
  ].sort((a, b) => b.timestamp - a.timestamp);
const objectiveMetaEntries = (task: Task, t: ProfileTranslate): [string, ObjectiveMeta][] => {
  const taskName = task.name || t('common.task', 'Task');
  return (task.objectives ?? [])
    .filter((objective) => Boolean(objective?.id))
    .map((objective): [string, ObjectiveMeta] => [
      objective.id,
      { description: objective.description || t('common.objective', 'Objective'), taskName },
    ]);
};
/** Timeline text by objective ID for the given tasks; a later task wins a shared objective ID. */
export const buildObjectiveMetaById = (
  tasks: readonly Task[],
  t: ProfileTranslate
): Map<string, ObjectiveMeta> => new Map(tasks.flatMap((task) => objectiveMetaEntries(task, t)));
const stationLevelLabels = (station: HideoutStation, t: ProfileTranslate): [string, string][] => {
  const stationName = station.name || t('common.hideout', 'Hideout');
  return (station.levels ?? [])
    .filter((level) => Boolean(level?.id))
    .map((level): [string, string] => [level.id, `${stationName} Lv.${level.level}`]);
};
/** `<station> Lv.<level>` labels by hideout module ID. */
export const buildHideoutModuleLabelById = (
  stations: readonly HideoutStation[] | undefined,
  t: ProfileTranslate
): Map<string, string> =>
  new Map((stations ?? []).flatMap((station) => stationLevelLabels(station, t)));
const itemDisplayName = (item: TarkovItem | undefined): string | undefined =>
  item?.name || item?.shortName;
const hideoutPartLabel = (requirement: NeededItemHideoutModule, t: ProfileTranslate): string =>
  itemDisplayName(requirement.item) || t('page.profile.hideout_item_fallback', 'Hideout item');
/** Item names by hideout part requirement ID; the first requirement listed for an ID wins. */
export const buildHideoutPartLabelById = (
  requirements: readonly NeededItemHideoutModule[],
  t: ProfileTranslate
): Map<string, string> => {
  const lookup = new Map<string, string>();
  for (const requirement of requirements) {
    if (requirement.id && !lookup.has(requirement.id)) {
      lookup.set(requirement.id, hideoutPartLabel(requirement, t));
    }
  }
  return lookup;
};
const takeObjectiveEvents = (
  task: Task,
  byKey: ReadonlyMap<string, TimelineEvent>,
  nested: Set<string>
): TimelineEvent[] =>
  (task.objectives ?? []).flatMap((objective) => {
    const child = byKey.get('objective:' + objective.id);
    if (!child || nested.has(child.key)) return [];
    nested.add(child.key);
    return [child];
  });
export function groupedActivity(events: TimelineEvent[], tasks: readonly Task[]) {
  const byKey = new Map(events.map((event) => [event.key, event]));
  const nested = new Set<string>();
  const parents = new Map<string, { portrait?: string; children: TimelineEvent[] }>();
  // Match buildObjectiveMetaById: later tasks get first claim on shared objectives.
  for (const task of tasks.toReversed()) {
    const key = 'task:' + task.id;
    if (!byKey.has(key)) continue;
    const children = takeObjectiveEvents(task, byKey, nested);
    parents.set(key, { portrait: task.trader?.imageLink ?? undefined, children });
  }
  return events
    .filter((event) => !nested.has(event.key))
    .map((event) => ({ ...event, ...parents.get(event.key) }));
}
export function dailyActivity(events: TimelineEvent[], now: number) {
  const days = Array.from({ length: 14 }, (_, index) => ({
    date: localActivityDay(now, index - 13),
    tasks: 0,
    objectives: 0,
  }));
  const lookup = new Map(days.map((day) => [day.date, day]));
  for (const event of events) {
    const day = lookup.get(localActivityDay(event.timestamp));
    if (!day) continue;
    if (event.key.startsWith('task:')) day.tasks++;
    if (event.key.startsWith('objective:')) day.objectives++;
  }
  return days;
}
