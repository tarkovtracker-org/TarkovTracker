import { describe, expect, it } from 'vitest';
import { readLeaderboardManifest } from '@/features/leaderboards/types';
import type { LeaderboardManifest } from '@/features/leaderboards/types';
const manifest = {
  schema: 1,
  version: 'a'.repeat(24),
  published: 1796100000000,
  totals: {
    pvp: { indexed: 100, ingested: 10 },
    pve: { indexed: 0, ingested: 0 },
    seasonal: { indexed: 2, ingested: 1 },
  },
  pages: { 'pvp/pmc/kd': 1, 'pve/pmc/kd': 0 },
} satisfies LeaderboardManifest;
describe('leaderboard manifest', () => {
  it('accepts a publisher manifest with an empty board', () => {
    expect(readLeaderboardManifest(manifest)).toEqual(manifest);
  });
  it('accepts the maximum number of published pages', () => {
    const fullBoard = { ...manifest, pages: { 'pvp/pmc/kd': 10 } };
    expect(readLeaderboardManifest(fullBoard)).toEqual(fullBoard);
  });
  it('accepts the one-year eligibility marker', () => {
    expect(readLeaderboardManifest({ ...manifest, maxProfileAgeDays: 365 }).maxProfileAgeDays).toBe(
      365
    );
    for (const maxProfileAgeDays of [-1, 0, 364, 366, '365']) {
      expect(() => readLeaderboardManifest({ ...manifest, maxProfileAgeDays })).toThrow(
        'Invalid leaderboard manifest'
      );
    }
  });
  it('accepts packs that hold every ranked profile', () => {
    const full = { block: 1000, columns: ['pmc/kd'], files: { 'pvp/pmc/kd': [1800000, 40000000] } };
    expect(readLeaderboardManifest({ ...manifest, full })).toEqual({ ...manifest, full });
  });
  it.each([
    { full: { block: 0, columns: [], files: {} } },
    { full: { block: 1000, columns: [1], files: {} } },
    { full: { block: 1000, columns: [], files: { 'pvp/pmc/kd': [1] } } },
    { full: { block: 1000, columns: [], files: { 'pvp/pmc/kd': [1, 0] } } },
    { pages: undefined },
    { totals: undefined },
    { totals: { pvp: { indexed: 100, ingested: 10 } } },
    { totals: { ...manifest.totals, pvp: { indexed: -1, ingested: 0 } } },
    { pages: { 'pvp/pmc/kd': -1 } },
    { pages: { 'pvp/pmc/kd': 1.5 } },
    { pages: { 'pvp/pmc/kd': 11 } },
    { published: Number.MAX_SAFE_INTEGER },
    { published: '2026-12-01' },
  ])('rejects an invalid snapshot field %j', (changed) => {
    const input = { ...manifest, ...changed };
    expect(() => readLeaderboardManifest(input)).toThrow('Invalid leaderboard manifest');
  });
});
