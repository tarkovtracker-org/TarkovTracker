import { computeInvalidProgress } from '@tarkovtracker/progress-contracts/progressInvalidation';
import { buildTaskFailureAlternatives } from '@tarkovtracker/progress-contracts/taskFailureEdges';
import { buildTaskEvaluations } from '@/utils/tasks/availability';
import { getExcludedTaskIdsForEdition } from '@/utils/editionHelpers';
import { buildPrestigeTaskMap } from '@/utils/prestige';
import { effectiveStoryProgress } from '@/utils/storyline/objectives';
import { isTaskActive, isTaskComplete, isTaskFailed } from '@/utils/taskStatus';
import { filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import { effectiveTraderStanding } from '@/utils/traderProgress';
import type { UserProgressData } from '@/types/progress';
import type { GameEdition, PrestigeLevel, StoryChapter, Task, Trader } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
type AvailabilityCatalog = {
  tasks: Task[];
  traders: Trader[];
  editions: GameEdition[];
  prestige: PrestigeLevel[];
  storyChapters: StoryChapter[];
};
export function mapAvailableQuestIds(
  progress: UserProgressData,
  catalog: AvailabilityCatalog,
  mode: GameMode,
  gameEdition: number,
  requireTraderLevels: boolean
): string[] {
  const completions = progress.taskCompletions;
  const prestigeTaskMap = buildPrestigeTaskMap(catalog.tasks, catalog.prestige);
  const alternatives = buildTaskFailureAlternatives(catalog.tasks);
  const { invalidTasks } = computeInvalidProgress({
    tasks: catalog.tasks.map((task) => ({ ...task, alternatives: alternatives[task.id] })),
    taskCompletions: completions,
    pmcFaction: progress.pmcFaction,
  });
  const evaluations = buildTaskEvaluations(
    catalog.tasks,
    new Map([
      [
        'self',
        {
          mode,
          level: progress.level,
          completions,
          confirmations: progress.taskAvailability,
          faction: progress.pmcFaction,
          traders: effectiveTraderStanding(progress, catalog),
          prestigeLevel: progress.prestigeLevel,
          storyCatalog: catalog.storyChapters,
          storyChapters: effectiveStoryProgress(progress.storyChapters, catalog.storyChapters),
        },
      ],
    ]),
    { requireTraderLevels, prestigeTaskMap }
  );
  const visibleTasks = filterTasksByTypeSettings(catalog.tasks, {
    showKappa: false,
    showLightkeeper: false,
    showNonSpecial: false,
    userPrestigeLevel: progress.prestigeLevel,
    prestigeTaskMap,
    excludedTaskIds: getExcludedTaskIdsForEdition(gameEdition, catalog.editions),
  });
  return visibleTasks
    .filter(
      ({ id }) =>
        !invalidTasks[id] && !isTaskComplete(completions[id]) && !isTaskFailed(completions[id])
    )
    .filter(({ id }) => {
      const evaluation = evaluations[id]?.self;
      if (!evaluation) return false;
      if (evaluation.blockers.some(({ type }) => type === 'disabled' || type === 'faction'))
        return false;
      return evaluation.available || isTaskActive(completions[id]);
    })
    .map(({ id }) => id);
}
