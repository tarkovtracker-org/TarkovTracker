import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { GAME_MODES } from '@/utils/constants';
import {
  isEffectiveStoryObjectiveComplete,
  storyCatalogForMode,
} from '@/utils/storylineCompletion';
import {
  normalizeStoryObjectives,
  orderedStoryObjectives,
  storyExclusiveQuestPairs,
  unknownStoryObjectiveIds,
} from '@/utils/storylineObjectives';
import type { ComputedRef } from '#imports';
import type {
  StoryChapter,
  StoryChapterEnding,
  StoryObjective,
  StoryObjectiveUnlock,
  StoryRewards,
} from '@/types/tarkov';
export interface StorylineLinkEntry {
  id: string;
  name: string;
}
export interface StorylineChapterView {
  id: string;
  name: string;
  normalizedName: string;
  order: number;
  autoStart: boolean;
  complete: boolean;
  wikiLink: string;
  description?: string | null;
  notes?: string | null;
  rewards?: StoryRewards | null;
  requirements: StorylineLinkEntry[];
  mapUnlocks: StorylineLinkEntry[];
  traderUnlocks: StorylineLinkEntry[];
  objectives: StoryObjective[];
  objectiveMap: Record<string, StoryObjective>;
  /**
   * Ending branches the overlay declares for the chapter, or `null` when the overlay omits the
   * field. An empty declared list is authoritative: it means the chapter branches into nothing.
   */
  declaredEndings: StoryChapterEnding[] | null;
  mutuallyExclusiveQuestPairs: Array<[string, string]>;
  /** The overlay resolved only part of this chapter from its pinned client capture. */
  coveragePartial: boolean;
  /** Completed objective marks whose IDs the current chapter data no longer defines. */
  staleObjectiveIds: string[];
}
export interface StorylineRequirementView {
  id: string;
  label: string;
}
export interface StorylineObjectiveRouteView {
  id: string;
  label: string;
  complete: boolean;
}
export interface StorylineObjectiveUnlockView {
  estimated: boolean;
  id: string;
  label: string;
  note?: string;
  type: 'map' | 'reward' | 'trader';
}
export interface StorylineRouteChoiceGroup {
  chosenObjectiveId: string | null;
  id: string;
  objectives: StorylineObjectiveProgress[];
}
export interface StorylineObjectiveProgress extends Omit<StoryObjective, 'unlocks'> {
  complete: boolean;
  hasEstimatedUnlocks: boolean;
  unlocks: StorylineObjectiveUnlockView[];
  routeAlternatives: StorylineObjectiveRouteView[];
  routeBlockingAlternatives: StorylineObjectiveRouteView[];
  routeState: 'open' | 'chosen' | 'blocked';
}
export interface StorylineEndingView {
  id: string;
  label: string;
  objectiveId: string;
  objectiveLabel: string;
  routeBlockingAlternatives: StorylineObjectiveRouteView[];
  routeChoiceIndex: number | null;
  routeState: StorylineObjectiveProgress['routeState'];
  /** Client `systemName`, present when the ending comes from the overlay's declared branch set. */
  systemName?: string;
  objectiveCompleted?: number;
  objectiveTotal?: number;
  /** The pinned overlay capture holds no objective-level evidence for this branch yet. */
  evidencePending?: boolean;
}
export interface StorylineQuestRouteBranchView {
  id: string;
  label: string;
  /** Every objective this chapter publishes for the route is marked complete. */
  knownStepsComplete: boolean;
  completedCount: number;
  totalCount: number;
  /** The chapter publishes no objective for this route, so there is nothing to track yet. */
  evidencePending: boolean;
}
export interface StorylineQuestRouteChoiceView {
  id: string;
  branches: StorylineQuestRouteBranchView[];
  /**
   * The chapter's objective list is a projection of the overlay capture, so finishing every known
   * step of a route is not proof the route itself is finished.
   */
  coveragePartial: boolean;
  /** The route whose completion is proven, which partial coverage can never establish. */
  chosenBranchId: string | null;
  /** More than one route reads as finished, which the game does not allow. */
  conflicting: boolean;
}
export interface StorylineNormalizedChapterView extends Omit<
  StorylineChapterView,
  'objectives' | 'requirements'
> {
  endings: StorylineEndingView[];
  mainObjectiveCompleted: number;
  mainObjectiveTotal: number;
  mainObjectives: StorylineObjectiveProgress[];
  mainLinearObjectives: StorylineObjectiveProgress[];
  mainRouteChoices: StorylineRouteChoiceGroup[];
  chapterUnlocks: StorylineObjectiveUnlockView[];
  objectives: StorylineObjectiveProgress[];
  optionalObjectives: StorylineObjectiveProgress[];
  optionalLinearObjectives: StorylineObjectiveProgress[];
  optionalRouteChoices: StorylineRouteChoiceGroup[];
  /** Mutually exclusive sub-quest routes; completing one rules the others out. */
  questRouteChoices: StorylineQuestRouteChoiceView[];
  requirements: StorylineRequirementView[];
}
interface UseStorylineChaptersOptions {
  chapters?: () => StoryChapter[];
  isChapterComplete?: (chapterId: string) => boolean;
  isObjectiveComplete?: (chapterId: string, objectiveId: string) => boolean;
  /**
   * Objective IDs the viewer has marked complete in a chapter, used to report marks stranded by an
   * upstream re-key. Left empty by default so a view rendering someone else's profile never reports
   * the viewer's data, and restricted to completed marks so a cleared mark is not reported as lost.
   */
  completedObjectiveIds?: (chapterId: string) => readonly string[];
}
const normalizeChapterRequirements = (
  chapter: StorylineChapterView
): StorylineRequirementView[] => {
  const rawRequirements = chapter.requirements as Array<
    string | { description?: string; id?: string; name?: string }
  >;
  return rawRequirements
    .map((rawRequirement, index) => {
      if (typeof rawRequirement === 'string') {
        const label = rawRequirement.trim();
        if (!label) {
          return null;
        }
        return {
          id: `${chapter.id}-requirement-${index}`,
          label,
        };
      }
      const label = rawRequirement.name?.trim() || rawRequirement.description?.trim() || '';
      // A missing translation must not remove a known prerequisite from progression.
      if (!label && !rawRequirement.id?.trim()) return null;
      return {
        id: rawRequirement.id?.trim() || `${chapter.id}-requirement-${index}`,
        label,
      };
    })
    .filter((requirement): requirement is StorylineRequirementView => Boolean(requirement));
};
const parseChapterRewards = (
  chapter: StorylineChapterView
): Array<Omit<StorylineObjectiveUnlockView, 'estimated'>> => {
  const rewardDescription = chapter.rewards?.description?.trim();
  if (!rewardDescription) {
    return [];
  }
  const rewardLines = rewardDescription
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const lines = rewardLines.length > 1 ? rewardLines : [rewardDescription];
  return lines.map((line, index) => ({
    id: `${chapter.id}-reward-${index + 1}`,
    label: line,
    type: 'reward',
  }));
};
const unlockKey = (unlock: Pick<StorylineObjectiveUnlockView, 'type' | 'id'>): string =>
  `${unlock.type}:${unlock.id}`;
const chapterUnlockId = (chapter: StorylineChapterView, unlock: StoryObjectiveUnlock) => {
  const references: Partial<Record<StoryObjectiveUnlock['type'], StorylineLinkEntry[]>> = {
    map: chapter.mapUnlocks,
    trader: chapter.traderUnlocks,
  };
  return references[unlock.type]?.find(
    (reference) =>
      typeof reference.name === 'string' && reference.name.trim() === unlock.name.trim()
  )?.id;
};
const objectiveUnlockId = (
  chapter: StorylineChapterView,
  objectiveId: string,
  unlock: StoryObjectiveUnlock,
  index: number
): string => unlock.id ?? chapterUnlockId(chapter, unlock) ?? `${objectiveId}-unlock-${index + 1}`;
const objectiveUnlockView = (
  chapter: StorylineChapterView,
  objectiveId: string,
  unlock: StoryObjectiveUnlock,
  index: number
): StorylineObjectiveUnlockView => ({
  estimated: false,
  id: objectiveUnlockId(chapter, objectiveId, unlock, index),
  label: unlock.name,
  note: unlock.note,
  type: unlock.type === 'map' || unlock.type === 'trader' ? unlock.type : 'reward',
});
const remainingChapterUnlocks = (
  chapter: StorylineChapterView,
  objectives: StorylineObjectiveProgress[]
): StorylineObjectiveUnlockView[] => {
  const placedKeys = new Set(objectives.flatMap((objective) => objective.unlocks.map(unlockKey)));
  const chapterUnlocks: Array<Omit<StorylineObjectiveUnlockView, 'estimated'>> = [
    ...chapter.mapUnlocks.map((map) => ({ id: map.id, label: map.name, type: 'map' as const })),
    ...chapter.traderUnlocks.map((trader) => ({
      id: trader.id,
      label: trader.name,
      type: 'trader' as const,
    })),
    ...parseChapterRewards(chapter),
  ];
  return chapterUnlocks
    .filter((unlock) => !placedKeys.has(unlockKey(unlock)))
    .map((unlock) => ({ ...unlock, estimated: false }));
};
type RouteObjectiveIndex = Map<string, StorylineObjectiveProgress>;
const compareRouteObjectives = (
  left: StorylineObjectiveProgress,
  right: StorylineObjectiveProgress
): number => {
  if (left.order !== right.order) return left.order - right.order;
  return left.id.localeCompare(right.id);
};
/** Linked ids still to walk from `objective`: listed objectives outside the component so far. */
const routeLinksToVisit = (
  objective: StorylineObjectiveProgress | undefined,
  objectiveById: RouteObjectiveIndex,
  componentIds: Set<string>
): string[] =>
  (objective?.mutuallyExclusiveWith ?? []).filter(
    (nextId) => objectiveById.has(nextId) && !componentIds.has(nextId)
  );
/** Ids reachable from `startId` by following route links one way, in walk order. */
const collectRouteComponent = (
  startId: string,
  objectiveById: RouteObjectiveIndex
): Set<string> => {
  const stack = [startId];
  const componentIds = new Set<string>();
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (componentIds.has(currentId)) continue;
    componentIds.add(currentId);
    stack.push(...routeLinksToVisit(objectiveById.get(currentId), objectiveById, componentIds));
  }
  return componentIds;
};
/** A choice between two or more objectives in display order; `null` for a lone objective. */
const routeChoiceGroup = (
  componentIds: Set<string>,
  objectiveById: RouteObjectiveIndex
): StorylineRouteChoiceGroup | null => {
  const objectives = Array.from(componentIds)
    .map((objectiveId) => objectiveById.get(objectiveId))
    .filter((value): value is StorylineObjectiveProgress => Boolean(value))
    .sort(compareRouteObjectives);
  if (objectives.length < 2) return null;
  return {
    chosenObjectiveId: objectives.find((objective) => objective.complete)?.id ?? null,
    id: `${objectives[0]!.id}-route-choice`,
    objectives,
  };
};
const startsRouteComponent = (
  objective: StorylineObjectiveProgress,
  visited: Set<string>
): boolean => !visited.has(objective.id) && (objective.mutuallyExclusiveWith ?? []).length > 0;
/** Walks each linked objective not yet visited and keeps the components that form a choice. */
const collectRouteChoiceGroups = (
  objectives: StorylineObjectiveProgress[],
  objectiveById: RouteObjectiveIndex
): StorylineRouteChoiceGroup[] => {
  const visited = new Set<string>();
  const groups: StorylineRouteChoiceGroup[] = [];
  for (const objective of objectives) {
    if (!startsRouteComponent(objective, visited)) continue;
    const componentIds = collectRouteComponent(objective.id, objectiveById);
    componentIds.forEach((objectiveId) => visited.add(objectiveId));
    const group = routeChoiceGroup(componentIds, objectiveById);
    if (group) groups.push(group);
  }
  return groups;
};
const routeChoiceOrder = (group: StorylineRouteChoiceGroup): number =>
  Math.min(...group.objectives.map((objective) => objective.order));
const compareRouteChoiceGroups = (
  left: StorylineRouteChoiceGroup,
  right: StorylineRouteChoiceGroup
): number => {
  const leftOrder = routeChoiceOrder(left);
  const rightOrder = routeChoiceOrder(right);
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  return left.id.localeCompare(right.id);
};
/** Splits objectives into linear steps and groups of mutually exclusive route choices. */
export const buildRouteChoiceGroups = (
  objectives: StorylineObjectiveProgress[]
): {
  linearObjectives: StorylineObjectiveProgress[];
  routeChoiceGroups: StorylineRouteChoiceGroup[];
} => {
  const objectiveById: RouteObjectiveIndex = new Map(
    objectives.map((objective) => [objective.id, objective])
  );
  const routeChoiceGroups = collectRouteChoiceGroups(objectives, objectiveById).sort(
    compareRouteChoiceGroups
  );
  const groupedObjectiveIds = new Set(
    routeChoiceGroups.flatMap((group) => group.objectives.map((objective) => objective.id))
  );
  const linearObjectives = objectives.filter((objective) => !groupedObjectiveIds.has(objective.id));
  return {
    linearObjectives,
    routeChoiceGroups,
  };
};
const extractEndingName = (value?: string | null): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return null;
  }
  const explicitMatch = normalized.match(/^([^:;-]+?)\s+ending\b(?:\s*[:;-].*)?$/i);
  const endingName = explicitMatch?.[1]?.trim();
  if (!endingName) {
    return null;
  }
  if (/\bleads?\s+to\b/i.test(endingName)) {
    return null;
  }
  return endingName;
};
const formatEndingLabel = (name: string): string => {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Ending';
  }
  if (/\bending\b/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} Ending`;
};
const buildStoryEndings = (
  objectives: StorylineObjectiveProgress[],
  routeChoices: StorylineRouteChoiceGroup[]
): StorylineEndingView[] => {
  if (!objectives.length || !routeChoices.length) {
    return [];
  }
  const routeChoiceIndexByObjectiveId = new Map<string, number>();
  routeChoices.forEach((routeChoice, routeChoiceIndex) => {
    routeChoice.objectives.forEach((objective) => {
      routeChoiceIndexByObjectiveId.set(objective.id, routeChoiceIndex + 1);
    });
  });
  const endings = objectives.flatMap((objective) => {
    const endingName =
      extractEndingName(objective.notes) ?? extractEndingName(objective.description);
    if (!endingName) {
      return [];
    }
    if (!routeChoiceIndexByObjectiveId.has(objective.id)) {
      return [];
    }
    if (objective.routeAlternatives.length === 0) {
      return [];
    }
    return [
      {
        id: `${objective.id}-ending`,
        label: formatEndingLabel(endingName),
        objectiveId: objective.id,
        objectiveLabel: objective.description,
        routeBlockingAlternatives: objective.routeBlockingAlternatives,
        routeChoiceIndex: routeChoiceIndexByObjectiveId.get(objective.id) ?? null,
        routeState: objective.routeState,
      },
    ];
  });
  return endings;
};
/**
 * Declared endings as the overlay published them, or `null` when the field is absent. Members are
 * shape-checked because the overlay is fetched at runtime: a malformed entry is dropped rather than
 * allowed to throw while rendering the chapter.
 */
const declaredChapterEndings = (endings: unknown): StoryChapterEnding[] | null => {
  if (!Array.isArray(endings)) {
    return null;
  }
  return endings.filter((ending): ending is StoryChapterEnding => {
    const candidate = ending as Partial<StoryChapterEnding> | null;
    return (
      typeof candidate?.id === 'string' &&
      typeof candidate.systemName === 'string' &&
      typeof candidate.resolvedInReference === 'boolean'
    );
  });
};
const humanizeEndingName = (systemName: string): string =>
  systemName.replace(/([a-z\d])([A-Z])/g, '$1 $2').trim() || systemName;
const declaredEndingState = (
  ending: StoryChapterEnding,
  objectiveTotal: number,
  objectiveCompleted: number
): StorylineObjectiveProgress['routeState'] => {
  // An unresolved gate sub-quest cannot prove the branch is finished, however many of its known
  // objectives are ticked, so such a branch stays open rather than reading as the chosen ending.
  if (!ending.resolvedInReference) {
    return 'open';
  }
  return objectiveTotal > 0 && objectiveCompleted === objectiveTotal ? 'chosen' : 'open';
};
const declaredObjectiveTotal = (ending: StoryChapterEnding, taggedCount: number): number =>
  Number.isFinite(ending.objectiveCount) && ending.objectiveCount >= taggedCount
    ? ending.objectiveCount
    : taggedCount;
/**
 * Endings the overlay declares at chapter level. Branch exclusivity is not inferred here: the
 * overlay proves it only through `mutuallyExclusiveQuestPairs`, so an unchosen branch stays open
 * rather than being rendered as blocked.
 */
const buildDeclaredEndings = (
  declaredEndings: StoryChapterEnding[],
  objectives: StorylineObjectiveProgress[]
): StorylineEndingView[] =>
  declaredEndings.map((ending) => {
    const endingObjectives = objectives.filter((objective) => objective.endingId === ending.id);
    const objectiveCompleted = endingObjectives.filter((objective) => objective.complete).length;
    const objectiveTotal = declaredObjectiveTotal(ending, endingObjectives.length);
    return {
      evidencePending: !ending.resolvedInReference || objectiveTotal === 0,
      id: ending.id,
      label: humanizeEndingName(ending.systemName),
      objectiveCompleted,
      objectiveId: '',
      objectiveLabel: '',
      objectiveTotal,
      routeBlockingAlternatives: [],
      routeChoiceIndex: null,
      routeState: declaredEndingState(ending, objectiveTotal, objectiveCompleted),
      systemName: ending.systemName,
    };
  });
/**
 * One side of a declared exclusive pair.
 *
 * A route the chapter publishes no objective for still appears: the pair is declared data, and
 * hiding half of it would present the remaining route as unopposed. Such a branch reports pending
 * evidence instead of progress.
 */
const buildQuestRouteBranch = (
  questId: string,
  objectives: StorylineObjectiveProgress[]
): StorylineQuestRouteBranchView => {
  const questObjectives = objectives.filter((objective) => objective.sourceQuestId === questId);
  const completedCount = questObjectives.filter((objective) => objective.complete).length;
  return {
    completedCount,
    evidencePending: questObjectives.length === 0,
    id: questId,
    knownStepsComplete: questObjectives.length > 0 && completedCount === questObjectives.length,
    label: questObjectives[0]?.description ?? questId,
    totalCount: questObjectives.length,
  };
};
/**
 * Which route is proven finished. Partial coverage proves nothing: the published objective list is a
 * projection of the overlay's capture, so finishing every known step leaves unknown steps possible.
 */
const soleCompleteBranch = (
  branches: StorylineQuestRouteBranchView[]
): StorylineQuestRouteBranchView | null => {
  const complete = branches.filter((branch) => branch.knownStepsComplete);
  return complete.length === 1 ? (complete[0] ?? null) : null;
};
const chosenQuestRoute = (
  branches: StorylineQuestRouteBranchView[],
  coveragePartial: boolean
): string | null => {
  if (coveragePartial) return null;
  return soleCompleteBranch(branches)?.id ?? null;
};
const buildQuestRouteChoice = (
  chapter: StorylineChapterView,
  objectives: StorylineObjectiveProgress[],
  questIds: readonly [string, string]
): StorylineQuestRouteChoiceView => {
  const branches = questIds.map((questId) => buildQuestRouteBranch(questId, objectives));
  return {
    branches,
    chosenBranchId: chosenQuestRoute(branches, chapter.coveragePartial),
    // A conflict is a claim about finished routes, which partial coverage cannot support: unknown
    // steps may remain on both sides, and progress on both is legal.
    conflicting:
      !chapter.coveragePartial && branches.filter((branch) => branch.knownStepsComplete).length > 1,
    coveragePartial: chapter.coveragePartial,
    id: `${chapter.id}-quest-route-${questIds.join('-')}`,
  };
};
/**
 * Mutually exclusive sub-quest routes, presented as chapter-level alternatives. One entry per pair
 * the overlay declares: two pairs sharing a quest do not make their other members exclusive.
 * Objectives stay individually checkable because the overlay allows partial progress on both routes.
 */
const buildQuestRouteChoices = (
  chapter: StorylineChapterView,
  objectives: StorylineObjectiveProgress[]
): StorylineQuestRouteChoiceView[] =>
  storyExclusiveQuestPairs(chapter.mutuallyExclusiveQuestPairs).map((questIds) =>
    buildQuestRouteChoice(chapter, objectives, questIds)
  );
export function useStorylineChapters(options: UseStorylineChaptersOptions = {}): {
  chapters: ComputedRef<StorylineChapterView[]>;
  normalizedChapters: ComputedRef<StorylineNormalizedChapterView[]>;
} {
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const isChapterComplete = options.isChapterComplete ?? tarkovStore.isStoryChapterComplete;
  const isObjectiveComplete = options.isObjectiveComplete ?? tarkovStore.isStoryObjectiveComplete;
  const completedObjectiveIds = options.completedObjectiveIds ?? (() => []);
  const chapters = computed<StorylineChapterView[]>(() => {
    const catalog =
      options.chapters?.() ??
      storyCatalogForMode(
        metadataStore.storyChapters ?? [],
        metadataStore.storyChaptersGameMode,
        tarkovStore.getCurrentGameMode?.() ?? GAME_MODES.PVP
      );
    return catalog.map((chapter) => {
      const objectiveMap = normalizeStoryObjectives(chapter.objectives);
      return {
        id: chapter.id,
        name: chapter.name || chapter.id,
        normalizedName: chapter.normalizedName,
        order: chapter.order,
        autoStart: chapter.autoStart ?? false,
        complete: isChapterComplete(chapter.id),
        wikiLink: chapter.wikiLink,
        description: chapter.description,
        notes: chapter.notes,
        rewards: chapter.rewards,
        requirements: chapter.chapterRequirements ?? [],
        mapUnlocks: chapter.mapUnlocks ?? [],
        traderUnlocks: chapter.traderUnlocks ?? [],
        objectives: orderedStoryObjectives(objectiveMap),
        objectiveMap,
        declaredEndings: declaredChapterEndings(chapter.endings),
        mutuallyExclusiveQuestPairs: chapter.mutuallyExclusiveQuestPairs ?? [],
        coveragePartial: chapter.referenceCoverage?.partial === true,
        staleObjectiveIds: unknownStoryObjectiveIds(
          objectiveMap,
          completedObjectiveIds(chapter.id)
        ),
      };
    });
  });
  const normalizedChapters = computed<StorylineNormalizedChapterView[]>(() => {
    return chapters.value.map((chapter) => {
      const objectiveProgress = chapter.objectives.map((objective) => ({
        ...objective,
        complete: isEffectiveStoryObjectiveComplete(
          objective,
          isObjectiveComplete(chapter.id, objective.id)
        ),
      }));
      const objectiveCompleteMap = new Map(
        objectiveProgress.map((objective) => [objective.id, objective.complete])
      );
      const baseObjectives: StorylineObjectiveProgress[] = objectiveProgress.map((objective) => {
        const routeAlternatives: StorylineObjectiveRouteView[] = (
          objective.mutuallyExclusiveWith ?? []
        )
          .map((linkedId) => {
            const linkedObjective = Object.hasOwn(chapter.objectiveMap, linkedId)
              ? chapter.objectiveMap[linkedId]
              : undefined;
            if (!linkedObjective) {
              return null;
            }
            return {
              id: linkedId,
              label: linkedObjective.description,
              complete: objectiveCompleteMap.get(linkedId) === true,
            };
          })
          .filter((linkedObjective): linkedObjective is StorylineObjectiveRouteView =>
            Boolean(linkedObjective)
          );
        const routeBlockingAlternatives = routeAlternatives.filter(
          (linkedObjective) => linkedObjective.complete
        );
        const routeState: StorylineObjectiveProgress['routeState'] = objective.complete
          ? 'chosen'
          : routeBlockingAlternatives.length > 0
            ? 'blocked'
            : 'open';
        return {
          ...objective,
          hasEstimatedUnlocks: false,
          unlocks: (objective.unlocks ?? []).map((unlock, index) =>
            objectiveUnlockView(chapter, objective.id, unlock, index)
          ),
          routeAlternatives,
          routeBlockingAlternatives,
          routeState,
        };
      });
      const objectives = baseObjectives;
      const chapterUnlocks = remainingChapterUnlocks(chapter, objectives);
      const mainObjectives = objectives.filter((objective) => objective.type === 'main');
      const optionalObjectives = objectives.filter((objective) => objective.type === 'optional');
      const { linearObjectives: mainLinearObjectives, routeChoiceGroups: mainRouteChoices } =
        buildRouteChoiceGroups(mainObjectives);
      const {
        linearObjectives: optionalLinearObjectives,
        routeChoiceGroups: optionalRouteChoices,
      } = buildRouteChoiceGroups(optionalObjectives);
      const endings = chapter.declaredEndings
        ? buildDeclaredEndings(chapter.declaredEndings, objectives)
        : buildStoryEndings(objectives, [...mainRouteChoices, ...optionalRouteChoices]);
      return {
        ...chapter,
        endings,
        mainObjectiveCompleted: mainObjectives.filter((objective) => objective.complete).length,
        mainObjectiveTotal: mainObjectives.length,
        mainLinearObjectives,
        mainObjectives,
        mainRouteChoices,
        chapterUnlocks,
        objectives,
        optionalLinearObjectives,
        optionalObjectives,
        optionalRouteChoices,
        questRouteChoices: buildQuestRouteChoices(chapter, objectives),
        requirements: normalizeChapterRequirements(chapter),
      };
    });
  });
  return {
    chapters,
    normalizedChapters,
  };
}
