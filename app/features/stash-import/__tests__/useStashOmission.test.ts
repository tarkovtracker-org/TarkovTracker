// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref, shallowRef } from 'vue';
import { remainingCollectionUses, remainingSellUses } from '@/features/stash-import/sellAdvice';
import { useStashOmission } from '@/features/stash-import/useStashOmission';
import { selectItem } from '@/utils/stashScan/review';
import type { Task, TaskObjective } from '@/types/tarkov';
import type { ReviewedCell, ScanResult } from '@/utils/stashScan/types';
const state = vi.hoisted(() => ({ metadata: {} as Record<string, unknown> }));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => state.metadata }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    currentGameMode: 'pvp',
    isTaskComplete: () => false,
    isTaskFailed: () => false,
    isTaskObjectiveComplete: () => false,
    isHideoutModuleComplete: () => false,
  }),
}));
const progress = {
  isTaskComplete: () => false,
  isTaskFailed: () => false,
  isTaskObjectiveComplete: () => false,
  isHideoutModuleComplete: () => false,
};
const objective = (id: string, type: string, extra: Partial<TaskObjective>) =>
  ({ id, type, ...extra }) as TaskObjective;
const task = (objectives: TaskObjective[]) => ({ id: 'task', objectives }) as Task;
const entry = (id: string) => ({ id });
const tasks = [
  task([
    objective('kill', 'shoot', { usingWeapon: [entry('killWeapon')] as never }),
    objective('sale', 'sellItem', { items: [entry('poolA'), entry('poolB')] as never }),
    objective('sellOne', 'sellItem', { items: [entry('soldItem')] as never }),
    objective('quest', 'giveQuestItem', { questItem: entry('questOnly') as never }),
    objective('build', 'buildWeapon', {
      item: entry('buildBase') as never,
      containsAll: [entry('part')] as never,
    }),
  ]),
];
const catalogItems = ['killWeapon', 'buildBase', 'part', 'soldItem', 'other'].map((id) => ({
  id,
  name: id,
  shortName: id,
  width: 1,
  height: 1,
  maxStack: 1,
}));
describe('stash omission requirements', () => {
  it('keeps collection requirements and drops kill conditions and sale pools', () => {
    const ids = remainingCollectionUses(tasks, [], progress)!.itemIds;
    expect([...ids].sort()).toEqual(['buildBase', 'part', 'soldItem']);
    expect(remainingSellUses(tasks, [], progress)!.itemIds).toContain('killWeapon');
  });
  it('counts distinct sale items and only the markers of mark objectives', () => {
    const uses = remainingCollectionUses(
      [
        task([
          objective('sale', 'sellItem', {
            item: entry('single') as never,
            items: [entry('single')] as never,
          }),
          objective('mark', 'mark', { markerItem: entry('marker') as never }),
          objective('visit', 'visit', { markerItem: entry('decoration') as never }),
        ]),
      ],
      [],
      progress
    );
    expect([...uses!.itemIds].sort()).toEqual(['marker', 'single']);
  });
  it('treats a station build objective as naming no items', () => {
    const uses = remainingCollectionUses(
      [task([objective('station', 'hideoutStation', {})])],
      [],
      progress
    );
    expect(uses?.itemIds.size).toBe(0);
  });
  beforeEach(() => {
    state.metadata = reactive({
      initialized: true,
      initializationFailed: false,
      loading: false,
      tasksCoreRefreshing: false,
      tasksObjectivesPending: false,
      tasksObjectivesHydrated: true,
      hideoutLoading: false,
      itemsLoading: false,
      currentGameMode: 'pvp',
      itemsGameMode: 'regular',
      tasks,
      items: [],
      itemsFullLoaded: true,
      ensureItemsFullLoaded: vi.fn(),
      hideoutModules: [{ id: 'module', itemRequirements: [] }],
      getItemById: () => undefined,
    });
  });
  const row = (itemId: string) =>
    ({
      itemId,
      reviewed: false,
      excluded: false,
      cell: {
        empty: false,
        width: 85,
        slotsWide: 1,
        labelOnly: 'unique',
        candidates: [{ itemId, score: 0.9, artScore: 0, textScore: 0.9 }],
      },
    }) as unknown as ReviewedCell;
  function start(tracked: string[] = []) {
    const rows = ref([row('other'), row('part'), row('killWeapon')]);
    const result = shallowRef({ catalog: { items: catalogItems } } as unknown as ScanResult);
    effectScope().run(() => useStashOmission(rows, result, () => new Set(tracked)));
    return () => rows.value.map((current) => current.omitted);
  }
  it('omits only names nothing requires, including anything the import can write', () => {
    expect(start()()).toEqual([true, false, true]);
    expect(start(['other'])()).toEqual([false, false, true]);
  });
  it('omits nothing while requirement data is incomplete', () => {
    const omitted = start();
    state.metadata.tasksObjectivesPending = true;
    expect(omitted()).toEqual([false, false, false]);
    state.metadata.tasksObjectivesPending = false;
    expect(omitted()).toEqual([true, false, true]);
  });
  it('protects every item of a required part category', () => {
    const category = task([
      objective('build', 'buildWeapon', {
        item: entry('buildBase') as never,
        containsCategory: ['scope'],
      }),
    ]);
    state.metadata.tasks = [category];
    const categoryIds = new Map([
      ['other', ['scope']],
      ['part', ['barter']],
    ]);
    const rows = ref([row('other'), row('part'), row('killWeapon')]);
    const items = catalogItems.map((item) => ({ ...item, categoryIds: categoryIds.get(item.id) }));
    const result = shallowRef({ catalog: { items } } as unknown as ScanResult);
    effectScope().run(() => useStashOmission(rows, result, () => new Set()));
    // `killWeapon` has no category data, so it cannot be ruled out.
    expect(rows.value.map((current) => current.omitted)).toEqual([false, true, false]);
  });
  it('omits nothing until the full item catalog can list required categories', () => {
    state.metadata.tasks = [
      task([
        objective('build', 'buildWeapon', {
          item: entry('buildBase') as never,
          containsCategory: ['scope'],
        }),
      ]),
    ];
    state.metadata.itemsFullLoaded = false;
    const rows = ref([row('other')]);
    const items = catalogItems.map((item) => ({ ...item, categoryIds: ['barter'] }));
    const result = shallowRef({ catalog: { items } } as unknown as ScanResult);
    effectScope().run(() => useStashOmission(rows, result, () => new Set()));
    expect(rows.value[0]!.omitted).toBe(false);
    expect(state.metadata.ensureItemsFullLoaded).toHaveBeenCalledOnce();
    state.metadata.itemsFullLoaded = true;
    expect(rows.value[0]!.omitted).toBe(true);
  });
  it('protects current category members absent from the offline catalog', () => {
    state.metadata.tasks = [
      task([
        objective('build', 'buildWeapon', {
          item: entry('buildBase') as never,
          containsCategory: ['scope'],
        }),
      ]),
    ];
    const liveItem = { id: 'newScope', shortName: 'other', categories: [{ id: 'scope' }] };
    state.metadata.items = [liveItem];
    state.metadata.getItemById = (id: string) => (id === liveItem.id ? liveItem : undefined);
    const rows = ref([row('other'), row('killWeapon')]);
    const items = catalogItems.map((item) => ({ ...item, categoryIds: ['barter'] }));
    const result = shallowRef({ catalog: { items } } as unknown as ScanResult);
    effectScope().run(() => useStashOmission(rows, result, () => new Set()));
    expect(rows.value.map((current) => current.omitted)).toEqual([false, true]);
  });
  it('never takes back a row the player chose an item for', () => {
    const rows = ref([row('other')]);
    const result = shallowRef({ catalog: { items: catalogItems } } as unknown as ScanResult);
    effectScope().run(() => useStashOmission(rows, result, () => new Set()));
    selectItem(rows.value[0]!, { ...catalogItems[4]!, maxStack: 60 });
    // Editing the amount of a chosen stack puts the row back in review.
    Object.assign(rows.value[0]!, { quantity: 5, reviewed: false });
    expect(rows.value[0]!.omitted).toBe(false);
  });
  it('protects the live name of a required item the offline catalog has under an old one', () => {
    state.metadata.getItemById = (id: string) =>
      id === 'part' ? { id, shortName: 'other' } : undefined;
    expect(start()()).toEqual([false, false, true]);
  });
  it('omits nothing when a required item has no known name', () => {
    expect(start(['unlisted'])()).toEqual([false, false, false]);
  });
});
