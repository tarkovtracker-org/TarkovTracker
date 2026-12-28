import { beforeEach, describe, expect, it, vi } from 'vitest';
import { objectiveHasMapLocation } from '@/features/tasks/task-objective-helpers';
import type { TaskObjective } from '@/types/tarkov';
const metadataStore = vi.hoisted(() => ({
  objectiveMaps: {} as Record<string, Array<{ objectiveID: string; mapID: string }>>,
  objectiveGPS: {} as Record<string, Array<{ objectiveID: string; x?: number; y?: number }>>,
}));
const useMetadataStore = vi.hoisted(() => vi.fn(() => metadataStore));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore }));
const point = { x: 1, y: 2, z: 3 };
const map = { id: 'customs' };
const drawnZone = { map, outline: [point, point, point] };
describe('objectiveHasMapLocation', () => {
  beforeEach(() => {
    useMetadataStore.mockClear();
    metadataStore.objectiveMaps = { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] };
    metadataStore.objectiveGPS = { 'task-1': [{ objectiveID: 'obj-1', x: 10, y: 0 }] };
  });
  it('never offers objectives that have no place on a map', () => {
    for (const type of ['giveItem', 'traderLevel', 'skill', 'buildWeapon']) {
      const objective = { id: 'obj-1', taskId: 'task-1', type, zones: [drawnZone] };
      expect(objectiveHasMapLocation(objective)).toBe(false);
    }
    expect(useMetadataStore).not.toHaveBeenCalled();
  });
  it('checks the full objective instead of the basic one when given', () => {
    const basic: TaskObjective = { id: 'obj-1', type: 'visit' };
    expect(objectiveHasMapLocation(basic, { id: 'obj-1', zones: [drawnZone] })).toBe(true);
    expect(objectiveHasMapLocation(basic, { id: 'obj-1', type: 'giveItem' })).toBe(false);
  });
  it('accepts zone outlines or possible-location positions without the store', () => {
    expect(objectiveHasMapLocation({ id: 'obj-9', zones: [drawnZone] })).toBe(true);
    expect(
      objectiveHasMapLocation({ id: 'obj-9', possibleLocations: [{ map, positions: [point] }] })
    ).toBe(true);
    expect(useMetadataStore).not.toHaveBeenCalled();
  });
  it('needs a task to fall back to GPS points', () => {
    expect(objectiveHasMapLocation({ id: 'obj-1', zones: [{ outline: [] }] })).toBe(false);
    expect(useMetadataStore).not.toHaveBeenCalled();
  });
  it('falls back to a GPS point when the objective is listed on a map', () => {
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' })).toBe(true);
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' }, { id: 'obj-1' })).toBe(true);
    expect(objectiveHasMapLocation({ id: 'obj-1' }, { id: 'obj-1', taskId: 'task-1' })).toBe(true);
  });
  it("looks up the basic objective's id in the store lists", () => {
    expect(objectiveHasMapLocation({ id: 'obj-1' }, { id: 'obj-full', taskId: 'task-1' })).toBe(
      true
    );
    expect(objectiveHasMapLocation({ id: 'obj-full' }, { id: 'obj-1', taskId: 'task-1' })).toBe(
      false
    );
  });
  it('needs both a map listing and a complete GPS point', () => {
    metadataStore.objectiveGPS = { 'task-1': [{ objectiveID: 'obj-1' }] };
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' })).toBe(false);
    metadataStore.objectiveGPS = { 'task-1': [{ objectiveID: 'obj-1', y: 0 }] };
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' })).toBe(false);
    metadataStore.objectiveGPS = { 'task-1': [{ objectiveID: 'obj-1', x: 0, y: 0 }] };
    metadataStore.objectiveMaps = { 'task-1': [] };
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' })).toBe(false);
    metadataStore.objectiveMaps = { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] };
    metadataStore.objectiveGPS = {};
    expect(objectiveHasMapLocation({ id: 'obj-1', taskId: 'task-1' })).toBe(false);
  });
});
