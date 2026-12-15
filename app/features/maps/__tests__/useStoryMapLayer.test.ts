import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { storySpawnAt, useStoryMapLayer } from '@/features/maps/storyLayer';
import type { StorylineNormalizedChapterView } from '@/composables/useStorylineChapters';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TaskSecondaryView } from '@/types/taskFilter';
// The progression rules have their own suite; feed classified rows straight through.
vi.mock('@/features/storyline/mapProgress', () => ({
  storyMapProgress: (rows: unknown[]) => rows,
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
  it('follows the effective task status, including the All view that search selects', () => {
    const { options, layer } = setup();
    expect(ids(layer.marks.value)).toEqual(['story:tour:ready']);
    options.view.value = 'locked';
    expect(ids(layer.marks.value)).toEqual(['story:tour:later', 'story:tour:maybe']);
    options.view.value = 'all';
    expect(ids(layer.marks.value)).toEqual([
      'story:tour:ready',
      'story:tour:later',
      'story:tour:maybe',
    ]);
    options.view.value = 'completed';
    expect(ids(layer.marks.value)).toEqual(['story:tour:done']);
    options.view.value = 'failed';
    expect(layer.marks.value).toEqual([]);
    expect(layer.total.value).toBe(4);
  });
  it('narrows by the applied search and hides pins off the selected map', () => {
    const { options, layer } = setup();
    options.view.value = 'all';
    options.search.value = 'later';
    expect(ids(layer.marks.value)).toEqual(['story:tour:later']);
    options.mapId.value = null;
    expect(layer.marks.value).toEqual([]);
    expect(layer.total.value).toBe(0);
  });
  it('adds story pins after task marks and the toggle hides only the story pins', () => {
    const { layer } = setup();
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
