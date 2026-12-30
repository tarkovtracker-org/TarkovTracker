import { describe, expect, it, vi } from 'vitest';
import { computed, isRef, ref } from 'vue';
import { getObjectiveMapIds } from '@/utils/maps/mapLocations';
import {
  assignTaskColors,
  getObjectiveTypeColors,
  MAP_OBJECTIVE_PALETTES,
} from '@/utils/maps/objectiveColors';
import type { ObjectiveGPSInfo, Task } from '@/types/tarkov';
const objectiveCompletions = ref<Record<string, Record<string, boolean>>>({});
const tasksCompletions = ref<Record<string, Record<string, boolean>>>({});
const tasksFailed = ref<Record<string, Record<string, boolean>>>({});
const unlockedTasks = ref<Record<string, Record<string, boolean>>>({});
const visibleTeamStores = ref<Record<string, Record<string, unknown>>>({ self: {} });
const objectiveMaps = ref<Record<string, Array<{ objectiveID: string; mapID: string }>>>({});
const objectiveGPS = ref<Record<string, ObjectiveGPSInfo[]>>({});
const metadataTasks = ref<Task[]>([]);
const mapTeamAllHidden = ref(false);
const pinnedTaskIds = ref<string[]>([]);
const taskUserView = ref('all');
const teamHide = ref<Record<string, boolean>>({});
const mapHiddenTaskIds = ref<string[]>([]);
const mapShowSelfObjectives = ref(true);
const mapObjectiveColorMode = ref('category');
const mapObjectivePalette = ref('okabe_ito');
const mapTaskColors = ref<Record<string, string>>({});
const completedObjectiveIds = ref<Set<string>>(new Set());
const completedTaskIds = ref<Set<string>>(new Set());
const failedTaskIds = ref<Set<string>>(new Set());
const setup = async (mapsWithSvg: { id: string; mergedIds: string[] }[] = []) => {
  vi.resetModules();
  objectiveCompletions.value = {};
  tasksCompletions.value = {};
  tasksFailed.value = {};
  unlockedTasks.value = {};
  visibleTeamStores.value = { self: {} };
  objectiveMaps.value = {};
  objectiveGPS.value = {};
  metadataTasks.value = [];
  mapTeamAllHidden.value = false;
  pinnedTaskIds.value = [];
  taskUserView.value = 'all';
  teamHide.value = {};
  mapHiddenTaskIds.value = [];
  mapShowSelfObjectives.value = true;
  mapObjectiveColorMode.value = 'category';
  mapObjectivePalette.value = 'okabe_ito';
  mapTaskColors.value = {};
  completedObjectiveIds.value = new Set();
  completedTaskIds.value = new Set();
  failedTaskIds.value = new Set();
  vi.doMock('pinia', async () => {
    const actual = await vi.importActual<typeof import('pinia')>('pinia');
    return {
      ...actual,
      storeToRefs: (store: Record<string, unknown>) => {
        const refs: Record<string, unknown> = {};
        Object.entries(store).forEach(([key, value]) => {
          if (typeof value === 'function') return;
          refs[key] = isRef(value) ? value : computed(() => store[key as keyof typeof store]);
        });
        return refs;
      },
    };
  });
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => ({
      mapsWithSvg,
      objectiveMaps: objectiveMaps.value,
      objectiveGPS: objectiveGPS.value,
      tasks: metadataTasks.value,
    }),
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => ({
      get mapTeamAllHidden() {
        return mapTeamAllHidden.value;
      },
      get getTaskUserView() {
        return taskUserView.value;
      },
      get teamHide() {
        return teamHide.value;
      },
      get getPinnedTaskIds() {
        return pinnedTaskIds.value;
      },
      get getMapHiddenTaskIds() {
        return mapHiddenTaskIds.value;
      },
      get getMapShowSelfObjectives() {
        return mapShowSelfObjectives.value;
      },
      get getMapObjectiveColorMode() {
        return mapObjectiveColorMode.value;
      },
      get getMapObjectivePalette() {
        return mapObjectivePalette.value;
      },
      get getMapTaskColors() {
        return mapTaskColors.value;
      },
    }),
  }));
  vi.doMock('@/stores/useProgress', () => ({
    useProgressStore: () => ({
      objectiveCompletions,
      tasksCompletions,
      tasksFailed,
      unlockedTasks,
      visibleTeamStores: visibleTeamStores.value,
    }),
  }));
  vi.doMock('@/stores/useTarkov', () => ({
    useTarkovStore: () => ({
      isTaskObjectiveComplete: (objId: string) => completedObjectiveIds.value.has(objId),
      isTaskComplete: (taskId: string) => completedTaskIds.value.has(taskId),
      isTaskFailed: (taskId: string) => failedTaskIds.value.has(taskId),
    }),
  }));
  const { useMapObjectiveMarks } = await import('@/composables/useMapObjectiveMarks');
  return { useMapObjectiveMarks };
};
const objectiveWithLocation = (id: string, mapId: string) => ({
  id,
  zones: [],
  possibleLocations: [
    {
      map: { id: mapId },
      positions: [{ x: 1, y: 0, z: 1 }],
    },
  ],
});
describe('useMapObjectiveMarks', () => {
  it.each([
    { point: {}, located: false },
    { point: { x: 0 }, located: false },
    { point: { y: 0 }, located: false },
    { point: { x: 0, y: 0 }, located: true },
  ])('keeps GPS markers, card buttons and jumps aligned for $point', async ({ point, located }) => {
    const { useMapObjectiveMarks } = await setup();
    const { objectiveHasMapLocation } = await import('@/features/tasks/task-objective-helpers');
    const objective = { id: 'gps', taskId: 'task', type: 'visit' };
    unlockedTasks.value = { task: { self: true } };
    objectiveMaps.value = { task: [{ objectiveID: 'gps', mapID: 'customs' }] };
    objectiveGPS.value = { task: [{ objectiveID: 'gps', ...point }] };
    const { mapObjectiveMarks } = useMapObjectiveMarks({
      mapId: computed(() => 'customs'),
      tasks: computed<Task[]>(() => [{ id: 'task', name: 'Visit', objectives: [objective] }]),
      shouldShowCompletedObjectives: computed(() => false),
    });
    const targets = getObjectiveMapIds(objective, objectiveMaps.value, objectiveGPS.value);
    expect(mapObjectiveMarks.value).toHaveLength(located ? 1 : 0);
    expect(objectiveHasMapLocation(objective)).toBe(located);
    expect(targets).toEqual(located ? ['customs'] : []);
  });
  it('drops filtered quests while still reporting which quests the map could list', async () => {
    const { useMapObjectiveMarks } = await setup();
    unlockedTasks.value = { a: { self: true }, b: { self: true } };
    objectiveMaps.value = { a: [{ objectiveID: 'a1', mapID: 'customs' }] };
    const included = ref(['a', 'b']);
    const mapId = ref('customs');
    const marks = useMapObjectiveMarks({
      mapId: computed(() => mapId.value),
      tasks: computed(
        () =>
          ['a', 'b'].map((id) => ({
            id,
            name: id,
            objectives: [objectiveWithLocation(`${id}1`, 'customs')],
          })) as Task[]
      ),
      shouldShowCompletedObjectives: computed(() => false),
      isTaskIncluded: (taskId) => included.value.includes(taskId),
    });
    expect(marks.mapTaskIds.value).toEqual(['a', 'b']);
    included.value = ['b'];
    expect(marks.mapTaskIds.value).toEqual(['b']);
    expect(marks.mapObjectiveMarks.value.map((mark) => mark.id)).toEqual(['b1']);
    expect(marks.eligibleTaskIds.value).toEqual(['a', 'b']);
    expect(marks.hasMapQuests.value).toBe(true);
    mapId.value = 'woods';
    expect(marks.hasMapQuests.value).toBe(false);
  });
  it('knows a map has quests when they only name zones or possible locations', async () => {
    const { useMapObjectiveMarks } = await setup();
    metadataTasks.value = [
      { id: 'a', name: 'a', objectives: [objectiveWithLocation('a1', 'customs')] },
    ];
    const mapId = ref('customs');
    const marks = useMapObjectiveMarks({
      mapId: computed(() => mapId.value),
      tasks: computed(() => []),
      shouldShowCompletedObjectives: computed(() => false),
    });
    expect(marks.hasMapQuests.value).toBe(true);
    mapId.value = 'woods';
    expect(marks.hasMapQuests.value).toBe(false);
  });
  it('projects variant zones, points and GPS onto the selected map without duplicate markers', async () => {
    const { useMapObjectiveMarks } = await setup([{ id: 'factory', mergedIds: ['night'] }]);
    unlockedTasks.value = { task: { self: true } };
    objectiveMaps.value = { task: [{ objectiveID: 'gps', mapID: 'night' }] };
    objectiveGPS.value = { task: [{ objectiveID: 'gps', x: 8, y: 9 }] };
    const outline = [
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 2 },
      { x: 2, y: 1, z: 2 },
    ];
    const position = { x: 2, y: 1, z: 4 };
    const zones = ['night', 'factory'].map((id) => ({
      map: { id },
      outline,
      top: 3,
      bottom: 0,
    }));
    const tasks: Task[] = [
      {
        id: 'task',
        name: 'Task',
        objectives: [
          {
            id: 'area',
            zones: [
              ...zones,
              { map: { id: 'night' }, outline, top: 7, bottom: 4 },
              { map: { id: 'another' }, outline, top: 11, bottom: 8 },
            ],
          },
          {
            id: 'points',
            zones: [{ map: { id: 'night' }, position }],
            possibleLocations: [
              { map: { id: 'factory' }, positions: [position] },
              { map: { id: 'night' }, positions: [{ ...position, y: 5 }] },
              { map: { id: 'another' }, positions: [{ ...position, x: 100 }] },
            ],
          },
          { id: 'gps' },
        ],
      },
    ];
    const { mapObjectiveMarks } = useMapObjectiveMarks({
      mapId: computed(() => 'factory'),
      tasks: computed(() => tasks),
      shouldShowCompletedObjectives: computed(() => false),
    });
    const map = { id: 'factory' };
    const byId = (id: string) => mapObjectiveMarks.value.find((mark) => mark.id === id);
    expect(byId('area')?.zones).toMatchObject([
      { map, top: 3, bottom: 0 },
      { map, top: 7, bottom: 4 },
    ]);
    expect(byId('points')?.possibleLocations).toEqual([
      { map, positions: [position] },
      { map, positions: [{ ...position, y: 5 }] },
    ]);
    expect(byId('gps')?.possibleLocations).toEqual([{ map, positions: [{ x: 8, z: 9 }] }]);
  });
  it('counts the places to choose from on the marker and in its visibility', async () => {
    const { useMapObjectiveMarks } = await setup([{ id: 'factory', mergedIds: [] }]);
    unlockedTasks.value = { task: { self: true } };
    const zones = [0, 10, 20].map((x) => ({
      map: { id: 'factory' },
      outline: [
        { x, y: 0, z: 0 },
        { x: x + 1, y: 0, z: 0 },
        { x, y: 0, z: 1 },
      ],
    }));
    const objectives = [
      { id: 'any', type: 'plantItem', count: 1, zones },
      { id: 'each', type: 'plantItem', count: 3, zones },
    ];
    const { mapObjectiveMarks, mapObjectiveVisibility } = useMapObjectiveMarks({
      mapId: computed(() => 'factory'),
      tasks: computed(() => [{ id: 'task', name: 'Task', objectives }]),
      shouldShowCompletedObjectives: computed(() => false),
    });
    expect(mapObjectiveMarks.value.map((mark) => mark.spotChoices)).toEqual([3, undefined]);
    expect(mapObjectiveVisibility.value.get('any')?.spotChoices).toBe(3);
  });
  it('preserves zone height and keeps legacy GPS elevation unknown', async () => {
    const { useMapObjectiveMarks } = await setup();
    unlockedTasks.value = { task: { self: true } };
    objectiveMaps.value = { task: [{ objectiveID: 'gps', mapID: 'customs' }] };
    objectiveGPS.value = { task: [{ objectiveID: 'gps', x: 10, y: 20 }] };
    const position = { x: 1, y: 5, z: 3 };
    const result = useMapObjectiveMarks({
      mapId: computed(() => 'customs'),
      shouldShowCompletedObjectives: computed(() => false),
      tasks: computed(
        () =>
          [
            {
              id: 'task',
              name: 'Task',
              objectives: [
                {
                  id: 'zone',
                  zones: [
                    {
                      map: { id: 'customs' },
                      position,
                      bottom: 3,
                      top: 7,
                      outline: [
                        { x: 0, y: 3, z: 0 },
                        { x: 2, y: 3, z: 0 },
                        { x: 2, y: 3, z: 2 },
                      ],
                    },
                  ],
                },
                { id: 'gps' },
              ],
            },
          ] as Task[]
      ),
    });
    expect
      .soft(result.mapObjectiveMarks.value.find((mark) => mark.id === 'zone')?.zones[0])
      .toMatchObject({ position, bottom: 3, top: 7 });
    expect
      .soft(
        result.mapObjectiveMarks.value.find((mark) => mark.id === 'gps')?.possibleLocations?.[0]
          ?.positions?.[0]
      )
      .toEqual({ x: 10, z: 20 });
  });
  describe('user-hidden quests (#918)', () => {
    const planTasks: Task[] = [
      { id: 'task-a', name: 'A', objectives: [objectiveWithLocation('obj-a', 'customs')] },
      { id: 'task-b', name: 'B', objectives: [objectiveWithLocation('obj-b', 'customs')] },
    ];
    const run = async () => {
      const { useMapObjectiveMarks } = await setup();
      unlockedTasks.value = { 'task-a': { self: true }, 'task-b': { self: true } };
      return useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        tasks: computed(() => planTasks),
      });
    };
    it('drops marks and summary visibility for user-hidden tasks but keeps them listed', async () => {
      const result = await run();
      mapHiddenTaskIds.value = ['task-a'];
      expect(result.mapObjectiveMarks.value.map((mark) => mark.id)).toEqual(['obj-b']);
      expect(result.mapObjectiveVisibility.value.has('obj-a')).toBe(false);
      expect(result.mapTaskIds.value).toEqual(['task-a', 'task-b']);
      expect([...result.hiddenTaskIds.value]).toEqual(['task-a']);
    });
    it('leaves tasks without a marker on this map out of mapTaskIds', async () => {
      const { useMapObjectiveMarks } = await setup();
      unlockedTasks.value = { 'task-a': { self: true }, 'task-global': { self: true } };
      const result = useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        tasks: computed(() => [
          planTasks[0]!,
          { id: 'task-global', name: 'Global', objectives: [{ id: 'obj-global' }] } as Task,
        ]),
      });
      expect(result.mapTaskIds.value).toEqual(['task-a']);
    });
    it('leaves tasks drawn only in a disabled marker category out of mapTaskIds', async () => {
      const result = await run();
      mapShowSelfObjectives.value = false;
      expect(result.mapTaskIds.value).toEqual([]);
    });
  });
  describe('objective colors (#920)', () => {
    const colorTasks: Task[] = [
      {
        id: 'task-a',
        name: 'A',
        objectives: [
          { ...objectiveWithLocation('obj-a1', 'customs'), type: 'visit' },
          { ...objectiveWithLocation('obj-a2', 'customs'), type: 'shoot' },
        ],
      },
      {
        id: 'task-b',
        name: 'B',
        objectives: [{ ...objectiveWithLocation('obj-b', 'customs'), type: 'flare' }],
      },
    ] as Task[];
    const run = async () => {
      const { useMapObjectiveMarks } = await setup();
      unlockedTasks.value = { 'task-a': { self: true }, 'task-b': { self: true } };
      return useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        tasks: computed(() => colorTasks),
      });
    };
    const colorsById = (result: Awaited<ReturnType<typeof run>>) =>
      Object.fromEntries(result.mapObjectiveMarks.value.map((mark) => [mark.id, mark.color]));
    it('leaves category colors to the map and tags every mark with its quest', async () => {
      const result = await run();
      expect(result.mapObjectiveMarks.value.map((mark) => [mark.id, mark.taskId])).toEqual([
        ['obj-a1', 'task-a'],
        ['obj-a2', 'task-a'],
        ['obj-b', 'task-b'],
      ]);
      expect(colorsById(result)).toEqual({
        'obj-a1': undefined,
        'obj-a2': undefined,
        'obj-b': undefined,
      });
      expect(result.mapTaskColors.value.size).toBe(0);
    });
    it('gives each quest one palette color that survives hiding another quest', async () => {
      const result = await run();
      mapObjectiveColorMode.value = 'task';
      const expected = assignTaskColors(['task-a', 'task-b'], MAP_OBJECTIVE_PALETTES.okabe_ito);
      expect(colorsById(result)).toEqual({
        'obj-a1': expected.get('task-a'),
        'obj-a2': expected.get('task-a'),
        'obj-b': expected.get('task-b'),
      });
      expect(expected.get('task-a')).not.toBe(expected.get('task-b'));
      mapHiddenTaskIds.value = ['task-b'];
      expect(colorsById(result)).toEqual({
        'obj-a1': expected.get('task-a'),
        'obj-a2': expected.get('task-a'),
      });
      expect(result.mapTaskColors.value.get('task-b')).toBe(expected.get('task-b'));
    });
    it('applies a picked quest color and the chosen palette', async () => {
      const result = await run();
      mapObjectiveColorMode.value = 'task';
      mapObjectivePalette.value = 'tol_muted';
      mapTaskColors.value = { 'task-b': '#123456' };
      expect(result.mapTaskColors.value.get('task-b')).toBe('#123456');
      expect(MAP_OBJECTIVE_PALETTES.tol_muted).toContain(result.mapTaskColors.value.get('task-a'));
      expect(colorsById(result)['obj-b']).toBe('#123456');
    });
    it('colors by objective type, with unknown types in the neutral flag color', async () => {
      const result = await run();
      mapObjectiveColorMode.value = 'type';
      const typeColors = getObjectiveTypeColors(MAP_OBJECTIVE_PALETTES.okabe_ito);
      expect(colorsById(result)).toEqual({
        'obj-a1': typeColors.visit,
        'obj-a2': typeColors.shoot,
        'obj-b': typeColors.other,
      });
      expect(result.mapTaskColors.value.size).toBe(0);
    });
  });
  it('shows Factory objectives only the beginner needs until their progress updates', async () => {
    const { useMapObjectiveMarks } = await setup();
    visibleTeamStores.value = { self: {}, beginner: {} };
    const factory = '55f2d3fd4bdc2d5f408b4567';
    const possessor = '669fa399033a3ce9870338a8';
    const blackSwan = '669fa39b91b0a8c9680fc467';
    const logbook = '669fb4a56e66d3d79183a5c9';
    const exchanger = '669fb647a5be751be095da27';
    const quests = [
      { id: possessor, name: 'Possessor', objective: logbook },
      { id: blackSwan, name: 'Black Swan', objective: exchanger },
    ];
    const tasks: Task[] = quests.map(({ id, name, objective }) => ({
      id,
      name,
      objectives: [objectiveWithLocation(objective, factory)],
    }));
    for (const { id, objective } of quests) {
      completedTaskIds.value.add(id);
      completedObjectiveIds.value.add(objective);
      unlockedTasks.value[id] = { self: true, beginner: true };
      tasksCompletions.value[id] = { self: true, beginner: false };
      objectiveCompletions.value[objective] = { self: true, beginner: false };
    }
    const result = useMapObjectiveMarks({
      mapId: computed(() => factory),
      shouldShowCompletedObjectives: computed(() => false),
      shouldShowLockedObjectives: computed(() => false),
      tasks: computed(() => tasks),
    });
    expect(result.mapObjectiveMarks.value).toEqual(
      quests.map(({ objective }) => expect.objectContaining({ id: objective, users: ['beginner'] }))
    );
    tasksCompletions.value[possessor] = { self: true, beginner: true };
    expect(result.mapTaskIds.value).toEqual([blackSwan]);
    objectiveCompletions.value[exchanger] = { self: true, beginner: true };
    expect(result.mapObjectiveMarks.value).toEqual([]);
  });
  describe('locked tasks under the Locked and All filters', () => {
    const lockedTasks: Task[] = [
      {
        id: 'task-locked',
        name: 'Locked',
        objectives: [objectiveWithLocation('obj-l', 'customs')],
      },
    ];
    const run = async (shouldShowLockedObjectives: boolean) => {
      const { useMapObjectiveMarks } = await setup();
      unlockedTasks.value = { 'task-locked': { self: false } };
      return useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        shouldShowLockedObjectives: computed(() => shouldShowLockedObjectives),
        tasks: computed(() => lockedTasks),
      });
    };
    it('draws a locked task objective as a self marker the player does not yet need', async () => {
      const result = await run(true);
      expect(result.mapObjectiveMarks.value).toEqual([
        expect.objectContaining({ id: 'obj-l', users: ['self'], selfNeedsObjective: false }),
      ]);
      expect(result.mapObjectiveVisibility.value.get('obj-l')).toEqual({
        category: 'self',
        neededBy: [],
        hasLocation: true,
      });
      expect(result.mapTaskIds.value).toEqual(['task-locked']);
    });
    it('keeps locked task objectives off the map for the Available filter', async () => {
      const result = await run(false);
      expect(result.mapObjectiveMarks.value).toEqual([]);
      expect(result.mapTaskIds.value).toEqual([]);
    });
    it('keeps a locked objective a teammate needs as a team marker (#126)', async () => {
      const { useMapObjectiveMarks } = await setup();
      visibleTeamStores.value = { self: {}, 'teammate-a': {} };
      unlockedTasks.value = { 'task-locked': { self: false, 'teammate-a': true } };
      const result = useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        shouldShowLockedObjectives: computed(() => true),
        tasks: computed(() => lockedTasks),
      });
      expect(result.mapObjectiveMarks.value).toEqual([
        expect.objectContaining({
          id: 'obj-l',
          users: ['teammate-a'],
          selfNeedsObjective: false,
        }),
      ]);
    });
    it.each([
      ['failed', failedTaskIds],
      ['completed', completedTaskIds],
    ])('does not draw a %s task as locked', async (_state, taskIds) => {
      const { useMapObjectiveMarks } = await setup();
      taskIds.value = new Set(['task-locked']);
      const result = useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        shouldShowLockedObjectives: computed(() => true),
        tasks: computed(() => lockedTasks),
      });
      expect(result.mapObjectiveMarks.value).toEqual([]);
    });
  });
  it('marks a pinned task objective as pinned:true and an unpinned one as pinned:false', async () => {
    const { useMapObjectiveMarks } = await setup();
    const tasks: Task[] = [
      {
        id: 'task-pinned',
        name: 'Pinned Task',
        objectives: [objectiveWithLocation('obj-pinned', 'customs')],
      },
      {
        id: 'task-unpinned',
        name: 'Unpinned Task',
        objectives: [objectiveWithLocation('obj-unpinned', 'customs')],
      },
    ];
    unlockedTasks.value = {
      'task-pinned': { self: true },
      'task-unpinned': { self: true },
    };
    pinnedTaskIds.value = ['task-pinned'];
    const mapId = computed(() => 'customs');
    const shouldShowCompletedObjectives = computed(() => false);
    const { mapObjectiveMarks, mapObjectiveVisibility } = useMapObjectiveMarks({
      mapId,
      shouldShowCompletedObjectives,
      tasks: computed(() => tasks),
    });
    const pinnedMark = mapObjectiveMarks.value.find((mark) => mark.id === 'obj-pinned');
    const unpinnedMark = mapObjectiveMarks.value.find((mark) => mark.id === 'obj-unpinned');
    expect(pinnedMark?.pinned).toBe(true);
    expect(unpinnedMark?.selfNeedsObjective).toBe(true);
    expect(unpinnedMark?.pinned).toBe(false);
    expect(mapObjectiveVisibility.value.get('obj-pinned')).toEqual({
      category: 'pinned',
      neededBy: ['self'],
      hasLocation: true,
    });
  });
  // A pinned task keeps `category: 'pinned'` even when the local player has no stake in the
  // objective, so the visibility record has to report that separately or the required-items
  // summary cannot tell a real requirement from a teammate's.
  it.each([
    {
      route: 'the player has not unlocked the task',
      apply: () => {
        unlockedTasks.value = { 'task-pinned': { 'teammate-a': true } };
      },
    },
    {
      route: 'the player failed the task',
      apply: () => {
        unlockedTasks.value = { 'task-pinned': { self: true, 'teammate-a': true } };
        failedTaskIds.value = new Set(['task-pinned']);
      },
    },
  ])(
    'names only the teammate on a pinned objective the player does not need when $route',
    async ({ apply }) => {
      const { useMapObjectiveMarks } = await setup();
      visibleTeamStores.value = { self: {}, 'teammate-a': {} };
      pinnedTaskIds.value = ['task-pinned'];
      apply();
      const tasks: Task[] = [
        {
          id: 'task-pinned',
          name: 'Pinned Task',
          objectives: [objectiveWithLocation('obj-pinned', 'customs')],
        },
      ];
      const { mapObjectiveVisibility } = useMapObjectiveMarks({
        mapId: computed(() => 'customs'),
        shouldShowCompletedObjectives: computed(() => false),
        tasks: computed(() => tasks),
      });
      expect(mapObjectiveVisibility.value.get('obj-pinned')).toEqual({
        category: 'pinned',
        neededBy: ['teammate-a'],
        hasLocation: true,
      });
    }
  );
  it('determines pinned state from task.id, not obj.id', async () => {
    const { useMapObjectiveMarks } = await setup();
    // The objective id on task-1 deliberately collides with a pinned id string,
    // to prove pinning is resolved via the enclosing task, not the objective.
    const tasks: Task[] = [
      {
        id: 'task-1',
        name: 'Task One',
        objectives: [objectiveWithLocation('task-2', 'customs')],
      },
      {
        id: 'task-2',
        name: 'Task Two',
        objectives: [objectiveWithLocation('obj-2', 'customs')],
      },
    ];
    unlockedTasks.value = {
      'task-1': { self: true },
      'task-2': { self: true },
    };
    pinnedTaskIds.value = ['task-2'];
    const mapId = computed(() => 'customs');
    const shouldShowCompletedObjectives = computed(() => false);
    const { mapObjectiveMarks } = useMapObjectiveMarks({
      mapId,
      shouldShowCompletedObjectives,
      tasks: computed(() => tasks),
    });
    const markFromTask1 = mapObjectiveMarks.value.find((mark) => mark.id === 'task-2');
    const markFromTask2 = mapObjectiveMarks.value.find((mark) => mark.id === 'obj-2');
    expect(markFromTask1?.pinned).toBe(false);
    expect(markFromTask2?.pinned).toBe(true);
  });
  it('keeps marks for unpinned tasks (map-level pinned filtering is applied downstream)', async () => {
    const { useMapObjectiveMarks } = await setup();
    unlockedTasks.value = {
      'task-pinned': { self: true },
      'task-unpinned': { self: true },
    };
    pinnedTaskIds.value = ['task-pinned'];
    const tasks: Task[] = [
      {
        id: 'task-pinned',
        name: 'Pinned Task',
        objectives: [objectiveWithLocation('obj-pinned', 'customs')],
      },
      {
        id: 'task-unpinned',
        name: 'Unpinned Task',
        objectives: [objectiveWithLocation('obj-unpinned', 'customs')],
      },
    ];
    const mapId = computed(() => 'customs');
    const shouldShowCompletedObjectives = computed(() => false);
    const { mapObjectiveMarks } = useMapObjectiveMarks({
      mapId,
      shouldShowCompletedObjectives,
      tasks: computed(() => tasks),
    });
    expect(mapObjectiveMarks.value.find((mark) => mark.id === 'obj-pinned')?.pinned).toBe(true);
    expect(mapObjectiveMarks.value.find((mark) => mark.id === 'obj-unpinned')?.pinned).toBe(false);
    expect(mapObjectiveMarks.value).toHaveLength(2);
  });
});
