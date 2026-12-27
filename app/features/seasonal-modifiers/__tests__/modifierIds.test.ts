import { describe, expect, it } from 'vitest';
import {
  isModifierId,
  liveModifierId,
  liveModifierIds,
  liveModifierPlan,
} from '@/features/seasonal-modifiers/modifierIds';
import archive from '@/server/utils/kordBreach.json';
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replaceAll("'", '')
    .replaceAll(/[^a-z0-9]+/g, '_')
    .replaceAll(/^_|_$/g, '');
describe('preview modifier IDs', () => {
  it('maps every preview modifier to its own live ID', () => {
    const ids = Object.values(liveModifierIds);
    expect(ids).toHaveLength(62);
    expect(new Set(ids).size).toBe(62);
    expect(ids.every((id) => /^[a-f0-9]{24}$/.test(id))).toBe(true);
  });
  it('gives returning modifiers the ID of the same Season 1 modifier', () => {
    const live = new Set<string>(Object.values(liveModifierIds));
    const returning = archive.filter((row) => live.has(row.id));
    expect(returning).toHaveLength(34);
    for (const row of returning) expect(liveModifierId(slugOf(row.name))).toBe(row.id);
  });
  it('converts a saved plan, merges duplicates and keeps IDs it does not know', () => {
    const { prodigy, deadline } = liveModifierIds;
    const unknown = 'preview:untar-control:removed_modifier';
    expect(
      liveModifierPlan([
        'preview:untar-control:prodigy',
        prodigy,
        unknown,
        'preview:untar-control:toString',
        'preview:untar-control:deadline',
      ])
    ).toEqual([prodigy, unknown, 'preview:untar-control:toString', deadline]);
  });
  it('accepts only live and preview IDs', () => {
    expect(isModifierId(liveModifierIds.prodigy)).toBe(true);
    expect(isModifierId('preview:untar-control:prodigy')).toBe(true);
    expect(isModifierId('prodigy')).toBe(false);
    expect(isModifierId('preview:untar-control:' + 'x'.repeat(80))).toBe(false);
  });
});
