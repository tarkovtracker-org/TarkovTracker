import { describe, expect, it, vi } from 'vitest';
import { defaultState } from '@/stores/progressState';
import { parseRecoveryProgress } from '@/utils/backup/parsing';
vi.mock('@/utils/constants', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/constants')>()),
  ACTIVE_SEASON_NUMBER: 2,
}));
const olderTabEdit = (stamp?: unknown): string => {
  const { seasonalSeasonNumber: _stamp, ...data } = structuredClone(defaultState);
  data.pvp.level = 40;
  data.seasonal.level = 60;
  const stamped = stamp === undefined ? data : { ...data, seasonalSeasonNumber: stamp };
  return JSON.stringify({ _userId: null, data: stamped });
};
describe('older-tab progress reviewed in Season 2', () => {
  it.each([
    ['missing', undefined],
    ['invalid', 'two'],
    ['Season 1', 1],
  ])('keeps PvP but leaves out Seasonal with a %s stamp', (_label, stamp) => {
    expect(parseRecoveryProgress(olderTabEdit(stamp))).toMatchObject({
      ok: true,
      value: { pvp: { level: 40 }, seasonal: { level: 1 }, seasonalSeasonNumber: 2 },
    });
  });
  it('keeps Seasonal stamped with the active season', () => {
    expect(parseRecoveryProgress(olderTabEdit(2))).toMatchObject({
      ok: true,
      value: { pvp: { level: 40 }, seasonal: { level: 60 } },
    });
  });
});
