import { isAutomaticStoryObjective } from '@/utils/storylineCompletion';
import { validStoryUnlock } from '@/utils/storylineUnlocks';
import type { StoryChapter, StoryObjective, StoryObjectiveUnlock } from '@/types/tarkov';
type StoryObjectiveInput = StoryChapter['objectives'] | StoryObjective[] | null | undefined;
type StoryObjectiveLike = Partial<StoryObjective> & { id?: string };
type StoryQuestPairs = NonNullable<StoryChapter['mutuallyExclusiveQuestPairs']>;
const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
const optionalText = (value: unknown): string | undefined =>
  isNonEmptyString(value) ? value : undefined;
const normalizeVisibilityConditionIds = (
  ids: StoryObjectiveLike['visibilityConditionIds']
): string[] | undefined =>
  Array.isArray(ids) && ids.every((id) => typeof id === 'string' && id.trim())
    ? [...new Set(ids.map((id) => id.trim()))]
    : undefined;
const normalizePossibleLocations = (
  locations: StoryObjectiveLike['possibleLocations']
): StoryObjective['possibleLocations'] => {
  if (!Array.isArray(locations)) return undefined;
  const validLocations = locations.flatMap((location) => {
    const rawId = location?.map?.id;
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id || !Array.isArray(location.positions)) return [];
    const positions = location.positions.flatMap((position) =>
      position && [position.x, position.y, position.z].every(Number.isFinite)
        ? [{ x: position.x, y: position.y, z: position.z }]
        : []
    );
    return positions.length ? [{ map: { id }, positions }] : [];
  });
  return validLocations.length ? validLocations : undefined;
};
const normalizeUnlocks = (
  value: StoryObjectiveLike['unlocks']
): StoryObjectiveUnlock[] | undefined =>
  Array.isArray(value)
    ? value.filter(validStoryUnlock).map((unlock) => ({ ...unlock }))
    : undefined;
const compareIds = (left: string, right: string): number => left.localeCompare(right);
const normalizeObjectiveType = (type: StoryObjectiveLike['type']): StoryObjective['type'] => {
  return type === 'optional' ? 'optional' : 'main';
};
const normalizeObjectiveOrder = (order: StoryObjectiveLike['order'], fallback: number): number => {
  return typeof order === 'number' && Number.isFinite(order) && order > 0 ? order : fallback;
};
const normalizeMutualList = (objectiveId: string, objective: StoryObjectiveLike): string[] => {
  const provided = Array.isArray(objective.mutuallyExclusiveWith)
    ? objective.mutuallyExclusiveWith
    : [];
  return Array.from(
    new Set(
      provided.filter(
        (linkedId): linkedId is string => isNonEmptyString(linkedId) && linkedId !== objectiveId
      )
    )
  ).sort(compareIds);
};
const normalizeObjectiveEntries = (
  objectives: StoryObjectiveInput
): Array<{ key: string; objective: StoryObjectiveLike; index: number }> => {
  if (!objectives) {
    return [];
  }
  if (Array.isArray(objectives)) {
    return objectives.map((objective, index) => ({
      key: objective?.id ?? `objective-${index + 1}`,
      objective: objective ?? {},
      index,
    }));
  }
  return Object.entries(objectives).map(([key, objective], index) => ({
    key,
    objective: objective ?? {},
    index,
  }));
};
/** Parent links group presentation only; completion and route rules remain independent. */
export const isStoryObjectiveParent = (
  objective: Pick<StoryObjective, 'id' | 'type' | 'sourceQuestId'>,
  parent: Pick<StoryObjective, 'id' | 'type' | 'sourceQuestId'> | undefined
): boolean => {
  if (!parent || objective.id === parent.id) return false;
  return [
    objective.type === 'optional',
    parent.type === 'main',
    Boolean(objective.sourceQuestId?.trim()),
    objective.sourceQuestId === parent.sourceQuestId,
  ].every(Boolean);
};
const normalizeObjectiveParents = (objectives: Record<string, StoryObjective>): void => {
  for (const objective of Object.values(objectives)) {
    const parent = objectives[objective.parentObjectiveId ?? ''];
    if (!isStoryObjectiveParent(objective, parent)) delete objective.parentObjectiveId;
  }
};
const normalizeStoryMapData = (objective: StoryObjectiveLike) => {
  const visibilityConditionIds = normalizeVisibilityConditionIds(objective.visibilityConditionIds);
  return {
    visibilityConditionIds:
      objective.visibilityConditionIds === undefined ? undefined : (visibilityConditionIds ?? null),
    possibleLocations:
      objective.visibilityConditionIds === undefined || visibilityConditionIds
        ? normalizePossibleLocations(objective.possibleLocations)
        : undefined,
  };
};
export const normalizeStoryObjectives = (
  objectives: StoryObjectiveInput
): Record<string, StoryObjective> => {
  const objectiveMap: Record<string, StoryObjective> = {};
  for (const entry of normalizeObjectiveEntries(objectives)) {
    const objectiveId = entry.objective.id ?? entry.key;
    if (!objectiveId) {
      continue;
    }
    objectiveMap[objectiveId] = {
      completionPolicy: entry.objective.completionPolicy === 'tutorial' ? 'tutorial' : undefined,
      description:
        typeof entry.objective.description === 'string' && entry.objective.description.length > 0
          ? entry.objective.description
          : objectiveId,
      endingId: optionalText(entry.objective.endingId),
      id: objectiveId,
      mutuallyExclusiveWith: normalizeMutualList(objectiveId, entry.objective),
      notes:
        typeof entry.objective.notes === 'string' || entry.objective.notes === null
          ? entry.objective.notes
          : undefined,
      order: normalizeObjectiveOrder(entry.objective.order, entry.index + 1),
      parentObjectiveId: optionalText(entry.objective.parentObjectiveId),
      ...normalizeStoryMapData(entry.objective),
      sourceQuestId: optionalText(entry.objective.sourceQuestId),
      type: normalizeObjectiveType(entry.objective.type),
      unlocks: normalizeUnlocks(entry.objective.unlocks),
    };
  }
  normalizeObjectiveParents(objectiveMap);
  for (const objective of Object.values(objectiveMap)) {
    const linkedIds = objective.mutuallyExclusiveWith ?? [];
    for (const linkedId of linkedIds) {
      const linkedObjective = objectiveMap[linkedId];
      if (!linkedObjective) {
        continue;
      }
      const mergedLinkedIds = new Set(linkedObjective.mutuallyExclusiveWith ?? []);
      mergedLinkedIds.add(objective.id);
      linkedObjective.mutuallyExclusiveWith = Array.from(mergedLinkedIds)
        .filter((id) => id !== linkedObjective.id)
        .sort(compareIds);
    }
    if ((objective.mutuallyExclusiveWith?.length ?? 0) === 0) {
      objective.mutuallyExclusiveWith = undefined;
    }
  }
  return objectiveMap;
};
export const orderedStoryObjectives = (objectives: StoryObjectiveInput): StoryObjective[] => {
  return Object.values(normalizeStoryObjectives(objectives)).sort((a, b) => {
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.id.localeCompare(b.id);
  });
};
const isDistinctIdPair = (pair: readonly unknown[]): boolean =>
  isNonEmptyString(pair[0]) && isNonEmptyString(pair[1]) && pair[0] !== pair[1];
const isQuestPair = (pair: unknown): pair is [string, string] =>
  Array.isArray(pair) && pair.length === 2 && isDistinctIdPair(pair);
const normalizedQuestPairs = (pairs?: StoryQuestPairs): Array<[string, string]> =>
  (pairs ?? []).filter(isQuestPair);
/**
 * Sub-quest IDs the overlay declares mutually exclusive for a chapter. Completing every objective
 * of one such quest rules the paired quest out, but partial progress on both stays legal, so these
 * IDs gate bulk completion only — never an individual objective toggle.
 */
const storyExclusiveQuestIds = (pairs?: StoryQuestPairs): Set<string> => {
  const questIds = new Set<string>();
  for (const [questId, otherQuestId] of normalizedQuestPairs(pairs)) {
    questIds.add(questId);
    questIds.add(otherQuestId);
  }
  return questIds;
};
/**
 * The chapter's declared exclusive sub-quest pairs, deduplicated and ordered. Pairs are kept as
 * pairs on purpose: two pairs sharing a quest do not make their other members exclusive, so they
 * must not be merged into one group.
 */
export const storyExclusiveQuestPairs = (pairs?: StoryQuestPairs): Array<[string, string]> => {
  const seen = new Set<string>();
  const unique: Array<[string, string]> = [];
  for (const pair of normalizedQuestPairs(pairs)) {
    const ordered: [string, string] = [...pair].sort(compareIds) as [string, string];
    const key = ordered.join('|');
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(ordered);
  }
  return unique.sort((left, right) => compareIds(left.join('|'), right.join('|')));
};
const belongsToExclusiveQuest = (
  objective: StoryObjective,
  exclusiveQuestIds: ReadonlySet<string>
): boolean =>
  isNonEmptyString(objective.sourceQuestId) && exclusiveQuestIds.has(objective.sourceQuestId);
/**
 * Objectives a chapter-level "mark complete" may set. Objectives on a mutually exclusive route are
 * excluded so bulk completion never records both sides of a branch the player has to choose between.
 */
export const getAutoCompletableObjectiveIds = (
  objectives: StoryObjectiveInput,
  mutuallyExclusiveQuestPairs?: StoryQuestPairs
): string[] => {
  const exclusiveQuestIds = storyExclusiveQuestIds(mutuallyExclusiveQuestPairs);
  return orderedStoryObjectives(objectives)
    .filter(
      (objective) =>
        !isAutomaticStoryObjective(objective) &&
        !objective.mutuallyExclusiveWith?.length &&
        !belongsToExclusiveQuest(objective, exclusiveQuestIds)
    )
    .map((objective) => objective.id);
};
/**
 * Persisted objective IDs the current chapter data no longer defines. Upstream re-keys curated
 * objectives to real client IDs on occasion (overlay v1.93 replaced all of The Ticket's), which
 * leaves saved marks stranded rather than failing loudly; surfacing the count keeps that visible.
 */
export const unknownStoryObjectiveIds = (
  objectives: StoryObjectiveInput,
  storedObjectiveIds: Iterable<string>
): string[] => {
  const known = normalizeStoryObjectives(objectives);
  return Array.from(new Set(storedObjectiveIds))
    .filter((objectiveId) => isNonEmptyString(objectiveId) && !Object.hasOwn(known, objectiveId))
    .sort(compareIds);
};
export interface ToggleStoryChapterWithLinearObjectivesOptions {
  chapterId: string;
  isChapterComplete: boolean;
  objectives?: Exclude<StoryObjectiveInput, undefined>;
  mutuallyExclusiveQuestPairs?: StoryQuestPairs;
  isObjectiveComplete: (objectiveId: string) => boolean;
  setChapterComplete: (chapterId: string) => void;
  setChapterUncomplete: (chapterId: string) => void;
  setObjectiveComplete: (chapterId: string, objectiveId: string) => void;
  setObjectiveUncomplete: (chapterId: string, objectiveId: string) => void;
}
export const toggleStoryChapterWithLinearObjectives = (
  options: ToggleStoryChapterWithLinearObjectivesOptions
): void => {
  const objectiveIds = getAutoCompletableObjectiveIds(
    options.objectives,
    options.mutuallyExclusiveQuestPairs
  );
  if (options.isChapterComplete) {
    options.setChapterUncomplete(options.chapterId);
    for (const objectiveId of objectiveIds) {
      if (options.isObjectiveComplete(objectiveId)) {
        options.setObjectiveUncomplete(options.chapterId, objectiveId);
      }
    }
    return;
  }
  options.setChapterComplete(options.chapterId);
  for (const objectiveId of objectiveIds) {
    if (!options.isObjectiveComplete(objectiveId)) {
      options.setObjectiveComplete(options.chapterId, objectiveId);
    }
  }
};
export const normalizeStoryChapter = (chapter: StoryChapter): StoryChapter => {
  return {
    ...chapter,
    order: Number.isFinite(chapter.order) ? chapter.order : 0,
    objectives: normalizeStoryObjectives(chapter.objectives),
  };
};
type StoryProgressMutations = {
  setStoryChapterComplete: (chapterId: string) => void;
  setStoryChapterUncomplete: (chapterId: string) => void;
  setStoryObjectiveComplete: (chapterId: string, objectiveId: string) => void;
  setStoryObjectiveUncomplete: (chapterId: string, objectiveId: string) => void;
};
type StoryProgressChapter = Pick<
  ToggleStoryChapterWithLinearObjectivesOptions,
  'objectives' | 'mutuallyExclusiveQuestPairs'
>;
export const createStoryProgressToggles = (
  store: StoryProgressMutations,
  isComplete: (chapterId: string, objectiveId: string) => boolean
) => ({
  toggleChapter(chapterId: string, chapter: StoryProgressChapter | undefined, complete: boolean) {
    toggleStoryChapterWithLinearObjectives({
      chapterId,
      isChapterComplete: complete,
      objectives: chapter?.objectives,
      mutuallyExclusiveQuestPairs: chapter?.mutuallyExclusiveQuestPairs,
      isObjectiveComplete: (id) => isComplete(chapterId, id),
      setChapterComplete: (id) => store.setStoryChapterComplete(id),
      setChapterUncomplete: (id) => store.setStoryChapterUncomplete(id),
      setObjectiveComplete: (id, objectiveId) => store.setStoryObjectiveComplete(id, objectiveId),
      setObjectiveUncomplete: (id, objectiveId) =>
        store.setStoryObjectiveUncomplete(id, objectiveId),
    });
  },
  toggleObjective(chapterId: string, objectiveId: string, objective: StoryObjective | undefined) {
    if (isAutomaticStoryObjective(objective)) return;
    if (isComplete(chapterId, objectiveId)) {
      store.setStoryObjectiveUncomplete(chapterId, objectiveId);
      return;
    }
    if (objective?.mutuallyExclusiveWith?.some((id) => isComplete(chapterId, id))) return;
    store.setStoryObjectiveComplete(chapterId, objectiveId);
  },
});
