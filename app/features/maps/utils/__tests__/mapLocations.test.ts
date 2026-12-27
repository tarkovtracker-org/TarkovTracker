import { describe, expect, it } from 'vitest';
import {
  findObjectiveMapInfo,
  getObjectiveMapId,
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
  it('needs an x or a y coordinate', () => {
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'x-only', taskId: 'task-1' })).toBe(true);
    expect(hasObjectiveGpsPoint(objectiveGps, { id: 'y-only', taskId: 'task-1' })).toBe(true);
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
  it('accepts zones with an outline or possible locations with positions', () => {
    expect(hasObjectiveCoordinates({ id: 'o', zones: [{}, { outline: [point] }] })).toBe(true);
    expect(hasObjectiveCoordinates({ id: 'o', possibleLocations: [{ positions: [point] }] })).toBe(
      true
    );
  });
  it('rejects empty, missing or malformed location data', () => {
    expect(hasObjectiveCoordinates({ id: 'o' })).toBe(false);
    expect(
      hasObjectiveCoordinates({
        id: 'o',
        zones: [{ outline: [] }, { position: point }],
        possibleLocations: [{ positions: [] }, {}],
      })
    ).toBe(false);
    const malformed = {
      id: 'o',
      zones: [null],
      possibleLocations: { positions: [point] },
    } as unknown as TaskObjective;
    expect(hasObjectiveCoordinates(malformed)).toBe(false);
  });
});
describe('getObjectiveMapId', () => {
  it("uses the first zone's map, then the first possible location's map", () => {
    const zones = [{ map: { id: 'factory' } }, { map: { id: 'woods' } }];
    const possibleLocations = [{ map: { id: 'interchange' } }];
    expect(getObjectiveMapId({ id: 'o', taskId: 't', zones, possibleLocations })).toBe('factory');
    expect(getObjectiveMapId({ id: 'o', taskId: 't', zones: [{}], possibleLocations })).toBe(
      'interchange'
    );
    expect(getObjectiveMapId({ id: 'o', taskId: 't', zones: [], possibleLocations })).toBe(
      'interchange'
    );
  });
  it('falls back to the map listed for the objective', () => {
    expect(getObjectiveMapId({ id: 'obj-1', taskId: 'task-1' }, objectiveMaps)).toBe('customs');
    expect(
      getObjectiveMapId({ id: 'obj-1', taskId: 'task-1', possibleLocations: [{}] }, objectiveMaps)
    ).toBe('customs');
  });
  it('has no map without a task, a known location or a listed map id', () => {
    expect(getObjectiveMapId({ id: 'obj-1', zones: [{ map: { id: 'factory' } }] })).toBeNull();
    expect(getObjectiveMapId({ id: 'obj-2', taskId: 'task-2' }, objectiveMaps)).toBeNull();
    expect(getObjectiveMapId({ id: 'obj-9', taskId: 'task-1' }, objectiveMaps)).toBeNull();
    expect(getObjectiveMapId({ id: 'obj-1', taskId: 'task-1' })).toBeNull();
  });
});
describe('getObjectiveMapIds', () => {
  it('collects unique map IDs across zones and possible locations in priority order', () => {
    const objective: TaskObjective = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [{ map: { id: 'lab' } }, { map: { id: 'lab-dark' } }, { map: { id: 'lab' } }],
      possibleLocations: [{ map: { id: 'lab-dark' } }, { map: { id: 'woods' } }],
    };
    expect(getObjectiveMapIds(objective)).toEqual(['lab', 'lab-dark', 'woods']);
  });
  it('collects all listed maps when an objective has no direct location maps', () => {
    const multiMaps = {
      'task-1': [
        { objectiveID: 'obj-1', mapID: 'lab' },
        { objectiveID: 'obj-1', mapID: 'lab-dark' },
        { objectiveID: 'obj-1', mapID: '' },
      ],
    };
    expect(getObjectiveMapIds({ id: 'obj-1', taskId: 'task-1' }, multiMaps)).toEqual([
      'lab',
      'lab-dark',
    ]);
  });
  it('includes listed maps alongside direct locations only when GPS coordinates exist', () => {
    const multiMaps = {
      'task-1': [
        { objectiveID: 'obj-1', mapID: 'lab' },
        { objectiveID: 'obj-1', mapID: 'lab-dark' },
      ],
    };
    const objective: TaskObjective = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [{ map: { id: 'lab' } }],
    };
    expect(getObjectiveMapIds(objective, multiMaps)).toEqual(['lab']);
    expect(
      getObjectiveMapIds(objective, multiMaps, {
        'task-1': [{ objectiveID: 'obj-1', x: 10, y: 20 }],
      })
    ).toEqual(['lab', 'lab-dark']);
  });
  it('returns an empty list without a task ID or with malformed location arrays', () => {
    expect(getObjectiveMapIds({ id: 'obj-1', zones: [{ map: { id: 'lab' } }] })).toEqual([]);
    const malformed = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [null],
      possibleLocations: { map: { id: 'lab' } },
    } as unknown as TaskObjective;
    expect(getObjectiveMapIds(malformed)).toEqual([]);
  });
});
