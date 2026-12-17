import type { Achievement } from '@/types/achievement';
import type { UserProgressData } from '@/types/progress';
import type { HideoutStation, StoryChapter, Task, Trader } from '@/types/tarkov';
const DAY_MS = 24 * 60 * 60 * 1000;
const SAMPLE_LEVEL = 38;
const SAMPLE_WINDOW_DAYS = 21;
const SAMPLE_TASK_COUNT = 22;
const SAMPLE_KAPPA_TASK_COUNT = 8;
const SAMPLE_HIDEOUT_LEVEL_COUNT = 14;
const SAMPLE_PART_COUNT = 4;
const SAMPLE_RARE_ACHIEVEMENTS = 3;
const SAMPLE_COMMON_ACHIEVEMENTS = 4;
const SAMPLE_STORY_CHAPTERS = 3;
const SAMPLE_STORY_OBJECTIVES = 2;
export interface PreviewSampleSources {
  tasks: readonly Task[];
  hideoutStations: readonly HideoutStation[];
  traders: readonly Trader[];
  chapters: readonly StoryChapter[];
  achievements: readonly Achievement[];
  now: number;
}
export type PreviewSampleProgress = Pick<
  UserProgressData,
  | 'achievements'
  | 'displayName'
  | 'hideoutModules'
  | 'hideoutParts'
  | 'level'
  | 'pmcFaction'
  | 'prestigeLevel'
  | 'storyChapters'
  | 'taskCompletions'
  | 'taskObjectives'
  | 'traders'
>;
/** The `index`-th of `total` events, spread evenly (with a stable hour jitter) over the window. */
const spreadTimestamp = (now: number, index: number, total: number): number => {
  const day = Math.floor((index * SAMPLE_WINDOW_DAYS) / Math.max(total, 1));
  const jitterHours = (index * 7) % 18;
  const ago = (SAMPLE_WINDOW_DAYS - day) * DAY_MS - jitterHours * 60 * 60 * 1000;
  return now - ago;
};
const isEligibleTask = (task: Task): boolean =>
  (task.minPlayerLevel ?? 1) <= SAMPLE_LEVEL &&
  (task.factionName === undefined || ['Any', 'USEC'].includes(task.factionName));
const byRequiredLevel = (a: Task, b: Task): number =>
  (a.minPlayerLevel ?? 1) - (b.minPlayerLevel ?? 1);
/** Kappa tasks first, then the earliest remaining tasks, so the sample reads like a real run. */
export const pickSampleTasks = (tasks: readonly Task[]): Task[] => {
  const eligible = tasks.filter(isEligibleTask).sort(byRequiredLevel);
  const kappa = eligible.filter((task) => task.kappaRequired).slice(0, SAMPLE_KAPPA_TASK_COUNT);
  const chosen = new Set(kappa.map((task) => task.id));
  const rest = eligible.filter((task) => !chosen.has(task.id));
  return [...kappa, ...rest].slice(0, SAMPLE_TASK_COUNT).sort(byRequiredLevel);
};
const buildTaskProgress = (tasks: readonly Task[], now: number) => {
  const taskCompletions: PreviewSampleProgress['taskCompletions'] = {};
  const taskObjectives: PreviewSampleProgress['taskObjectives'] = {};
  tasks.forEach((task, index) => {
    const timestamp = spreadTimestamp(now, index, tasks.length);
    taskCompletions[task.id] = { complete: true, timestamp };
    for (const objective of task.objectives ?? []) {
      taskObjectives[objective.id] = { complete: true, count: 1, timestamp };
    }
  });
  return { taskCompletions, taskObjectives };
};
const pickHideoutLevels = (stations: readonly HideoutStation[]) =>
  stations
    .flatMap((station) => station.levels ?? [])
    .filter((level) => Boolean(level?.id))
    .sort((a, b) => a.level - b.level)
    .slice(0, SAMPLE_HIDEOUT_LEVEL_COUNT);
const buildHideoutProgress = (stations: readonly HideoutStation[], now: number) => {
  const levels = pickHideoutLevels(stations);
  const hideoutModules: PreviewSampleProgress['hideoutModules'] = {};
  levels.forEach((level, index) => {
    hideoutModules[level.id] = {
      complete: true,
      timestamp: spreadTimestamp(now, index, levels.length),
    };
  });
  // One delivery burst at a single moment, so the activity feed has something to group.
  const burstAt = now - 3 * DAY_MS;
  const hideoutParts: PreviewSampleProgress['hideoutParts'] = {};
  const requirements = levels.flatMap((level) => level.itemRequirements ?? []);
  for (const requirement of requirements.slice(0, SAMPLE_PART_COUNT)) {
    hideoutParts[requirement.id] = { complete: true, count: requirement.count, timestamp: burstAt };
  }
  return { hideoutModules, hideoutParts };
};
const buildTraderProgress = (traders: readonly Trader[]): PreviewSampleProgress['traders'] =>
  Object.fromEntries(
    traders
      .filter((trader) => (trader.levels?.length ?? 0) > 0)
      .map((trader, index) => [
        trader.id,
        { level: Math.max(1, 4 - Math.floor(index / 2)), reputation: 0.6 - index * 0.05 },
      ])
  );
const byRarity = (a: Achievement, b: Achievement): number =>
  (a.adjustedPlayersCompletedPercent ?? 100) - (b.adjustedPlayersCompletedPercent ?? 100);
const pickSampleAchievements = (achievements: readonly Achievement[]): Achievement[] => {
  const ranked = [...achievements].sort(byRarity);
  const rare = ranked.slice(0, SAMPLE_RARE_ACHIEVEMENTS);
  const rest = ranked.slice(SAMPLE_RARE_ACHIEVEMENTS);
  const stride = Math.max(1, Math.floor(rest.length / SAMPLE_COMMON_ACHIEVEMENTS));
  const common = rest
    .filter((_, index) => index % stride === 0)
    .slice(0, SAMPLE_COMMON_ACHIEVEMENTS);
  return [...rare, ...common];
};
const buildAchievementProgress = (achievements: readonly Achievement[], now: number) =>
  Object.fromEntries(
    pickSampleAchievements(achievements).map((achievement, index) => [
      achievement.id,
      { complete: true, timestamp: now - (index + 2) * DAY_MS },
    ])
  );
const buildStoryProgress = (chapters: readonly StoryChapter[], now: number) => {
  const storyChapters: PreviewSampleProgress['storyChapters'] = {};
  for (const chapter of chapters.slice(0, SAMPLE_STORY_CHAPTERS)) {
    const objectives = Object.values(chapter.objectives ?? {})
      .filter((objective) => objective.type === 'main')
      .slice(0, SAMPLE_STORY_OBJECTIVES);
    storyChapters[chapter.id] = {
      objectives: Object.fromEntries(
        objectives.map((objective) => [objective.id, { complete: true, timestamp: now - DAY_MS }])
      ),
    };
  }
  return storyChapters;
};
/**
 * A realistic mid-wipe PvP snapshot built from the live catalogs, so every id resolves to a real
 * task, hideout level, trader, achievement, or storyline objective.
 */
export const buildPreviewSampleProgress = (
  sources: PreviewSampleSources
): PreviewSampleProgress => ({
  displayName: 'PreviewOperator',
  level: SAMPLE_LEVEL,
  pmcFaction: 'USEC',
  prestigeLevel: 1,
  ...buildTaskProgress(pickSampleTasks(sources.tasks), sources.now),
  ...buildHideoutProgress(sources.hideoutStations, sources.now),
  traders: buildTraderProgress(sources.traders),
  achievements: buildAchievementProgress(sources.achievements, sources.now),
  storyChapters: buildStoryProgress(sources.chapters, sources.now),
});
/** Seeding runs only on an empty account, so edits the reviewer makes are never overwritten. */
export const hasSeededPreviewProgress = (
  progress: Pick<UserProgressData, 'taskCompletions'>
): boolean => Object.keys(progress.taskCompletions ?? {}).length > 0;
