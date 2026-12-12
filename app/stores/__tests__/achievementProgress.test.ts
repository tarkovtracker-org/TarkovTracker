import { describe, expect, it } from 'vitest';
import { actions, defaultState } from '@/stores/progressState';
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
