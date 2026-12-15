import { describe, it, expect } from 'vitest';
import { storyMarks, storyStatusMatches } from '@/features/maps/storyLayer';
import { getMarksHash } from '@/features/maps/utils/marksHash';
const maps = [
  { id: 'a', name: 'Woods' },
  { id: 'b', name: 'Customs' },
];
const point = { x: 1, y: 2, z: 3 };
const markers = (status: string, search = '', map = 'a', complete = status === 'completed') =>
  storyMarks(
    [
      {
        chapter: { id: 'batya', name: 'Batya' },
        objective: {
          complete,
          id: 'patch',
          description: 'Squad patch',
          possibleLocations: [
            { map: maps[0], positions: [point, { ...point, x: 5 }, { ...point, z: NaN }] },
            { map: maps[1], positions: [point] },
          ],
        },
        status,
      },
    ] as Parameters<typeof storyMarks>[0],
    map,
    search,
    maps
  );
describe('story map layer', () => {
  it('keeps every local spawn under one completion and counts alternatives across maps', () => {
    const rows = markers('available');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.possibleLocations?.map((l) => l.positions?.[0]?.x)).toEqual([1, 5]);
    expect(rows[0]?.story).toMatchObject({ count: 3, mapNames: ['Woods', 'Customs'] });
    expect(markers('available', '', 'b')[0]?.id).toBe(rows[0]?.id);
  });
  it('hides excluded branches, missing maps and unrelated searches', () => {
    expect(markers('excluded')).toEqual([]);
    expect(markers('locked', 'batya')).toHaveLength(1);
    expect(markers('locked', 'other')).toEqual([]);
    expect(markers('available', '', 'nowhere')).toEqual([]);
  });
  it('does not infer a pickup from chapter completion alone', () => {
    expect(markers('completed', '', 'a', false)).toEqual([]);
  });
  it.each([
    ['available', ['available']],
    ['locked', ['locked', 'uncertain']],
    ['all', ['available', 'locked', 'uncertain', 'completed']],
    ['completed', ['completed']],
    ['failed', []],
  ] as const)('matches only the expected storyline steps for %s', (view, expected) => {
    const candidates = ['available', 'locked', 'uncertain', 'completed', 'excluded'].flatMap(
      (status) => markers(status)
    );
    expect(
      candidates
        .filter((mark) => storyStatusMatches(mark.story.status, view))
        .map((mark) => mark.story.status)
    ).toEqual(expected);
  });
  it('invalidates popups when availability changes without changing coordinates', () => {
    expect(getMarksHash(markers('uncertain'), 'a')).not.toBe(getMarksHash(markers('locked'), 'a'));
  });
});
