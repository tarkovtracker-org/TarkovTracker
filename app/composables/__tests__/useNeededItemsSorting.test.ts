import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { useSafeLocale } from '@/composables/i18nHelpers';
import { useNeededItemsSorting } from '@/composables/useNeededItemsSorting';
import type { GroupedNeededItem, NeededItemTaskObjective } from '@/types/tarkov';
vi.mock('@/composables/i18nHelpers', () => ({ useSafeLocale: vi.fn() }));
vi.mock('@/composables/useHideoutStationStatus', () => ({
  useHideoutStationStatus: () => ({ arePrereqsMet: vi.fn() }),
}));
vi.mock('@/stores/useProgress', () => ({ useProgressStore: () => ({ tasksState: {} }) }));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    getItemById: (id: string) => ({ category: { name: id } }),
  }),
}));
const createGroup = (item: GroupedNeededItem['item']): GroupedNeededItem => ({
  item,
  taskFir: 1,
  taskFirCurrent: 0,
  taskNonFir: 0,
  taskNonFirCurrent: 0,
  hideoutFir: 0,
  hideoutFirCurrent: 0,
  hideoutNonFir: 0,
  hideoutNonFirCurrent: 0,
  total: 1,
  currentCount: 0,
});
describe.each(['name', 'category'] as const)('needed items sorted by %s', (field) => {
  it.each([
    { from: 'de', to: 'sv', first: 'Ä', second: 'Z' },
    { from: 'en', to: 'ru', first: 'A', second: 'Я' },
  ])('updates both lists when switching from $from to $to', ({ from, to, first, second }) => {
    const locale = ref(from);
    vi.mocked(useSafeLocale).mockReturnValue(locale);
    const sortDirection = ref<'asc' | 'desc'>('asc');
    const { sortNeededItems, sortGroupedItems } = useNeededItemsSorting({
      sortBy: ref(field),
      sortDirection,
    });
    const items = [first, second].map((id) => ({
      id,
      name: field === 'name' ? id : 'Same name',
      category: { id, name: field === 'category' ? id : 'Same category' },
    }));
    const needs = items.map<NeededItemTaskObjective>((item) => ({
      id: item.id,
      item,
      needType: 'taskObjective',
      taskId: 'task',
      count: 1,
    }));
    const groups = items.map(createGroup);
    const sortedNeeds = computed(() => sortNeededItems(needs).map(({ id }) => id));
    const sortedGroups = computed(() => sortGroupedItems(groups).map(({ item }) => item.id));
    const expectOrder = (expected: string[]) => {
      expect(sortedNeeds.value).toEqual(expected);
      expect(sortedGroups.value).toEqual(expected);
    };
    expectOrder([first, second]);
    locale.value = to;
    expectOrder([second, first]);
    sortDirection.value = 'desc';
    expectOrder([first, second]);
    locale.value = from;
    expectOrder([second, first]);
  });
});
