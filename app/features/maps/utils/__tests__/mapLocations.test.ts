import { describe, expect, it } from 'vitest';
import {
  findObjectiveMapInfo,
  getDrawableObjectiveMapIds,
  getObjectiveMapId,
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
  it('rejects a missing axis even when the other coordinate is zero', () => {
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
describe('getDrawableObjectiveMapIds', () => {
  const outline = [point, { x: 2, y: 2, z: 3 }, { x: 2, y: 2, z: 4 }];
  it('collects unique map IDs from drawable zones and possible locations in priority order', () => {
    const objective: TaskObjective = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [
        { map: { id: 'lab' }, outline },
        { map: { id: 'lab-dark' }, position: point },
        { map: { id: 'empty-zone' }, outline: [point, point] },
        { map: { id: 'lab' }, outline },
      ],
      possibleLocations: [
        { map: { id: 'lab-dark' }, positions: [point] },
        { map: { id: 'woods' }, positions: [point] },
        { map: { id: 'empty-loc' }, positions: [] },
      ],
    };
    expect(getDrawableObjectiveMapIds(objective)).toEqual(['lab', 'lab-dark', 'woods']);
  });
  it('requires both GPS axes for listed maps even without direct map entries', () => {
    const multiMaps = {
      'task-1': [
        { objectiveID: 'obj-1', mapID: 'lab' },
        { objectiveID: 'obj-1', mapID: 'lab-dark' },
        { objectiveID: 'obj-1', mapID: '' },
      ],
    };
    const objective = { id: 'obj-1', taskId: 'task-1' };
    expect(getDrawableObjectiveMapIds(objective, multiMaps)).toEqual([]);
    const gps = { 'task-1': [{ objectiveID: 'obj-1', x: 0, y: 0 }] };
    expect(getDrawableObjectiveMapIds(objective, multiMaps, gps)).toEqual(['lab', 'lab-dark']);
  });
  it('includes listed maps alongside direct locations only when GPS has both x and y', () => {
    const multiMaps = {
      'task-1': [
        { objectiveID: 'obj-1', mapID: 'lab' },
        { objectiveID: 'obj-1', mapID: 'lab-dark' },
      ],
    };
    const objective: TaskObjective = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [{ map: { id: 'lab' }, outline }],
    };
    expect(getDrawableObjectiveMapIds(objective, multiMaps)).toEqual(['lab']);
    expect(
      getDrawableObjectiveMapIds(objective, multiMaps, {
        'task-1': [{ objectiveID: 'obj-1', x: 10 }],
      })
    ).toEqual(['lab']);
    expect(
      getDrawableObjectiveMapIds(objective, multiMaps, {
        'task-1': [{ objectiveID: 'obj-1', x: 10, y: 20 }],
      })
    ).toEqual(['lab', 'lab-dark']);
  });
  it('returns an empty list without a task ID or with malformed location arrays', () => {
    expect(
      getDrawableObjectiveMapIds({ id: 'obj-1', zones: [{ map: { id: 'lab' }, outline }] })
    ).toEqual([]);
    const malformed = {
      id: 'obj-1',
      taskId: 'task-1',
      zones: [null],
      possibleLocations: { map: { id: 'lab' } },
    } as unknown as TaskObjective;
    expect(getDrawableObjectiveMapIds(malformed)).toEqual([]);
  });
});
