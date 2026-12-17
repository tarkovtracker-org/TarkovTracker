import { describe, expect, it } from 'vitest';
import { inferObjectiveType, normalizeObjectiveList } from '@/server/utils/objectiveTypeInferrer';
describe('objectiveTypeInferrer', () => {
  it('prefers composite prefix matches over shorter prefixes', () => {
    expect(inferObjectiveType({ description: 'Find and hand over the item' })).toBe('giveItem');
    expect(inferObjectiveType({ description: 'Find the item' })).toBe('findItem');
  });
  it('maps known prefixes to expected objective types', () => {
    const cases: Array<[string, string]> = [
      ['Hand over the item', 'giveItem'],
      ['Launch the flare', 'useItem'],
      ['Locate the convoy', 'visit'],
      ['Mark the objective', 'mark'],
      ['Eat the snack', 'useItem'],
    ];
    for (const [description, expected] of cases) {
      expect(inferObjectiveType({ description })).toBe(expected);
    }
  });
  it('returns undefined for empty string description', () => {
    expect(inferObjectiveType({ description: '' })).toBeUndefined();
  });
  it('returns undefined for undefined description', () => {
    expect(inferObjectiveType({ description: undefined })).toBeUndefined();
  });
  it('returns undefined for descriptions that match no known prefix', () => {
    expect(inferObjectiveType({ description: 'Random text with no match' })).toBeUndefined();
    expect(inferObjectiveType({ description: 'xyz123 unknown prefix' })).toBeUndefined();
  });
  it('handles leading, trailing, and multiple spaces', () => {
    expect(inferObjectiveType({ description: '  Find the item  ' })).toBe('findItem');
    expect(inferObjectiveType({ description: 'Find   the item' })).toBe('findItem');
  });
  it('handles different casing in descriptions', () => {
    expect(inferObjectiveType({ description: 'FIND the item' })).toBe('findItem');
    expect(inferObjectiveType({ description: 'find THE ITEM' })).toBe('findItem');
    expect(inferObjectiveType({ description: 'FiNd AnD hAnD oVeR the item' })).toBe('giveItem');
  });
  it('handles very long description strings without crashing', () => {
    const longDescription = 'Find the item ' + 'a'.repeat(10000);
    expect(() => inferObjectiveType({ description: longDescription })).not.toThrow();
    expect(inferObjectiveType({ description: longDescription })).toBe('findItem');
  });
  it('keeps an explicit type and ignores an empty one', () => {
    expect(inferObjectiveType({ type: ' shoot ', description: 'Find the item' })).toBe(' shoot ');
    expect(inferObjectiveType({ type: '', description: 'Find the item' })).toBe('findItem');
    expect(inferObjectiveType({ type: 7, description: 'Find the item' })).toBe('findItem');
  });
  it.each([
    [{ id: 'marker-id' }, 'mark'],
    [{ type: 'marker' }, 'mark'],
    [{ position: { x: 1, y: -2.5, z: 0 } }, 'mark'],
    [{ id: '   ', type: '' }, 'findItem'],
    [{ position: { x: 1, y: 2 } }, 'findItem'],
    [{ position: { x: 1, y: Number.NaN, z: 3 } }, 'findItem'],
    [{ position: { x: '1', y: 2, z: 3 } }, 'findItem'],
    [{ position: [1, 2, 3] }, 'findItem'],
    ['marker-id', 'findItem'],
    [null, 'findItem'],
  ])('uses a marker item %j only when it is valid', (markerItem, expected) => {
    expect(inferObjectiveType({ markerItem, description: 'Find the item' })).toBe(expected);
  });
  it.each([
    ['Plant the beacon', 'plantQuestItem', 'plantItem'],
    ['Hand over the letter', 'giveQuestItem', 'giveItem'],
    ['Find the folder', 'findQuestItem', 'findItem'],
    ['Locate the room', 'visit', 'visit'],
  ])('maps %s to its quest item variant', (description, questType, itemType) => {
    expect(inferObjectiveType({ description, questItem: { id: 'quest' } })).toBe(questType);
    expect(inferObjectiveType({ description, questItem: 'quest' })).toBe(itemType);
  });
  it('normalizes objective lists with resolved descriptions', () => {
    const resolveText = (value: string) =>
      value === '@tt:key' ? 'Find in raid: found in raid' : value;
    expect(
      normalizeObjectiveList(
        [{ description: '@tt:key' }, { type: 'mark', foundInRaid: true }, 'raw'],
        resolveText
      )
    ).toEqual([
      { description: '@tt:key', type: 'findItem', foundInRaid: true },
      { type: 'mark', foundInRaid: true },
      'raw',
    ]);
    expect(normalizeObjectiveList('not-a-list')).toBe('not-a-list');
  });
});
