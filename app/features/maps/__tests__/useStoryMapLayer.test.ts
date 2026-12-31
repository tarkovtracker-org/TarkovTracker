import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, effectScope, nextTick, reactive, ref } from 'vue';
import { storySpawnAt, useStoryMapLayer } from '@/features/maps/storyLayer';
import {
  resolveEffectiveSecondaryView,
  useTaskSearchQuery,
} from '@/features/tasks/composables/useTaskSearchQuery';
import type { StorylineNormalizedChapterView } from '@/composables/useStorylineChapters';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TaskSecondaryView } from '@/types/taskFilter';
// The progression rules have their own suite; feed classified rows straight through.
vi.mock('@/features/storyline/mapProgress', () => ({
  storyMapProgress: (rows: unknown[]) => rows,
}));
const route = reactive({ query: reactive<Record<string, string | undefined>>({}) });
mockNuxtImport('useRoute', () => () => route);
// Search writes go through `?q=`, so the router mock applies them to the route.
mockNuxtImport('useRouter', () => () => ({
  currentRoute: { value: route },
  afterEach: vi.fn(),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
  replace: vi.fn(async ({ query }: { query: Record<string, string | undefined> }) => {
    route.query.q = query.q;
  }),
}));
const row = (id: string, status: string, map = 'customs') => ({
  chapter: { id: 'tour', name: 'Tour' },
  objective: {
    id,
    description: `Pickup ${id}`,
    complete: status === 'completed',
    possibleLocations: [{ map: { id: map }, positions: [{ x: 1, y: 2, z: 3 }] }],
  },
  status,
});
const setup = () => {
  const options = {
    chapters: ref([
      row('ready', 'available'),
      row('later', 'locked'),
      row('maybe', 'uncertain'),
      row('done', 'completed'),
      row('elsewhere', 'available', 'woods'),
    ] as unknown as StorylineNormalizedChapterView[]),
    mapId: ref<string | null>('customs'),
    search: ref(''),
    view: ref<TaskSecondaryView>('available'),
    maps: ref([{ id: 'customs', name: 'Customs' }]),
    baseMarks: ref<MapMark[]>([{ id: 'task-objective', zones: [] }]),
  };
  return { options, layer: useStoryMapLayer(options) };
};
const ids = (marks: MapMark[]) => marks.map((mark) => mark.id);
describe('useStoryMapLayer', () => {
  afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
    route.query.q = undefined;
  });
  it('follows each effective task status', () => {
    const { options, layer } = setup();
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
    options.view.value = 'locked';
    expect(ids(layer.marks.value)).toEqual(['story:tour:later', 'story:tour:maybe']);
    options.view.value = 'all';
    expect(ids(layer.marks.value)).toEqual([
      'story:tour:ready',
      'story:tour:later',
      'story:tour:maybe',
      'story:tour:done',
    ]);
    options.view.value = 'completed';
    expect(ids(layer.marks.value)).toEqual(['story:tour:done']);
    options.view.value = 'failed';
    expect(layer.marks.value).toEqual([]);
    expect(layer.total.value).toBe(4);
  });
  it('switches to All with the debounced search, keeps a picked tab, then restores the saved tab', async () => {
    vi.useFakeTimers();
    const scope = effectScope();
    const { view, layer, search } = scope.run(() => {
      const search = useTaskSearchQuery();
      const saved = ref<TaskSecondaryView>('available');
      const view = computed(() =>
        resolveEffectiveSecondaryView('maps', saved.value, search.searchStatusOverride.value)
      );
      const { options } = setup();
      const layer = useStoryMapLayer({ ...options, search: search.normalizedSearch, view });
      return { view, layer, search };
    })!;
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
    search.searchQuery.value = 'later';
    await nextTick();
    // Story pins wait for the same debounce as the task list's All override.
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
    await vi.advanceTimersByTimeAsync(180);
    expect(view.value).toBe('all');
    expect(ids(layer.marks.value)).toEqual(['story:tour:later']);
    search.pinStatus('completed');
    expect(layer.marks.value).toEqual([]);
    search.pinStatus('locked');
    expect(ids(layer.marks.value)).toEqual(['story:tour:later']);
    search.searchQuery.value = '';
    await nextTick();
    await nextTick();
    expect(view.value).toBe('available');
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
    search.cleanup();
    scope.stop();
  });
  it('narrows by the applied search and hides pins off the selected map', () => {
    const { options, layer } = setup();
    options.view.value = 'all';
    options.search.value = 'later';
    expect(ids(layer.marks.value)).toEqual(['story:tour:later']);
    // Search selects All, so it also finds a step the player already completed.
    options.search.value = 'done';
    expect(ids(layer.marks.value)).toEqual(['story:tour:done']);
    options.mapId.value = null;
    expect(layer.marks.value).toEqual([]);
    expect(layer.total.value).toBe(0);
  });
  it('stays off until switched on, then remembers the choice', async () => {
    const { layer } = setup();
    expect(layer.enabled.value).toBe(false);
    expect(ids(layer.combinedMarks.value)).toEqual(['task-objective']);
    layer.enabled.value = true;
    await nextTick();
    expect(setup().layer.enabled.value).toBe(true);
  });
  it('adds story pins after task marks and the toggle hides only the story pins', () => {
    const { layer } = setup();
    layer.enabled.value = true;
    expect(ids(layer.combinedMarks.value)).toEqual(['task-objective', 'story:tour:ready']);
    layer.enabled.value = false;
    expect(ids(layer.combinedMarks.value)).toEqual(['task-objective']);
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
  });
});
describe('storySpawnAt', () => {
  const locations = [
    { map: { id: 'customs' }, positions: [{ x: 1, y: 0, z: 1 }] },
    { map: { id: 'customs' }, positions: [{ x: 2, y: 5, z: 2 }] },
  ];
  it('cycles through every local spawn on repeated selections', () => {
    expect([0, 1, 2].map((cursor) => storySpawnAt(locations, cursor)?.position.x)).toEqual([
      1, 2, 1,
    ]);
    expect(storySpawnAt(locations, 1)?.index).toBe(1);
  });
  it('skips marks without a usable elevation', () => {
    expect(storySpawnAt(undefined, 0)).toBeUndefined();
    expect(storySpawnAt([{ map: { id: 'customs' }, positions: [{ x: 1, z: 1 }] }], 0)).toBe(
      undefined
    );
  });
});
