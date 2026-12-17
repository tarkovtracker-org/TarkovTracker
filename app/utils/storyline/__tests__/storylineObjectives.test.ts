import { describe, expect, it, vi } from 'vitest';
import {
  getAutoCompletableObjectiveIds,
  normalizeStoryObjectives,
  storyExclusiveQuestPairs,
  toggleStoryChapterWithLinearObjectives,
  unknownStoryObjectiveIds,
} from '@/utils/storyline/objectives';
const objectives = [
  {
    id: 'obj-1',
    order: 1,
    type: 'main' as const,
    description: 'Route A',
    mutuallyExclusiveWith: ['obj-2'],
  },
  {
    id: 'obj-2',
    order: 2,
    type: 'main' as const,
    description: 'Route B',
    mutuallyExclusiveWith: ['obj-1'],
  },
  { id: 'obj-3', order: 3, type: 'main' as const, description: 'Linear' },
  { id: 'obj-4', order: 4, type: 'optional' as const, description: 'Optional linear' },
];
const questRouteObjectives = [
  {
    id: 'obj-a1',
    order: 1,
    type: 'main' as const,
    description: 'Keep it',
    sourceQuestId: 'quest-a',
  },
  {
    id: 'obj-b1',
    order: 2,
    type: 'main' as const,
    description: 'Hand it over',
    sourceQuestId: 'quest-b',
  },
  {
    id: 'obj-c1',
    order: 3,
    type: 'main' as const,
    description: 'Linear',
    sourceQuestId: 'quest-c',
  },
];
describe('storylineObjectives', () => {
  it('preserves valid alternatives and gates through repeated normalization', () => {
    const pickup = {
      ...objectives[2]!,
      possibleLocations: [
        {
          map: { id: ' shoreline ', extra: 'not public' },
          positions: [
            { x: 1, y: 2, z: 3, extra: 'not public' },
            { x: NaN, y: 2, z: 3 },
          ],
        },
        { map: { id: ' ' }, positions: [{ x: 1, y: 2, z: 3 }] },
      ],
      visibilityConditionIds: [' first ', 'first', 'second'],
    };
    const normalized = normalizeStoryObjectives(normalizeStoryObjectives([pickup]));
    expect(normalized[pickup.id]?.possibleLocations).toEqual([
      { map: { id: 'shoreline' }, positions: [{ x: 1, y: 2, z: 3 }] },
    ]);
    expect(normalized[pickup.id]?.visibilityConditionIds).toEqual(['first', 'second']);
    const malformed = normalizeStoryObjectives([
      { ...pickup, visibilityConditionIds: ['first', ' '] },
    ])[pickup.id];
    expect(malformed?.visibilityConditionIds).toBeNull();
    expect(malformed?.possibleLocations).toBeUndefined();
  });
  it('preserves valid optional parents through array projection and cached record normalization', () => {
    const parent = { ...objectives[2]!, sourceQuestId: 'quest-a' };
    const child = {
      ...objectives[3]!,
      sourceQuestId: 'quest-a',
      parentObjectiveId: parent.id,
    };
    const normalized = normalizeStoryObjectives([child, parent]);
    expect(normalized[child.id]?.parentObjectiveId).toBe(parent.id);
    expect(normalizeStoryObjectives(normalized)[child.id]?.parentObjectiveId).toBe(parent.id);
    expect(getAutoCompletableObjectiveIds([child, parent])).toEqual([parent.id, child.id]);
    expect(child.parentObjectiveId).toBe(parent.id);
  });
  it.each([
    { label: 'missing parent', parent: {}, child: { parentObjectiveId: 'missing' } },
    { label: 'optional parent', parent: { type: 'optional' }, child: {} },
    { label: 'another source quest', parent: { sourceQuestId: 'quest-b' }, child: {} },
    {
      label: 'unknown source quest',
      parent: { sourceQuestId: undefined },
      child: { sourceQuestId: undefined },
    },
    { label: 'blank source quest', parent: { sourceQuestId: ' ' }, child: { sourceQuestId: ' ' } },
    { label: 'self reference', parent: {}, child: { parentObjectiveId: 'obj-4' } },
    { label: 'main child', parent: {}, child: { type: 'main' } },
    { label: 'non-string parent', parent: {}, child: { parentObjectiveId: 42 } },
  ])('drops a link with $label without losing either objective', ({ parent, child }) => {
    const normalized = normalizeStoryObjectives([
      { ...objectives[2]!, sourceQuestId: 'quest-a', ...parent },
      { ...objectives[3]!, sourceQuestId: 'quest-a', parentObjectiveId: 'obj-3', ...child },
    ] as Parameters<typeof normalizeStoryObjectives>[0]);
    expect(Object.keys(normalized)).toEqual(['obj-3', 'obj-4']);
    expect(normalized['obj-4']).not.toHaveProperty('parentObjectiveId');
  });
  it('returns only non-route-choice objective ids', () => {
    expect(getAutoCompletableObjectiveIds(objectives)).toEqual(['obj-3', 'obj-4']);
  });
  it('keeps source quest and ending references from the overlay', () => {
    const normalized = normalizeStoryObjectives([
      {
        id: 'obj-ending',
        order: 1,
        type: 'main',
        description: 'Reach the terminal',
        sourceQuestId: 'quest-a',
        endingId: 'ending-1',
      },
    ]);
    expect(normalized['obj-ending']).toMatchObject({
      endingId: 'ending-1',
      sourceQuestId: 'quest-a',
    });
  });
  it('preserves explicit unlock records when hydrating a cached chapter', () => {
    const unlocks = [
      { type: 'trader' as const, id: 'peacekeeper', name: 'Peacekeeper', note: 'Complete Woods' },
    ];
    const normalized = normalizeStoryObjectives([{ ...objectives[0]!, unlocks }]);
    expect(normalized['obj-1']?.unlocks).toEqual(unlocks);
    expect(normalized['obj-1']?.unlocks).not.toBe(unlocks);
  });
  it('ignores malformed cached unlocks instead of fabricating their placement', () => {
    const unlocks = [null, { type: 'invented', name: 'Shoreline' }, { type: 'trader', name: '' }];
    const normalized = normalizeStoryObjectives([
      { ...objectives[0]!, unlocks },
    ] as unknown as Parameters<typeof normalizeStoryObjectives>[0]);
    expect(normalized['obj-1']?.unlocks).toEqual([]);
  });
  it.each([
    { type: 'trader', name: ' ' },
    { type: 'trader', name: 'Peacekeeper', id: '' },
    { type: 'trader', name: 'Peacekeeper', id: ' ' },
    { type: 'trader', name: 'Peacekeeper', id: 7 },
    { type: 'trader', name: 'Peacekeeper', note: '' },
    { type: 'trader', name: 'Peacekeeper', note: ' ' },
    { type: 'trader', name: 'Peacekeeper', note: 7 },
    { type: ['trader'], name: 'Peacekeeper' },
  ])('rejects invalid cached unlock text and types: %j', (unlock) => {
    const normalized = normalizeStoryObjectives([
      { ...objectives[0]!, unlocks: [unlock] },
    ] as unknown as Parameters<typeof normalizeStoryObjectives>[0]);
    expect(normalized['obj-1']?.unlocks).toEqual([]);
  });
  it.each([
    Object.assign([], { type: 'trader', name: 'Peacekeeper' }),
    Object.assign(Object.create({ inherited: true }), { type: 'trader', name: 'Peacekeeper' }),
  ])('rejects non-plain cached unlock objects: %j', (unlock) => {
    const normalized = normalizeStoryObjectives([
      { ...objectives[0]!, unlocks: [unlock] },
    ] as unknown as Parameters<typeof normalizeStoryObjectives>[0]);
    expect(normalized['obj-1']?.unlocks).toEqual([]);
  });
  it.each(['achievement', 'barter', 'map', 'quest', 'trader', 'other'])(
    'preserves the supported %s unlock type',
    (type) => {
      const unlock = { type, name: 'Unlock' };
      const normalized = normalizeStoryObjectives([
        { ...objectives[0]!, unlocks: [unlock] },
      ] as unknown as Parameters<typeof normalizeStoryObjectives>[0]);
      expect(normalized['obj-1']?.unlocks).toEqual([unlock]);
    }
  );
  it('excludes objectives on mutually exclusive quests from bulk completion', () => {
    expect(getAutoCompletableObjectiveIds(questRouteObjectives, [['quest-a', 'quest-b']])).toEqual([
      'obj-c1',
    ]);
  });
  it('ignores malformed quest pairs', () => {
    expect(
      getAutoCompletableObjectiveIds(questRouteObjectives, [
        ['quest-a', 'quest-a'],
        ['quest-b', ''],
      ] as Array<[string, string]>)
    ).toEqual(['obj-a1', 'obj-b1', 'obj-c1']);
  });
  it('keeps chained quest pairs separate instead of merging them', () => {
    expect(
      storyExclusiveQuestPairs([
        ['quest-b', 'quest-c'],
        ['quest-a', 'quest-b'],
      ])
    ).toEqual([
      ['quest-a', 'quest-b'],
      ['quest-b', 'quest-c'],
    ]);
  });
  it('deduplicates a pair regardless of member order', () => {
    expect(
      storyExclusiveQuestPairs([
        ['quest-b', 'quest-a'],
        ['quest-a', 'quest-b'],
      ])
    ).toEqual([['quest-a', 'quest-b']]);
  });
  it('reports saved objective ids the chapter no longer defines', () => {
    expect(unknownStoryObjectiveIds(objectives, ['obj-1', 'the-ticket-main-10', 'stale'])).toEqual([
      'stale',
      'the-ticket-main-10',
    ]);
  });
  it('reports inherited object keys as unknown saved ids', () => {
    expect(unknownStoryObjectiveIds(objectives, ['constructor', 'toString', 'obj-1'])).toEqual([
      'constructor',
      'toString',
    ]);
  });
  it('does not bulk complete either side of a mutually exclusive quest pair', () => {
    const setObjectiveComplete = vi.fn();
    toggleStoryChapterWithLinearObjectives({
      chapterId: 'the-ticket',
      isChapterComplete: false,
      objectives: questRouteObjectives,
      mutuallyExclusiveQuestPairs: [['quest-a', 'quest-b']],
      isObjectiveComplete: () => false,
      setChapterComplete: vi.fn(),
      setChapterUncomplete: vi.fn(),
      setObjectiveComplete,
      setObjectiveUncomplete: vi.fn(),
    });
    expect(setObjectiveComplete).toHaveBeenCalledWith('the-ticket', 'obj-c1');
    expect(setObjectiveComplete).not.toHaveBeenCalledWith('the-ticket', 'obj-a1');
    expect(setObjectiveComplete).not.toHaveBeenCalledWith('the-ticket', 'obj-b1');
  });
  it('completes chapter and only incomplete linear objectives', () => {
    const setChapterComplete = vi.fn();
    const setChapterUncomplete = vi.fn();
    const setObjectiveComplete = vi.fn();
    const setObjectiveUncomplete = vi.fn();
    const complete = new Set(['obj-3']);
    toggleStoryChapterWithLinearObjectives({
      chapterId: 'chapter-1',
      isChapterComplete: false,
      objectives,
      isObjectiveComplete: (objectiveId) => complete.has(objectiveId),
      setChapterComplete,
      setChapterUncomplete,
      setObjectiveComplete,
      setObjectiveUncomplete,
    });
    expect(setChapterComplete).toHaveBeenCalledWith('chapter-1');
    expect(setChapterUncomplete).not.toHaveBeenCalled();
    expect(setObjectiveComplete).toHaveBeenCalledWith('chapter-1', 'obj-4');
    expect(setObjectiveComplete).not.toHaveBeenCalledWith('chapter-1', 'obj-3');
    expect(setObjectiveComplete).not.toHaveBeenCalledWith('chapter-1', 'obj-1');
    expect(setObjectiveUncomplete).not.toHaveBeenCalled();
  });
  it('uncompletes chapter and only completed linear objectives', () => {
    const setChapterComplete = vi.fn();
    const setChapterUncomplete = vi.fn();
    const setObjectiveComplete = vi.fn();
    const setObjectiveUncomplete = vi.fn();
    const complete = new Set(['obj-3']);
    toggleStoryChapterWithLinearObjectives({
      chapterId: 'chapter-1',
      isChapterComplete: true,
      objectives,
      isObjectiveComplete: (objectiveId) => complete.has(objectiveId),
      setChapterComplete,
      setChapterUncomplete,
      setObjectiveComplete,
      setObjectiveUncomplete,
    });
    expect(setChapterUncomplete).toHaveBeenCalledWith('chapter-1');
    expect(setChapterComplete).not.toHaveBeenCalled();
    expect(setObjectiveUncomplete).toHaveBeenCalledWith('chapter-1', 'obj-3');
    expect(setObjectiveUncomplete).not.toHaveBeenCalledWith('chapter-1', 'obj-4');
    expect(setObjectiveComplete).not.toHaveBeenCalled();
  });
  it('completes chapter with no objective mutations when chapter is unknown', () => {
    const setChapterComplete = vi.fn();
    const setObjectiveComplete = vi.fn();
    toggleStoryChapterWithLinearObjectives({
      chapterId: 'missing-chapter',
      isChapterComplete: false,
      objectives: undefined,
      isObjectiveComplete: () => false,
      setChapterComplete,
      setChapterUncomplete: vi.fn(),
      setObjectiveComplete,
      setObjectiveUncomplete: vi.fn(),
    });
    expect(setChapterComplete).toHaveBeenCalledWith('missing-chapter');
    expect(setObjectiveComplete).not.toHaveBeenCalled();
  });
});
describe('normalizeStoryObjectives', () => {
  type ObjectiveInput = Parameters<typeof normalizeStoryObjectives>[0];
  const normalize = (input: unknown) => normalizeStoryObjectives(input as ObjectiveInput);
  it.each([null, undefined, []])('returns an empty map for %s', (input) => {
    expect(normalize(input)).toEqual({});
  });
  it('writes every field in a stable order and drops an unknown parent', () => {
    const normalized = normalize([
      {
        completionPolicy: 'tutorial',
        description: 'Reach the bunker',
        endingId: 'ending-1',
        id: 'obj-a',
        notes: 'Bring a key',
        order: 2,
        parentObjectiveId: 'obj-parent',
        sourceQuestId: 'quest-a',
        type: 'optional',
        unlocks: [],
      },
    ]);
    expect(Object.keys(normalized['obj-a']!)).toEqual([
      'completionPolicy',
      'description',
      'endingId',
      'id',
      'mutuallyExclusiveWith',
      'notes',
      'order',
      'visibilityConditionIds',
      'possibleLocations',
      'sourceQuestId',
      'type',
      'unlocks',
    ]);
    expect(normalized['obj-a']).toStrictEqual({
      completionPolicy: 'tutorial',
      description: 'Reach the bunker',
      endingId: 'ending-1',
      id: 'obj-a',
      mutuallyExclusiveWith: undefined,
      notes: 'Bring a key',
      order: 2,
      visibilityConditionIds: undefined,
      possibleLocations: undefined,
      sourceQuestId: 'quest-a',
      type: 'optional',
      unlocks: [],
    });
  });
  it.each([
    ['a tutorial policy', { completionPolicy: 'tutorial' }, 'completionPolicy', 'tutorial'],
    ['another policy', { completionPolicy: 'automatic' }, 'completionPolicy', undefined],
    ['a description', { description: 'Find it' }, 'description', 'Find it'],
    ['an empty description', { description: '' }, 'description', 'obj-x'],
    ['a non-string description', { description: 42 }, 'description', 'obj-x'],
    ['a missing description', {}, 'description', 'obj-x'],
    ['notes', { notes: 'Note' }, 'notes', 'Note'],
    ['empty notes', { notes: '' }, 'notes', ''],
    ['null notes', { notes: null }, 'notes', null],
    ['non-string notes', { notes: 7 }, 'notes', undefined],
    ['an empty ending id', { endingId: '' }, 'endingId', undefined],
    ['a zero order', { order: 0 }, 'order', 1],
    ['an optional type', { type: 'optional' }, 'type', 'optional'],
    ['an unknown type', { type: 'bonus' }, 'type', 'main'],
  ])('normalizes %s', (_label, fields, key, expected) => {
    const normalized = normalize([{ id: 'obj-x', ...fields }]);
    expect(normalized['obj-x']?.[key as keyof (typeof normalized)['obj-x']]).toStrictEqual(
      expected
    );
  });
  it('derives ids from record keys or array positions and skips empty ids', () => {
    expect(Object.keys(normalize({ keyed: { description: 'From key' }, nulled: null }))).toEqual([
      'keyed',
      'nulled',
    ]);
    const fromArray = normalize([{ description: 'First' }, null, { id: '' }, { id: 'obj-4' }]);
    expect(Object.keys(fromArray)).toEqual(['objective-1', 'objective-2', 'obj-4']);
    expect(fromArray['objective-2']).toMatchObject({
      description: 'objective-2',
      id: 'objective-2',
      order: 2,
      type: 'main',
    });
    expect(fromArray['obj-4']?.order).toBe(4);
  });
  it('keeps the first position but the last fields of a repeated id', () => {
    const normalized = normalize([
      { description: 'First', id: 'dup' },
      { description: 'Other', id: 'other' },
      { description: 'Last', id: 'dup' },
    ]);
    expect(Object.keys(normalized)).toEqual(['dup', 'other']);
    expect(normalized.dup).toMatchObject({ description: 'Last', order: 3 });
  });
  it('cleans each mutually exclusive list and mirrors links onto existing objectives', () => {
    const normalized = normalize([
      { id: 'c', mutuallyExclusiveWith: ['b', 'a', 'c', '', 7, 'a', 'missing'] },
      { id: 'a', mutuallyExclusiveWith: ['z'] },
      { id: 'b' },
      { id: 'm', mutuallyExclusiveWith: ['a'] },
      { id: 'solo', mutuallyExclusiveWith: 'a' },
      { id: 'empty', mutuallyExclusiveWith: [] },
    ]);
    expect(
      Object.fromEntries(
        Object.values(normalized).map((objective) => [
          objective.id,
          objective.mutuallyExclusiveWith,
        ])
      )
    ).toStrictEqual({
      a: ['c', 'm', 'z'],
      b: ['c'],
      c: ['a', 'b', 'missing'],
      empty: undefined,
      m: ['a'],
      solo: undefined,
    });
  });
  it('mirrors a link onto an objective whose own list was already cleared', () => {
    const normalized = normalize([
      { id: 'first' },
      { id: 'second', mutuallyExclusiveWith: ['first'] },
    ]);
    expect(normalized.first?.mutuallyExclusiveWith).toEqual(['second']);
    expect(normalized.second?.mutuallyExclusiveWith).toEqual(['first']);
  });
});
