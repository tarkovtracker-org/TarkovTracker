import { describe, expect, it } from 'vitest';
import { actions, defaultState } from '@/stores/progressState';
import {
  buildPrestigeResetData,
  isFuturePrestigeStart,
  PRESTIGE_START_FUTURE_ALLOWANCE_MS,
  prestigeArchiveStartError,
  readPrestigeStartedAt,
  resolveNextPrestige,
} from '@/stores/tarkov/prestige';
import { mergePreferringSingleValues, mergeProgressData } from '@/stores/tarkov/progressMerge';
import type { UserProgressData } from '@/types/progress';
const START = Date.UTC(2026, 11, 1, 18, 30, 0);
const mode = (overrides: Partial<UserProgressData> = {}): UserProgressData => ({
  ...structuredClone(defaultState.pvp),
  ...overrides,
});
describe('prestige start time helpers', () => {
  it('clears the start time only when the store action changes the level', () => {
    const state = structuredClone(defaultState);
    state.pvp.prestigeLevel = 1;
    state.pvp.prestigeStartedAt = START;
    actions.setPrestigeLevel.call(state, 1);
    expect(state.pvp.prestigeStartedAt).toBe(START);
    actions.setPrestigeLevel.call(state, 2);
    expect(state.pvp).toMatchObject({ prestigeLevel: 2, prestigeStartedAt: 0 });
  });
  it('reads a start time only for a prestige run that has one', () => {
    expect(readPrestigeStartedAt(mode({ prestigeLevel: 1, prestigeStartedAt: START }))).toBe(START);
    expect(readPrestigeStartedAt(mode({ prestigeLevel: 0, prestigeStartedAt: START }))).toBeNull();
    expect(readPrestigeStartedAt(mode({ prestigeLevel: 2, prestigeStartedAt: 0 }))).toBeNull();
    expect(readPrestigeStartedAt(undefined)).toBeNull();
  });
  it('reads future and out-of-range start times as unset', () => {
    const now = START + 3_600_000;
    expect(
      readPrestigeStartedAt(mode({ prestigeLevel: 1, prestigeStartedAt: now + 86_400_000 }), now)
    ).toBeNull();
    expect(
      readPrestigeStartedAt(
        mode({ prestigeLevel: 1, prestigeStartedAt: Number.MAX_SAFE_INTEGER }),
        now
      )
    ).toBeNull();
    expect(readPrestigeStartedAt(mode({ prestigeLevel: 1, prestigeStartedAt: START }), now)).toBe(
      START
    );
  });
  it('steps one level by default and accepts a higher explicit target', () => {
    expect(resolveNextPrestige(0)).toBe(1);
    expect(resolveNextPrestige(1, 3)).toBe(3);
    expect(resolveNextPrestige(1, 99)).toBe(6);
  });
  it('rejects archives that would not move the level forward', () => {
    expect(() => resolveNextPrestige(6)).toThrow('Maximum prestige level reached.');
    expect(() => resolveNextPrestige(2, 1)).toThrow(
      'Target prestige level must be above the current level.'
    );
  });
  it('allows a few minutes of clock skew but no later', () => {
    expect(isFuturePrestigeStart(START + PRESTIGE_START_FUTURE_ALLOWANCE_MS, START)).toBe(false);
    expect(isFuturePrestigeStart(START + PRESTIGE_START_FUTURE_ALLOWANCE_MS + 1, START)).toBe(true);
  });
  it('gives the reset run its own start time and drops the previous one', () => {
    const previous = mode({ prestigeLevel: 1, prestigeStartedAt: START - 1000, level: 50 });
    expect(buildPrestigeResetData(previous, 2, START)).toMatchObject({
      level: 1,
      prestigeLevel: 2,
      prestigeStartedAt: START,
    });
    expect(buildPrestigeResetData(previous, 2).prestigeStartedAt).toBe(0);
  });
});
describe('prestige start time merging', () => {
  it('keeps a set start time when another copy at the same level has none', () => {
    const local = mode({ prestigeLevel: 1, prestigeStartedAt: START });
    const remote = mode({ prestigeLevel: 1, prestigeStartedAt: 0 });
    expect(mergeProgressData(local, remote).prestigeStartedAt).toBe(START);
    expect(mergeProgressData(remote, local).prestigeStartedAt).toBe(START);
  });
  it('prefers the remote time when both copies at the same level have one', () => {
    const local = mode({ prestigeLevel: 1, prestigeStartedAt: START });
    const remote = mode({ prestigeLevel: 1, prestigeStartedAt: START + 60_000 });
    expect(mergeProgressData(local, remote).prestigeStartedAt).toBe(START + 60_000);
  });
  it('keeps the local value when an older remote copy has no key', () => {
    const local = mode({ prestigeLevel: 1, prestigeStartedAt: START });
    const remote = mode({ prestigeLevel: 1 });
    Reflect.deleteProperty(remote, 'prestigeStartedAt');
    expect(mergeProgressData(local, remote).prestigeStartedAt).toBe(START);
  });
  it('never pairs the merged prestige level with a lower level start time', () => {
    const lower = mode({ prestigeLevel: 1, prestigeStartedAt: START });
    const higher = mode({ prestigeLevel: 2, prestigeStartedAt: 0 });
    expect(mergeProgressData(lower, higher)).toMatchObject({
      prestigeLevel: 2,
      prestigeStartedAt: 0,
    });
    expect(mergeProgressData(higher, lower).prestigeStartedAt).toBe(0);
  });
  it('lets a newer reset epoch replace the start time', () => {
    const local = mode({ prestigeLevel: 1, prestigeStartedAt: START, progressEpoch: 1 });
    const remote = mode({ prestigeLevel: 2, prestigeStartedAt: START + 5, progressEpoch: 2 });
    expect(mergeProgressData(local, remote).prestigeStartedAt).toBe(START + 5);
    expect(mergeProgressData(remote, local).prestigeStartedAt).toBe(START + 5);
  });
  it('applies the same rule when merging two copies of one mode', () => {
    const other = mode({ prestigeLevel: 1, prestigeStartedAt: START });
    const preferred = mode({ prestigeLevel: 1, prestigeStartedAt: 0 });
    expect(mergePreferringSingleValues(other, preferred).prestigeStartedAt).toBe(START);
  });
});
describe('prestigeArchiveStartError', () => {
  const NOW = START + 86_400_000;
  it('accepts times within the skew allowance at or after the archived run start, or with no start', () => {
    expect(prestigeArchiveStartError(START, START, NOW)).toBeNull();
    expect(prestigeArchiveStartError(NOW, START, NOW)).toBeNull();
    expect(prestigeArchiveStartError(START - 1, null, NOW)).toBeNull();
    expect(
      prestigeArchiveStartError(NOW + PRESTIGE_START_FUTURE_ALLOWANCE_MS, START, NOW)
    ).toBeNull();
  });
  it('rejects a time in the future or before the archived run started', () => {
    expect(
      prestigeArchiveStartError(NOW + PRESTIGE_START_FUTURE_ALLOWANCE_MS + 1, START, NOW)
    ).toBe('future');
    expect(prestigeArchiveStartError(START - 1, START, NOW)).toBe('before_run');
  });
});
