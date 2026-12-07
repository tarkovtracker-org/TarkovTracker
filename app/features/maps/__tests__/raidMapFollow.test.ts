import { describe, expect, it } from 'vitest';
import { raidMapTrigger, resolveRaidMap } from '@/features/maps/utils/raidMapFollow';
const customs = {
  id: 'customs-id',
  name: 'Customs',
  nameId: 'bigmap',
  scenePath: 'maps/customs_preset.bundle',
};
const groundZero = { id: 'gz', name: 'Ground Zero', nameId: 'Sandbox' };
const expert = { id: 'gz-expert', name: 'Ground Zero (21+)', nameId: 'Sandbox_high' };
const catalog = [customs, groundZero, expert];
const rendered = [customs, { ...groundZero, mergedIds: ['gz', 'gz-expert'] }];
describe('live raid map following', () => {
  it('resolves both live log identifiers and an alternate ID on a merged map', () => {
    expect(resolveRaidMap('BIGMAP', catalog, rendered)).toBe('customs-id');
    expect(resolveRaidMap('maps/customs_preset.bundle', catalog, rendered)).toBe('customs-id');
    expect(resolveRaidMap('Sandbox_high', catalog, rendered)).toBe('gz');
  });
  it('does not substitute another map for an unknown or unavailable location', () => {
    expect(resolveRaidMap('unknown', catalog, rendered)).toBeUndefined();
    expect(resolveRaidMap('bigmap', catalog, [{ ...customs, unavailable: true }])).toBeUndefined();
  });
  it('requires opt-in and a screenshot from this raid when using screenshot mode', () => {
    const raid = { location: 'Woods', raidId: 'ABC123', startedAt: 100 };
    expect(raidMapTrigger('off', raid, 102)).toBeNull();
    expect(raidMapTrigger('raid_start', raid)).toBe('raid:ABC123:100');
    expect(raidMapTrigger('screenshot', raid)).toBeNull();
    expect(raidMapTrigger('screenshot', raid, 99)).toBeNull();
    expect(raidMapTrigger('screenshot', raid, 101)).toBe('screenshot:ABC123:101');
  });
});
