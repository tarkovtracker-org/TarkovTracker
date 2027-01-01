import { createProgressInvalidator } from '@tarkovtracker/progress-contracts/progressInvalidation';
import { buildTaskFailureAlternatives } from '@tarkovtracker/progress-contracts/taskFailureEdges';
import { getExcludedTaskIdsForEdition } from '@/utils/editionHelpers';
import { buildPrestigeTaskMap } from '@/utils/prestige';
import { effectiveStoryProgress } from '@/utils/storyline/objectives';
import { buildTaskEvaluations, prepareTaskEvaluation } from '@/utils/tasks/availability';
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
export function prepareAvailability(catalog: AvailabilityCatalog) {
  const { tasks, editions, storyChapters } = catalog;
  const prestigeTaskMap = buildPrestigeTaskMap(tasks, catalog.prestige);
  const alternatives = buildTaskFailureAlternatives(tasks);
  const invalidate = createProgressInvalidator(
    tasks.map((task) => ({ ...task, alternatives: alternatives[task.id] }))
  );
  const excludedTaskIdsByEdition = new Map(
    editions.map(({ value }) => [value, getExcludedTaskIdsForEdition(value, editions)])
  );
  return {
    prestigeTaskMap,
    invalidate,
    excludedTaskIdsByEdition,
    evaluation: prepareTaskEvaluation(tasks, storyChapters),
  };
}
export function mapAvailableQuestIds(
  progress: UserProgressData,
  catalog: AvailabilityCatalog,
  mode: GameMode,
  gameEdition: number,
  requireTraderLevels: boolean,
  prepared = prepareAvailability(catalog)
): string[] {
  const completions = progress.taskCompletions;
  const { prestigeTaskMap, invalidate, excludedTaskIdsByEdition } = prepared;
  const { invalidTasks } = invalidate({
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
          traders: effectiveTraderStanding(
            progress,
            catalog,
            catalog.editions.find(({ value }) => value === gameEdition)
          ),
          prestigeLevel: progress.prestigeLevel,
          storyCatalog: catalog.storyChapters,
          storyChapters: effectiveStoryProgress(progress.storyChapters, catalog.storyChapters),
        },
      ],
    ]),
    { requireTraderLevels, prestigeTaskMap },
    prepared.evaluation
  );
  const visibleTasks = filterTasksByTypeSettings(catalog.tasks, {
    showKappa: false,
    showLightkeeper: false,
    showNonSpecial: false,
    userPrestigeLevel: progress.prestigeLevel,
    prestigeTaskMap,
    excludedTaskIds: excludedTaskIdsByEdition.get(gameEdition) ?? new Set<string>(),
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
