import { describe, expect, it } from 'vitest';
import { actions, defaultState } from '@/stores/progressState';
import { resolveInitialSyncState } from '@/stores/tarkov/initialSyncState';
import { hasProgress, mergeProgressData } from '@/stores/tarkov/progressMerge';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
const id = '6512ea46f7a078264a4376e4';
const other = '6512ea46f7a078264a4376e5';
describe('achievement progress', () => {
  it('retains only valid records across reload and counts achievement-only progress', () => {
    const entry = { complete: true, timestamp: 10 };
    const pvp = sanitizeOwnedProgressData({
      achievements: {
        [id]: { ...entry, extra: true },
        [other]: { complete: 'yes' },
        constructor: entry,
      },
    });
    expect(pvp.achievements).toEqual({ [id]: entry });
    expect(hasProgress({ pvp })).toBe(true);
  });
  it('keeps a newer uncheck and unrelated entries across devices', () => {
    const entry = { complete: true, timestamp: 10 };
    const clear = { complete: false, timestamp: 11 };
    const a = { ...defaultState.pvp, achievements: { [id]: clear } };
    const b = { ...defaultState.pvp, achievements: { [id]: entry, [other]: entry } };
    expect(mergeProgressData(a, b).achievements).toEqual({ [id]: clear, [other]: entry });
  });
  it.each([
    { localClock: 30, remoteClock: 20, expectedComplete: false },
    { localClock: 20, remoteClock: 30, expectedComplete: true },
  ])(
    'uses the preferred startup snapshot to break achievement ties ($localClock, $remoteClock)',
    ({ localClock, remoteClock, expectedComplete }) => {
      const local = structuredClone(defaultState);
      const remote = structuredClone(defaultState);
      local.pvp.achievements = {
        [id]: { complete: false, timestamp: 10 },
        [other]: { complete: false, timestamp: 9 },
      };
      remote.pvp.achievements = {
        [id]: { complete: true, timestamp: 10 },
        [other]: { complete: true, timestamp: 11 },
      };
      const merged = resolveInitialSyncState(local, remote, localClock, remoteClock, 1, 1);
      expect(merged.pvp.achievements).toEqual({
        [id]: { complete: expectedComplete, timestamp: 10 },
        [other]: { complete: true, timestamp: 11 },
      });
    }
  );
  it('merges verified imports additively into their own mode and allows manual changes', () => {
    const state = structuredClone(defaultState);
    actions.setAchievement.call(state, id, true);
    const saved = structuredClone(state.pvp.achievements);
    actions.mergeImportedAchievements.call(state, 'pve', [other, 'invalid']);
    actions.mergeImportedAchievements.call(state, 'pvp', [id]);
    expect(state.pvp.achievements).toEqual(saved);
    expect(Object.keys(state.pve.achievements ?? {})).toEqual([other]);
    actions.setAchievement.call(state, id, false);
    expect(state.pvp.achievements?.[id]?.complete).toBe(false);
    expect(state.pvp.achievements?.[id]?.timestamp).toBeGreaterThan(saved?.[id]?.timestamp ?? 0);
  });
});
