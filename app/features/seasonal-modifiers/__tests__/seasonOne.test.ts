import { describe, expect, it } from 'vitest';
import { modifierArt } from '@/features/seasonal-modifiers/modifierArt';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
import { archiveItems, withSeasonOne } from '@/features/seasonal-modifiers/seasonOne';
import { seasonTwoModifiers, unchangedPoints } from '@/features/seasonal-modifiers/seasonTwo';
import archive from '@/server/utils/kordBreach.json';
describe('KORD Breach archive', () => {
  it('keeps global rules out of the boards and preserves costs and conflicts', () => {
    const rows = archiveItems(archive);
    expect(rows).toHaveLength(34);
    expect(rows.filter((row) => row.netCost > 0)).toHaveLength(19);
    expect(rows.find((row) => row.name === 'Hemophilia')).toMatchObject({
      netCost: -2,
      archived: true,
      conflicts: ['Thrombophilia'],
    });
    expect(
      rows.every((row) => row.conflicts?.every((name) => rows.some((other) => other.name === name)))
    ).toBe(true);
  });
  it('marks a modifier unchanged only while its points match Season 1', () => {
    for (const [id, points] of unchangedPoints) {
      expect(archive.find((row) => row.id === id)?.points).toBe(points);
    }
    const { lucky, unlucky, exhaustion } = liveModifierIds;
    const perk = (id: string, points: number) => ({
      id,
      type: 'personal',
      name: 'Text',
      description: 'Text',
      points,
      effects: [],
    });
    const perks = [perk(lucky, -1), perk(unlucky, 2), perk(exhaustion, 5)];
    expect(seasonTwoModifiers(perks).map((item) => item.unchanged)).toEqual([true, false, false]);
  });
  it('attaches the Season 1 cost and effect to rebalanced returning modifiers only', () => {
    const item = (id: string) => ({
      id,
      name: id,
      effect: '',
      category: 'general' as const,
      netCost: 1,
      unchanged: unchangedPoints.has(id),
    });
    const ids = Object.values(liveModifierIds);
    const changed = withSeasonOne(ids.map(item), archive).filter((entry) => entry.previous);
    expect(changed).toHaveLength(31);
    expect(changed.find((entry) => entry.id === liveModifierIds.hercules)?.previous).toEqual({
      netCost: 5,
      effect: 'Strength and Endurance skills start at level 15',
    });
    expect(withSeasonOne(ids.map(item), []).some((entry) => entry.previous)).toBe(false);
  });
  it('uses Tarkov.dev artwork by ID with a symbol for failed loads', () => {
    expect(modifierArt(liveModifierIds.deadline)).toEqual({
      src: `https://assets.tarkov.dev/${liveModifierIds.deadline}.webp`,
      symbol: 'i-mdi-clock-alert',
    });
    expect(modifierArt('unknown').symbol).toBe('i-mdi-shield-outline');
  });
});
