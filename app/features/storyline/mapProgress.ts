import { isAutomaticStoryObjective } from '@/utils/storylineCompletion';
import type {
  StorylineNormalizedChapterView,
  StorylineObjectiveProgress,
} from '@/composables/useStorylineChapters';
export type StoryMapStatus = 'available' | 'locked' | 'uncertain' | 'completed' | 'excluded';
interface StoryMapProgressEntry {
  chapter: StorylineNormalizedChapterView;
  objective: StorylineObjectiveProgress;
  status: StoryMapStatus;
}
type GateState = 'locked' | 'uncertain' | 'satisfied';
const gateState = (evidence: Array<boolean | undefined>): GateState => {
  if (evidence.includes(false)) return 'locked';
  return evidence.includes(undefined) ? 'uncertain' : 'satisfied';
};
const routeState = (
  chapter: StorylineNormalizedChapterView,
  objective: StorylineObjectiveProgress
): 'open' | 'uncertain' | 'excluded' => {
  if (objective.routeState === 'blocked') return 'excluded';
  const choices = chapter.questRouteChoices.filter((choice) =>
    choice.branches.some((branch) => branch.id === objective.sourceQuestId)
  );
  if (
    choices.some(
      (choice) => choice.chosenBranchId && choice.chosenBranchId !== objective.sourceQuestId
    )
  )
    return 'excluded';
  return choices.some((choice) => !choice.chosenBranchId) || objective.mutuallyExclusiveWith?.length
    ? 'uncertain'
    : 'open';
};
const startedQuests = (chapter: StorylineNormalizedChapterView): Set<string> =>
  new Set(
    chapter.objectives
      .filter(
        (objective) =>
          objective.complete && (chapter.autoStart || !isAutomaticStoryObjective(objective))
      )
      .flatMap((objective) => (objective.sourceQuestId ? [objective.sourceQuestId] : []))
  );
const pendingStatus = (
  currentAndStarted: boolean,
  route: ReturnType<typeof routeState>,
  gates: GateState[]
): StoryMapStatus => {
  if (gates.includes('locked')) return 'locked';
  if (currentAndStarted && route === 'open' && gates.every((gate) => gate === 'satisfied'))
    return 'available';
  return 'uncertain';
};
const pendingMainObjectives = (
  chapter: StorylineNormalizedChapterView,
  routes: Map<string, ReturnType<typeof routeState>>
): StorylineObjectiveProgress[] =>
  chapter.mainObjectives.filter(
    (objective) => !objective.complete && routes.get(objective.id) !== 'excluded'
  );
const isCurrentQuestObjective = (
  objective: StorylineObjectiveProgress,
  current: StorylineObjectiveProgress | undefined
): boolean => {
  if (!current) return false;
  if (objective.type === 'main') return objective.id === current.id;
  return objective.parentObjectiveId
    ? objective.parentObjectiveId === current.id
    : objective.order < current.order;
};
const hasQuestVisibilityEvidence = (
  objective: StorylineObjectiveProgress,
  evidence: Array<StorylineObjectiveProgress | undefined>,
  autoStart: boolean
): boolean =>
  evidence.some(
    (gate) =>
      gate?.complete &&
      gate.sourceQuestId === objective.sourceQuestId &&
      (autoStart || !isAutomaticStoryObjective(gate))
  );
const chapterProgress = (
  chapter: StorylineNormalizedChapterView,
  completedChapters: Map<string, boolean>
): StoryMapProgressEntry[] => {
  const objectives = new Map(chapter.objectives.map((objective) => [objective.id, objective]));
  const routes = new Map(
    chapter.objectives.map((objective) => [objective.id, routeState(chapter, objective)])
  );
  const chapterGate = gateState(chapter.requirements.map(({ id }) => completedChapters.get(id)));
  const activeQuests = startedQuests(chapter);
  const pending = pendingMainObjectives(chapter, routes);
  const current = pending[0];
  const currentByQuest = new Map<string, StorylineObjectiveProgress>();
  for (const objective of pending) {
    const questId = objective.sourceQuestId;
    if (questId && !currentByQuest.has(questId)) currentByQuest.set(questId, objective);
  }
  return chapter.objectives.map((objective) => {
    const questId = objective.sourceQuestId ?? '';
    const visibility =
      objective.visibilityConditionIds === null
        ? [undefined]
        : (objective.visibilityConditionIds ?? []).map((id) => objectives.get(id));
    const visibilityGate = gateState(visibility.map((gate) => gate?.complete));
    const currentAndStarted =
      (current?.id === objective.id && activeQuests.has(questId)) ||
      (isCurrentQuestObjective(objective, currentByQuest.get(questId)) &&
        hasQuestVisibilityEvidence(objective, visibility, chapter.autoStart));
    return {
      chapter,
      objective,
      status: statusForObjective(
        chapter,
        objective,
        currentAndStarted,
        routes.get(objective.id) ?? 'uncertain',
        [chapterGate, visibilityGate]
      ),
    };
  });
};
const statusForObjective = (
  chapter: StorylineNormalizedChapterView,
  objective: StorylineObjectiveProgress,
  currentAndStarted: boolean,
  route: ReturnType<typeof routeState>,
  gates: GateState[]
): StoryMapStatus => {
  if (route === 'excluded' || isAutomaticStoryObjective(objective)) return 'excluded';
  if (objective.complete || chapter.complete) return 'completed';
  return pendingStatus(currentAndStarted, route, gates);
};
/** Order limits the normal view. Explicit visibility evidence can identify a current parallel step. */
export const storyMapProgress = (
  chapters: StorylineNormalizedChapterView[]
): StoryMapProgressEntry[] => {
  const completedChapters = new Map(chapters.map((chapter) => [chapter.id, chapter.complete]));
  return chapters.flatMap((chapter) => chapterProgress(chapter, completedChapters));
};
