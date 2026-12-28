import { describe, expect, it, vi } from 'vitest';
import { ACTIVE_SEASON } from '@/utils/constants';
import {
  picksBySeason,
  readModifierIds,
  resolveSeasonPicks,
  samePicks,
  seasonPicksPath,
} from '@/utils/seasonPicks';
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    ACTIVE_SEASON: {
      number: 2,
      startsAt: '2026-12-26T07:00:00.000Z',
      endsAt: '2027-06-30T09:00:00.000Z',
    },
    ACTIVE_SEASON_NUMBER: 2,
  };
});
const pick = 'a'.repeat(24);
const other = 'b'.repeat(24);
const noInsurance = '69c41a19cd28c936320a7523';
const seasonOneRule = '69c41a86383fc5c9ad03f3d5';
const seasonTwoRule = '6acc9ac83e6ce6f2e705a42d';
const inSeasonTwo = Date.parse(ACTIVE_SEASON.startsAt!);
describe('readModifierIds', () => {
  it('keeps valid IDs once and tells a missing list from an empty one', () => {
    expect(readModifierIds([pick, pick, 'preview:x', 7, null, other])).toEqual([pick, other]);
    expect(readModifierIds([])).toEqual([]);
    expect(readModifierIds(null)).toBeUndefined();
    expect(readModifierIds({ [pick]: true })).toBeUndefined();
  });
});
describe('resolveSeasonPicks', () => {
  it.each([
    [1, seasonOneRule, inSeasonTwo],
    [2, seasonTwoRule, null],
  ])(
    'trusts a Season %i rule over the capture time and removes the rules',
    (season, rule, time) => {
      expect(resolveSeasonPicks([noInsurance, rule, pick, other], time)).toEqual({
        season,
        ids: [pick, other],
      });
    }
  );
  it('uses the capture time only when no rule names the season', () => {
    expect(resolveSeasonPicks([noInsurance, pick], inSeasonTwo)).toEqual({
      season: 2,
      ids: [pick],
    });
    expect(resolveSeasonPicks([pick], inSeasonTwo - 1)).toBeNull();
    expect(resolveSeasonPicks([pick], null)).toBeNull();
  });
  it('has nothing to import without personal picks', () => {
    expect(resolveSeasonPicks(undefined, inSeasonTwo)).toBeNull();
    expect(resolveSeasonPicks([], inSeasonTwo)).toBeNull();
    expect(resolveSeasonPicks([noInsurance, seasonTwoRule], inSeasonTwo)).toBeNull();
  });
});
describe('picksBySeason', () => {
  it('skips malformed rows and seasons without picks', () => {
    expect(
      picksBySeason([
        { season: 1, modifier_ids: [pick, 'bad'] },
        { season: 2, modifier_ids: [] },
        { season: '3', modifier_ids: [pick] },
        null,
      ])
    ).toEqual({ 1: [pick] });
    expect(picksBySeason({ season: 1 })).toEqual({});
  });
});
it('links each season to the view that shows it', () => {
  expect(seasonPicksPath(1, [pick, other])).toBe(
    `/resources/seasonal-modifiers?kord=${pick},${other}`
  );
  expect(seasonPicksPath(2, [pick])).toBe(`/resources/seasonal-modifiers?untar=${pick}`);
});
it('compares picks without regard to order', () => {
  expect(samePicks([pick, other], [other, pick])).toBe(true);
  expect(samePicks([pick], [pick, other])).toBe(false);
  expect(samePicks([pick], [other])).toBe(false);
});
