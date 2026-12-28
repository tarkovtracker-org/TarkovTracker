import { describe, expect, it } from 'vitest';
import {
  findObjectiveMapInfo,
  getObjectiveMapIds,
  hasObjectiveCoordinates,
  hasObjectiveGpsPoint,
} from '@/utils/maps/mapLocations';
import type { TaskObjective } from '@/types/tarkov';
const point = { x: 1, y: 2, z: 3 };
const objectiveMaps = {
  'task-1': [
    { objectiveID: 'obj-other', mapID: 'woods' },
    { objectiveID: 'obj-1', mapID: 'customs' },
  ],
  'task-2': [{ objectiveID: 'obj-2', mapID: '' }],
};
describe('findObjectiveMapInfo', () => {
  it("finds the objective's entry in its task's map list", () => {
    expect(findObjectiveMapInfo(objectiveMaps, { id: 'obj-1', taskId: 'task-1' })).toEqual({
      objectiveID: 'obj-1',
      mapID: 'customs',
    });
  });
  it('finds nothing for unlisted objectives, unknown tasks or a missing index', () => {
    expect(findObjectiveMapInfo(objectiveMaps, { id: 'obj-9', taskId: 'task-1' })).toBeUndefined();
    expect(findObjectiveMapInfo(objectiveMaps, { id: 'obj-1', taskId: 'task-9' })).toBeUndefined();
    expect(findObjectiveMapInfo(undefined, { id: 'obj-1', taskId: 'task-1' })).toBeUndefined();
  });
});
describe('hasObjectiveGpsPoint', () => {
  const objectiveGps = {
    'task-1': [
      { objectiveID: 'x-only', x: 10 },
      { objectiveID: 'y-only', y: 0 },
      { objectiveID: 'no-coordinates' },
    ],
  };
  it('needs both x and y coordinates', () => {
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'x-only', taskId: 'task-1' })).toBe(false);
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'y-only', taskId: 'task-1' })).toBe(false);
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'no-coordinates', taskId: 'task-1' })).toBe(
      false
    );
  });
  it('is false without a GPS entry', () => {
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'missing', taskId: 'task-1' })).toBe(false);
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'x-only', taskId: 'task-9' })).toBe(false);
    expect(hasObjectiveGpsPoint(undefined, { id: 'x-only', taskId: 'task-1' })).toBe(false);
  });
});
describe('hasObjectiveCoordinates', () => {
  const map = { id: 'customs' };
  it.each<[string, Partial<TaskObjective>, boolean]>([
    ['an outline of three points', { zones: [{ map, outline: [point, point, point] }] }, true],
    ['a position without an outline', { zones: [{ map, position: point }] }, true],
    [
      'a short outline with a position',
      { zones: [{ map, outline: [point], position: point }] },
      true,
    ],
    ['a possible location', { possibleLocations: [{ map, positions: [point] }] }, true],
    ['a short outline alone', { zones: [{ map, outline: [point, point] }] }, false],
    ['a zone without a map', { zones: [{ position: point }] }, false],
    ['a location without a map', { possibleLocations: [{ positions: [point] }] }, false],
    [
      'empty lists',
      { zones: [{ map, outline: [] }], possibleLocations: [{ map, positions: [] }] },
      false,
    ],
    ['no location data', {}, false],
  ])('%s', (_shape, places, drawable) => {
    expect(hasObjectiveCoordinates({ id: 'o', ...places })).toBe(drawable);
  });
  it('rejects malformed location data', () => {
    const malformed = {
      id: 'o',
      zones: [null],
      possibleLocations: { map, positions: [point] },
    } as unknown as TaskObjective;
    expect(hasObjectiveCoordinates(malformed)).toBe(false);
  });
});
describe('getObjectiveMapIds', () => {
  const objectiveMaps = {
    'task-1': [
      { objectiveID: 'obj-1', mapID: 'customs' },
      { objectiveID: 'obj-2', mapID: 'woods' },
      { objectiveID: 'obj-1', mapID: 'shoreline' },
    ],
    'task-2': [{ objectiveID: 'obj-2', mapID: '' }],
  };
  const possibleLocations = [
    { map: { id: 'interchange' }, positions: [point] },
    { map: { id: 'reserve' }, positions: [point] },
  ];
  it('lists the maps of every zone, then of every possible location', () => {
    const zones = [
      { map: { id: 'factory' }, position: point },
      {},
      { map: { id: 'lab' }, outline: [point, point, point] },
    ];
    expect(
      getObjectiveMapIds({ id: 'obj-1', taskId: 'task-1', zones, possibleLocations }, objectiveMaps)
    ).toEqual(['factory', 'lab', 'interchange', 'reserve']);
    expect(getObjectiveMapIds({ id: 'o', taskId: 't', zones: [{}], possibleLocations })).toEqual([
      'interchange',
      'reserve',
    ]);
  });
  it('skips maps without a marker position or an id', () => {
    const zones = [
      { map: { id: '' }, position: point },
      { map: { id: 'woods' } },
      { map: { id: 'factory' }, outline: [point, point] },
    ];
    const places = [
      { map: { id: 'lab' }, positions: [] },
      { map: { id: 'reserve' } },
      { map: { id: 'customs' }, positions: [point] },
    ];
    expect(getObjectiveMapIds({ id: 'o', taskId: 't', zones, possibleLocations: places })).toEqual([
      'customs',
    ]);
  });
  it('falls back to listed maps only with a complete GPS point for this objective', () => {
    const objective = { id: 'obj-1', taskId: 'task-1', possibleLocations: [{}] };
    const gps = { 'task-1': [{ objectiveID: 'obj-1', x: 0, y: 0 }] };
    expect(getObjectiveMapIds(objective, objectiveMaps)).toEqual([]);
    expect(getObjectiveMapIds({ ...objective, id: 'obj-2' }, objectiveMaps, gps)).toEqual([]);
    expect(getObjectiveMapIds(objective, objectiveMaps, gps)).toEqual(['customs', 'shoreline']);
  });
  it('has no map without a task, a known location or a listed map id', () => {
    expect(
      getObjectiveMapIds({ id: 'obj-1', zones: [{ map: { id: 'factory' }, position: point }] })
    ).toEqual([]);
    expect(getObjectiveMapIds({ id: 'obj-2', taskId: 'task-2' }, objectiveMaps)).toEqual([]);
    expect(getObjectiveMapIds({ id: 'obj-9', taskId: 'task-1' }, objectiveMaps)).toEqual([]);
    expect(getObjectiveMapIds({ id: 'obj-1', taskId: 'task-1' })).toEqual([]);
  });
});
