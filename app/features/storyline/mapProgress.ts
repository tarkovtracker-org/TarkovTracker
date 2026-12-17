import { isAutomaticStoryObjective } from '@/utils/storyline/objectives';
import type {
  StorylineNormalizedChapterView,
  StorylineObjectiveProgress,
  StorylineQuestRouteChoiceView,
} from '@/composables/useStorylineChapters';
export type StoryMapStatus = 'available' | 'locked' | 'uncertain' | 'completed' | 'excluded';
interface StoryMapProgressEntry {
  chapter: StorylineNormalizedChapterView;
  objective: StorylineObjectiveProgress;
  status: StoryMapStatus;
}
type GateState = 'locked' | 'uncertain' | 'satisfied';
type RouteState = 'open' | 'uncertain' | 'excluded';
type QuestId = StorylineObjectiveProgress['sourceQuestId'];
interface ChapterContext {
  chapter: StorylineNormalizedChapterView;
  objectives: Map<string, StorylineObjectiveProgress>;
  routes: Map<string, RouteState>;
  chapterGate: GateState;
  activeQuests: Set<string>;
  current: StorylineObjectiveProgress | undefined;
  currentByQuest: Map<string, StorylineObjectiveProgress>;
}
const gateState = (evidence: Array<boolean | undefined>): GateState => {
  if (evidence.includes(false)) return 'locked';
  return evidence.includes(undefined) ? 'uncertain' : 'satisfied';
};
const choosesOtherBranch = (choice: StorylineQuestRouteChoiceView, questId: QuestId) =>
  Boolean(choice.chosenBranchId) && choice.chosenBranchId !== questId;
const isRouteUndecided = (
  choices: StorylineQuestRouteChoiceView[],
  objective: StorylineObjectiveProgress
) =>
  choices.some((choice) => !choice.chosenBranchId) ||
  Boolean(objective.mutuallyExclusiveWith?.length);
const routeState = (
  chapter: StorylineNormalizedChapterView,
  objective: StorylineObjectiveProgress
): RouteState => {
  if (objective.routeState === 'blocked') return 'excluded';
  const questId = objective.sourceQuestId;
  const choices = chapter.questRouteChoices.filter((choice) =>
    choice.branches.some((branch) => branch.id === questId)
  );
  if (choices.some((choice) => choosesOtherBranch(choice, questId))) return 'excluded';
  return isRouteUndecided(choices, objective) ? 'uncertain' : 'open';
};
/** Automatic objectives prove a quest started only when the chapter itself starts automatically. */
const countsAsQuestStart = (objective: StorylineObjectiveProgress, autoStart: boolean) =>
  autoStart || !isAutomaticStoryObjective(objective);
const startedQuests = (chapter: StorylineNormalizedChapterView): Set<string> =>
  new Set(
    chapter.objectives
      .filter((objective) => objective.complete && countsAsQuestStart(objective, chapter.autoStart))
      .flatMap((objective) => (objective.sourceQuestId ? [objective.sourceQuestId] : []))
  );
const isActionable = (currentAndStarted: boolean, route: RouteState, gates: GateState[]) =>
  currentAndStarted && route === 'open' && gates.every((gate) => gate === 'satisfied');
const pendingStatus = (
  currentAndStarted: boolean,
  route: RouteState,
  gates: GateState[]
): StoryMapStatus => {
  if (gates.includes('locked')) return 'locked';
  return isActionable(currentAndStarted, route, gates) ? 'available' : 'uncertain';
};
const pendingMainObjectives = (
  chapter: StorylineNormalizedChapterView,
  routes: Map<string, RouteState>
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
      countsAsQuestStart(gate, autoStart)
  );
const visibilityEvidence = (
  objective: StorylineObjectiveProgress,
  objectives: ChapterContext['objectives']
): Array<StorylineObjectiveProgress | undefined> =>
  objective.visibilityConditionIds === null
    ? [undefined]
    : (objective.visibilityConditionIds ?? []).map((id) => objectives.get(id));
const isChapterCurrent = (
  ctx: ChapterContext,
  objective: StorylineObjectiveProgress,
  questId: string
) => ctx.current?.id === objective.id && ctx.activeQuests.has(questId);
const isCurrentAndStarted = (
  ctx: ChapterContext,
  objective: StorylineObjectiveProgress,
  visibility: Array<StorylineObjectiveProgress | undefined>
): boolean => {
  const questId = objective.sourceQuestId ?? '';
  return (
    isChapterCurrent(ctx, objective, questId) ||
    (isCurrentQuestObjective(objective, ctx.currentByQuest.get(questId)) &&
      hasQuestVisibilityEvidence(objective, visibility, ctx.chapter.autoStart))
  );
};
const isExcluded = (objective: StorylineObjectiveProgress, route: RouteState) =>
  route === 'excluded' || isAutomaticStoryObjective(objective);
const isCompleted = (
  chapter: StorylineNormalizedChapterView,
  objective: StorylineObjectiveProgress
) => Boolean(objective.complete || chapter.complete);
const statusForObjective = (
  chapter: StorylineNormalizedChapterView,
  objective: StorylineObjectiveProgress,
  currentAndStarted: boolean,
  route: RouteState,
  gates: GateState[]
): StoryMapStatus => {
  if (isExcluded(objective, route)) return 'excluded';
  if (isCompleted(chapter, objective)) return 'completed';
  return pendingStatus(currentAndStarted, route, gates);
};
const progressEntry = (
  ctx: ChapterContext,
  objective: StorylineObjectiveProgress
): StoryMapProgressEntry => {
  const visibility = visibilityEvidence(objective, ctx.objectives);
  const visibilityGate = gateState(visibility.map((gate) => gate?.complete));
  return {
    chapter: ctx.chapter,
    objective,
    status: statusForObjective(
      ctx.chapter,
      objective,
      isCurrentAndStarted(ctx, objective, visibility),
      ctx.routes.get(objective.id) ?? 'uncertain',
      [ctx.chapterGate, visibilityGate]
    ),
  };
};
const chapterProgress = (
  chapter: StorylineNormalizedChapterView,
  completedChapters: Map<string, boolean>
): StoryMapProgressEntry[] => {
  const routes = new Map(
    chapter.objectives.map((objective) => [objective.id, routeState(chapter, objective)])
  );
  const pending = pendingMainObjectives(chapter, routes);
  const currentByQuest = new Map<string, StorylineObjectiveProgress>();
  for (const objective of pending) {
    const questId = objective.sourceQuestId;
    if (questId && !currentByQuest.has(questId)) currentByQuest.set(questId, objective);
  }
  const ctx: ChapterContext = {
    chapter,
    objectives: new Map(chapter.objectives.map((objective) => [objective.id, objective])),
    routes,
    chapterGate: gateState(chapter.requirements.map(({ id }) => completedChapters.get(id))),
    activeQuests: startedQuests(chapter),
    current: pending[0],
    currentByQuest,
  };
  return chapter.objectives.map((objective) => progressEntry(ctx, objective));
};
/** Order limits the normal view. Explicit visibility evidence can identify a current parallel step. */
export const storyMapProgress = (
  chapters: StorylineNormalizedChapterView[]
): StoryMapProgressEntry[] => {
  const completedChapters = new Map(chapters.map((chapter) => [chapter.id, chapter.complete]));
  return chapters.flatMap((chapter) => chapterProgress(chapter, completedChapters));
};
