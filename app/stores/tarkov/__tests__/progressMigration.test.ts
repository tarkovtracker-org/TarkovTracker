import { describe, expect, it } from 'vitest';
import { defaultState, type UserState } from '@/stores/progressState';
import { needsGameModeMigration } from '@/stores/tarkov/progressMigration';
const state = (overrides: Record<string, unknown>): UserState =>
  ({ ...structuredClone(defaultState), ...overrides }) as UserState;
describe('needsGameModeMigration', () => {
  it('accepts the mode-aware structure', () => {
    expect(needsGameModeMigration(state({}))).toBe(false);
    expect(needsGameModeMigration(state({ currentGameMode: 'pve' }))).toBe(false);
  });
  it.each(['pvp', 'pve', 'seasonal'])('migrates state without a %s bucket', (mode) => {
    expect(needsGameModeMigration(state({ [mode]: undefined }))).toBe(true);
    expect(needsGameModeMigration(state({ [mode]: null }))).toBe(true);
  });
  it('migrates state without a selected mode', () => {
    expect(needsGameModeMigration(state({ currentGameMode: '' }))).toBe(true);
    expect(needsGameModeMigration(state({ currentGameMode: undefined }))).toBe(true);
  });
  it('migrates a top-level legacy level only while PvP has no level', () => {
    const pvp = structuredClone(defaultState.pvp);
    expect(needsGameModeMigration(state({ level: 12, pvp: { ...pvp, level: 0 } }))).toBe(true);
    expect(needsGameModeMigration(state({ level: 12, pvp: { ...pvp, level: 3 } }))).toBe(false);
    expect(needsGameModeMigration(state({ level: undefined, pvp: { ...pvp, level: 0 } }))).toBe(
      false
    );
    expect(needsGameModeMigration(state({ level: null, pvp: { ...pvp, level: 0 } }))).toBe(true);
  });
});
