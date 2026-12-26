import type { StoryChapter } from '@/types/tarkov';
/**
 * Reconciles saved story objective marks with the objective IDs the overlay currently publishes.
 *
 * The overlay owns objective identity. When it replaces an ID, a saved mark stops resolving: the
 * player sees the objective as untracked while the record stays in their progress blob forever, is
 * re-uploaded on every sync, and is re-saved beside the mark they make against the new ID. This
 * module moves a mark along a recorded re-key and drops it when the objective was retired or the ID
 * can no longer exist.
 */
type StoredObjective = { complete?: boolean; count?: number; timestamp?: number };
type StoredObjectives = Record<string, StoredObjective>;
type StoredChapter = { objectives?: StoredObjectives } & Record<string, unknown>;
type StoredChapters = Record<string, StoredChapter>;
/** Client objective ID shape the story chapter schema enforces (`src/schemas/story-chapter.schema.json`). */
const CLIENT_OBJECTIVE_ID = /^[0-9a-f]{24}$/;
/**
 * Story objective IDs retired by tarkov-data-overlay v1.93, mapped to the ID that replaced them.
 *
 * That release replaced The Ticket's 44 hand-authored positional IDs with real client objective IDs
 * and states that no general mapping exists, because the old IDs encoded position rather than
 * identity. These entries are the subset the published data itself proves:
 *
 * - Six pairs whose objective text is byte-identical and occurs exactly once on each side of the
 *   change, so no other objective could be meant.
 * - `the-ticket-main-10`, which the overlay re-anchored itself: `src/overrides/modes/regular/
 *   prestige.json5` moved the prestige 4 and prestige 5 `storyObjectiveStatus` requirement from that
 *   ID to `68e2ecfeb88d405a420774f8`, annotated `Was: the-ticket-main-10`. Without this entry a
 *   player who recorded that milestone reads as ineligible to prestige.
 *
 * Deliberately absent: `the-ticket-main-2` and `-main-5` ("Talk to Mr. Kerman", five candidates in
 * the new data) and `the-ticket-opt-5` ("Talk to Lightkeeper", two candidates) are ambiguous, and
 * the other 34 retired IDs have no counterpart at all. Guessing at those would record progress the
 * player never made, so they are dropped instead.
 *
 * Boreas (tarkov-data-overlay #610) removes "Board the smuggler hovercraft on Shoreline". Its alias
 * is a judgement rather than an identical-text proof: the old mark meant the player had boarded,
 * which implies the arrival that the surviving objective counts.
 */
export const STORY_OBJECTIVE_ID_ALIASES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  'the-ticket': {
    // "Wait for Mr. Kerman to reach out"
    'the-ticket-main-3': '68e1a87e4c6b5f9e825bf3a0',
    // "Talk to Prapor"
    'the-ticket-main-4': '68d9290c4d67043271847892',
    // "Obtain the experimental signal jammer"
    'the-ticket-main-7': '67bc885febc1b9a2446146c2',
    // "Unlock the armored case"
    'the-ticket-main-9': '68e2d8d52a2449612b06ac9d',
    // "Retrieve the Ticket document from the case" -> "Obtain the \"Ticket\"" (prestige 4/5 gate)
    'the-ticket-main-10': '68e2ecfeb88d405a420774f8',
    // "Obtain the Laboratory master pass"
    'the-ticket-main-14': '67bc9970a23671dbdd023d3a',
    // "Gain access to Lightkeeper"
    'the-ticket-opt-4': '692eb8a5997e309c890d4ac1',
  },
  boreas: {
    // "Board the smuggler hovercraft on Shoreline" -> "Arrive at the icebreaker"
    '69ba8d651b499fbada0cd5ae': '69ba8dcbd7922704ff3ed3e2',
  },
};
/**
 * Client-shaped objective IDs the game removed with no equivalent, each with the objective that took
 * its place. Listed explicitly because an unknown client ID is otherwise kept. A partial chapter can
 * omit an objective that still exists, so a mark is dropped only once the replacement is published.
 */
const RETIRED_STORY_OBJECTIVE_IDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // "Bring Roubles to pay for the insertion onto the icebreaker" (tarkov-data-overlay #610). The
  // marine repair kit objectives that replace them ask for a different item, so they are no alias.
  boreas: {
    '69e7871c5088efad039bac2a': '6a8d6e17412e94fdc8d6fbc8',
    '69e7888de4ffa7159fc3ec35': '6a8d72f7290811fd686f9500',
    '69e78b09e728378a9d0f4925': '6a8d7347f014415a1b8742d7',
  },
};
export interface StoryObjectiveMigrationResult {
  objectives: StoredObjectives;
  migrated: number;
  dropped: number;
  changed: boolean;
}
export interface StoryProgressMigrationResult {
  storyChapters: StoredChapters;
  migrated: number;
  dropped: number;
  changed: boolean;
}
interface MigrationContext {
  aliases: Readonly<Record<string, string>>;
  /** The chapter's objective list is a projection, so an absent ID may still exist. */
  coveragePartial: boolean;
  published: ReadonlySet<string>;
  retired: Readonly<Record<string, string>>;
  stored: StoredObjectives;
}
type Disposition = { kind: 'keep' } | { kind: 'move'; to: string } | { kind: 'drop' };
const publishedObjectiveIds = (chapter: StoryChapter): string[] =>
  Object.keys(chapter.objectives ?? {});
/**
 * Whether the chapter's own objective IDs prove it follows the client-ID contract.
 *
 * Read from the data rather than from a version string: an overlay that still publishes curated IDs
 * must not have its saved marks dropped, and a chapter that failed to load must not either.
 */
export const publishesClientObjectiveIds = (chapter: StoryChapter): boolean => {
  const objectiveIds = publishedObjectiveIds(chapter);
  return objectiveIds.length > 0 && objectiveIds.every((id) => CLIENT_OBJECTIVE_ID.test(id));
};
/**
 * What to do with a saved ID the catalog no longer publishes but a proven re-key names.
 *
 * A successor missing from a partial chapter may still exist, so the mark waits for it instead of
 * being deleted. A complete chapter that omits the successor settles the question, and the mark is
 * dropped rather than re-synced forever. When the successor is published and already carries a mark,
 * that mark is the player's current intent and the retired record is dropped.
 */
const classifyAliasedObjective = (alias: string, context: MigrationContext): Disposition => {
  if (!context.published.has(alias)) {
    return context.coveragePartial ? { kind: 'keep' } : { kind: 'drop' };
  }
  if (Object.hasOwn(context.stored, alias)) return { kind: 'drop' };
  return { kind: 'move', to: alias };
};
const aliasFor = (objectiveId: string, context: MigrationContext): string | undefined =>
  Object.hasOwn(context.aliases, objectiveId) ? context.aliases[objectiveId] : undefined;
/** Absence alone is no proof in a partial chapter, but the published replacement is. */
const isRetired = (objectiveId: string, { published, retired }: MigrationContext): boolean =>
  Object.hasOwn(retired, objectiveId) && published.has(retired[objectiveId]!);
/** An ID nothing publishes or re-keys: gone if retired or if the contract can never accept it. */
const classifyUnknownObjective = (objectiveId: string, context: MigrationContext): Disposition => {
  if (isRetired(objectiveId, context)) return { kind: 'drop' };
  return CLIENT_OBJECTIVE_ID.test(objectiveId) ? { kind: 'keep' } : { kind: 'drop' };
};
/**
 * What to do with one saved objective ID.
 *
 * An unknown ID that still matches the client shape is kept: `referenceCoverage.partial` means the
 * published objective list is a projection of the overlay's capture, so a real objective can be
 * absent from it today and present tomorrow. Only a retired ID, or one the contract can never
 * accept, is dropped.
 */
const classifyStoredObjective = (objectiveId: string, context: MigrationContext): Disposition => {
  if (context.published.has(objectiveId)) return { kind: 'keep' };
  const alias = aliasFor(objectiveId, context);
  if (alias) return classifyAliasedObjective(alias, context);
  return classifyUnknownObjective(objectiveId, context);
};
const collectObjective = (
  result: { objectives: StoredObjectives; migrated: number; dropped: number },
  [objectiveId, record]: [string, StoredObjective],
  context: MigrationContext
): void => {
  const disposition = classifyStoredObjective(objectiveId, context);
  if (disposition.kind === 'move') {
    result.objectives[disposition.to] = record;
    result.migrated += 1;
    return;
  }
  if (disposition.kind === 'drop') {
    result.dropped += 1;
    return;
  }
  result.objectives[objectiveId] = record;
};
const unchangedObjectives = (objectives: StoredObjectives): StoryObjectiveMigrationResult => ({
  objectives,
  migrated: 0,
  dropped: 0,
  changed: false,
});
const withObjectiveTotals = (result: {
  objectives: StoredObjectives;
  migrated: number;
  dropped: number;
}): StoryObjectiveMigrationResult => ({
  ...result,
  changed: result.migrated > 0 || result.dropped > 0,
});
const chapterAliases = (chapterId: string): Readonly<Record<string, string>> =>
  Object.hasOwn(STORY_OBJECTIVE_ID_ALIASES, chapterId)
    ? (STORY_OBJECTIVE_ID_ALIASES[chapterId] ?? {})
    : {};
const chapterRetiredIds = (chapterId: string): Readonly<Record<string, string>> =>
  Object.hasOwn(RETIRED_STORY_OBJECTIVE_IDS, chapterId)
    ? (RETIRED_STORY_OBJECTIVE_IDS[chapterId] ?? {})
    : {};
const migrationContext = (chapter: StoryChapter, stored: StoredObjectives): MigrationContext => ({
  aliases: chapterAliases(chapter.id),
  coveragePartial: chapter.referenceCoverage?.partial === true,
  published: new Set(publishedObjectiveIds(chapter)),
  retired: chapterRetiredIds(chapter.id),
  stored,
});
const reconcileObjectives = (
  stored: StoredObjectives,
  context: MigrationContext
): StoryObjectiveMigrationResult => {
  const result = { objectives: {} as StoredObjectives, migrated: 0, dropped: 0 };
  for (const entry of Object.entries(stored)) {
    collectObjective(result, entry, context);
  }
  return withObjectiveTotals(result);
};
/** Reconcile one chapter's saved objective marks against the chapter the overlay publishes. */
export const migrateStoryChapterObjectives = (
  stored: StoredObjectives | undefined,
  chapter: StoryChapter
): StoryObjectiveMigrationResult => {
  if (!stored) return unchangedObjectives({});
  if (!publishesClientObjectiveIds(chapter)) return unchangedObjectives(stored);
  return reconcileObjectives(stored, migrationContext(chapter, stored));
};
/** A chapter's reconciliation, or nothing when it is unknown or already consistent. */
const changedChapterObjectives = (
  chapterProgress: StoredChapter | undefined,
  chapter: StoryChapter | undefined
): StoryObjectiveMigrationResult | undefined => {
  if (!chapter) return undefined;
  const result = migrateStoryChapterObjectives(chapterProgress?.objectives, chapter);
  return result.changed ? result : undefined;
};
/** The same reconciliation without a catalog: alias what is proven, drop what the schema forbids. */
const reconcileChapters = (
  stored: StoredChapters | undefined,
  reconcile: (
    chapterProgress: StoredChapter | undefined,
    chapterId: string
  ) => StoryObjectiveMigrationResult | undefined
): StoryProgressMigrationResult => {
  const storyChapters: StoredChapters = { ...(stored ?? {}) };
  const totals = { migrated: 0, dropped: 0 };
  for (const [chapterId, chapterProgress] of Object.entries(storyChapters)) {
    const result = reconcile(chapterProgress, chapterId);
    if (!result) continue;
    storyChapters[chapterId] = { ...chapterProgress, objectives: result.objectives };
    totals.migrated += result.migrated;
    totals.dropped += result.dropped;
  }
  return withProgressTotals(storyChapters, totals);
};
const withProgressTotals = (
  storyChapters: StoredChapters,
  totals: { migrated: number; dropped: number }
): StoryProgressMigrationResult => ({
  storyChapters,
  ...totals,
  changed: totals.migrated > 0 || totals.dropped > 0,
});
/**
 * Reconcile one game mode's story progress. Chapters the overlay does not publish are left alone:
 * absence there means the catalog is incomplete, not that the player's progress is stale.
 *
 * `chapters` may be the catalog loaded for a different mode, which a realtime merge for an inactive
 * mode produces. That stays sound because every decision is either mode-independent or validated
 * against a published ID: the drop rule rests on the schema's objective-ID shape, which no chapter in
 * any mode scope may publish otherwise, a retired or aliased ID is left alone while this catalog
 * publishes it, and an alias only moves onto an ID this catalog publishes.
 * A chapter the other mode scopes differently therefore loses a mark at worst, never gains one.
 */
export const migrateStoryProgress = (
  stored: StoredChapters | undefined,
  chapters: readonly StoryChapter[]
): StoryProgressMigrationResult => {
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  return reconcileChapters(stored, (chapterProgress, chapterId) =>
    changedChapterObjectives(chapterProgress, chapterById.get(chapterId))
  );
};
