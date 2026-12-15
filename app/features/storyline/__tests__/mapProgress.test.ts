import { describe, expect, it, vi } from 'vitest';
import { useStorylineChapters } from '@/composables/useStorylineChapters';
import { storyMapProgress } from '@/features/storyline/mapProgress';
import type { StoryChapter, StoryObjective } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => metadata }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => 'pvp',
  }),
}));
const metadata = { storyChapters: [] as StoryChapter[], storyChaptersGameMode: 'pvp' as GameMode };
const objective = (
  id: string,
  order: number,
  extra: Partial<StoryObjective> = {}
): StoryObjective => ({
  id,
  order,
  type: 'main',
  description: id,
  sourceQuestId: 'quest',
  ...extra,
});
const chapter = (
  id: string,
  objectives: StoryObjective[],
  extra: Partial<StoryChapter> = {}
): StoryChapter => ({
  id,
  name: id,
  normalizedName: id,
  wikiLink: '',
  order: 1,
  objectives: Object.fromEntries(objectives.map((entry) => [entry.id, entry])),
  ...extra,
});
const progress = (catalog: StoryChapter[], objectives: string[] = [], chapters: string[] = []) => {
  metadata.storyChapters = catalog;
  const { normalizedChapters } = useStorylineChapters({
    isChapterComplete: (id) => chapters.includes(id),
    isObjectiveComplete: (chapterId, id) => objectives.includes(`${chapterId}:${id}`),
  });
  return storyMapProgress(normalizedChapters.value);
};
const statuses = (entries: ReturnType<typeof progress>) =>
  Object.fromEntries(entries.map(({ objective, status }) => [objective.id, status]));
describe('storyline map progression', () => {
  it('requires same-subquest evidence and only marks the current main objective available', () => {
    const catalog = [
      chapter(
        'tour',
        [
          objective('tutorial', 1, {
            completionPolicy: 'tutorial',
            sourceQuestId: 'tutorial-quest',
          }),
          objective('talk', 2),
          objective('pickup', 3),
          objective('later', 4),
          objective('optional', 5, { type: 'optional' }),
        ],
        { autoStart: true }
      ),
    ];
    expect(statuses(progress(catalog))).toEqual({
      tutorial: 'excluded',
      talk: 'uncertain',
      pickup: 'uncertain',
      later: 'uncertain',
      optional: 'uncertain',
    });
    expect(statuses(progress(catalog, ['tour:talk']))).toEqual({
      tutorial: 'excluded',
      talk: 'completed',
      pickup: 'available',
      later: 'uncertain',
      optional: 'uncertain',
    });
  });
  it('distinguishes unknown or incomplete gates and preserves one identity across locations', () => {
    const possibleLocations = [
      {
        map: { id: 'shoreline' },
        positions: [
          { x: 1, y: 2, z: 3 },
          { x: 4, y: 5, z: 6 },
        ],
      },
    ];
    const catalog = [
      chapter('tour', []),
      chapter(
        'skies',
        [
          objective('talk', 1),
          objective('pickup', 2, { visibilityConditionIds: ['gate'], possibleLocations }),
          objective('gate', 3, { type: 'optional' }),
        ],
        { chapterRequirements: [{ id: 'tour', name: 'Tour' }] }
      ),
    ];
    expect(statuses(progress(catalog, ['skies:talk', 'skies:gate'])).pickup).toBe('locked');
    expect(statuses(progress(catalog, ['skies:talk'], ['tour'])).pickup).toBe('locked');
    const ready = progress(catalog, ['skies:talk', 'skies:gate'], ['tour']);
    expect(ready.filter(({ objective }) => objective.id === 'pickup')).toMatchObject([
      { objective: { possibleLocations, visibilityConditionIds: ['gate'] }, status: 'available' },
    ]);
    expect(statuses(progress(catalog, [], ['skies'])).pickup).toBe('completed');
    const skies = catalog[1]!;
    skies.chapterRequirements = [{ id: 'tour', name: ' ' }];
    expect(
      progress(catalog).find((row) => row.chapter.id === 'skies')?.chapter.requirements
    ).toEqual([{ id: 'tour', label: '' }]);
    expect(statuses(progress(catalog, ['skies:talk', 'skies:gate'])).pickup).toBe('locked');
    delete skies.objectives!.gate;
    expect(statuses(progress(catalog, ['skies:talk'], ['tour'])).pickup).toBe('uncertain');
  });
  it('excludes a proven route and keeps partial route evidence uncertain', () => {
    const skies = chapter(
      'skies',
      [
        objective('a', 1, { sourceQuestId: 'quest-a' }),
        objective('b1', 2, { sourceQuestId: 'quest-b' }),
        objective('b2', 3, { sourceQuestId: 'quest-b' }),
      ],
      { mutuallyExclusiveQuestPairs: [['quest-a', 'quest-b']] }
    );
    expect(statuses(progress([skies], ['skies:b1'])).b2).toBe('uncertain');
    expect(statuses(progress([skies], ['skies:a'])).b1).toBe('excluded');
    expect(statuses(progress([skies], ['skies:a'], ['skies'])).b1).toBe('excluded');
    skies.referenceCoverage = { referencedSubquests: 3, resolvedSubquests: 2, partial: true };
    expect(statuses(progress([skies], ['skies:a'])).b1).toBe('uncertain');
  });
  it('shows explicitly gated current steps and optional children in an active parallel quest', () => {
    const skies = chapter('skies', [
      objective('unrelated', 1, { sourceQuestId: 'unrelated-quest' }),
      objective('talk', 2),
      objective('pickup', 3, { visibilityConditionIds: ['talk'] }),
      objective('optional', 4, {
        type: 'optional',
        parentObjectiveId: 'pickup',
        visibilityConditionIds: ['talk'],
      }),
      objective('future', 5, { visibilityConditionIds: ['talk'] }),
      objective('crossQuest', 6, {
        sourceQuestId: 'other-quest',
        visibilityConditionIds: ['talk'],
      }),
    ]);
    expect(statuses(progress([skies], ['skies:talk']))).toEqual({
      unrelated: 'uncertain',
      talk: 'completed',
      pickup: 'available',
      optional: 'available',
      future: 'uncertain',
      crossQuest: 'uncertain',
    });
    expect(statuses(progress([skies], ['skies:talk', 'skies:pickup'])).optional).toBe('uncertain');
  });
  it('keeps malformed gates uncertain even when the quest has started', () => {
    const tour = chapter('tour', [
      objective('talk', 1),
      objective('pickup', 2, { visibilityConditionIds: ['talk', ' '] }),
    ]);
    expect(statuses(progress([tour], ['tour:talk'])).pickup).toBe('uncertain');
  });
  it('uses only a catalog loaded for the active game mode', () => {
    metadata.storyChaptersGameMode = 'pve';
    try {
      expect(progress([chapter('tour', [objective('talk', 1)])])).toEqual([]);
    } finally {
      metadata.storyChaptersGameMode = 'pvp';
    }
  });
});
