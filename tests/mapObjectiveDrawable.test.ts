import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { useMapObjectiveMarks } from '@/composables/useMapObjectiveMarks';
import { objectiveHasMapLocation } from '@/features/tasks/task-objective-helpers';
import { getObjectiveMapIds } from '@/utils/maps/mapLocations';
import type { TaskObjective } from '@/types/tarkov';
vi.mock('pinia', async (importOriginal) => ({
  ...(await importOriginal<typeof import('pinia')>()),
  storeToRefs: (store: object) => store,
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ mapsWithSvg: [], objectiveMaps: {}, objectiveGPS: {} }),
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    getPinnedTaskIds: [],
    getTaskUserView: 'self',
    getMapObjectiveColorMode: 'category',
    getMapObjectivePalette: 'okabe_ito',
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    objectiveCompletions: ref({}),
    tasksCompletions: ref({}),
    tasksFailed: ref({}),
    unlockedTasks: ref({ task: { self: true } }),
    visibleTeamStores: { self: {} },
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    isTaskObjectiveComplete: () => false,
    isTaskComplete: () => false,
    isTaskFailed: () => false,
  }),
}));
const map = { id: 'customs' };
const point = { x: 1, y: 0, z: 1 };
const outline = [point, { ...point, x: 5 }, { ...point, z: 5 }];
describe('drawable objectives', () => {
  it.each<[string, Partial<TaskObjective>, boolean]>([
    ['full outline', { zones: [{ map, outline }] }, true],
    ['position-only zone', { zones: [{ map, position: point }] }, true],
    [
      'short outline with a position',
      { zones: [{ map, outline: [point], position: point }] },
      true,
    ],
    ['short outline', { zones: [{ map, outline: outline.slice(1) }] }, false],
    ['zone without a map', { zones: [{ outline, position: point }] }, false],
    ['possible location', { possibleLocations: [{ map, positions: [point] }] }, true],
    ['empty possible location', { possibleLocations: [{ map, positions: [] }] }, false],
  ])('card button, marker and jump target agree on a %s', (_shape, places, drawable) => {
    const objective: TaskObjective = { id: 'objective', taskId: 'task', type: 'visit', ...places };
    const { mapObjectiveMarks } = useMapObjectiveMarks({
      mapId: computed(() => map.id),
      tasks: computed(() => [{ id: 'task', name: 'Task', objectives: [objective] }]),
      shouldShowCompletedObjectives: computed(() => false),
    });
    expect({
      button: objectiveHasMapLocation(objective),
      marker: mapObjectiveMarks.value.length > 0,
      target: getObjectiveMapIds(objective).length > 0,
    }).toEqual({ button: drawable, marker: drawable, target: drawable });
  });
});
