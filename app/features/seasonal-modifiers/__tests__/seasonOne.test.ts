import { describe, expect, it } from 'vitest';
import { modifierArt, returningIds } from '@/features/seasonal-modifiers/modifierArt';
import { archiveItems, withSeasonOne } from '@/features/seasonal-modifiers/seasonOne';
import { previewModifiers, unchangedPoints } from '@/features/seasonal-modifiers/seasonTwo';
import archive from '@/server/utils/kordBreach.json';
import type { SeasonPreview } from '@/types/seasonPreview';
describe('KORD Breach archive', () => {
  it('keeps global rules out of the boards and preserves costs and conflicts', () => {
    const rows = archiveItems(archive);
    expect(rows).toHaveLength(34);
    expect(rows.filter((row) => row.netCost > 0)).toHaveLength(19);
    expect(rows.find((row) => row.name === 'Hemophilia')).toMatchObject({
      netCost: -2,
      archiveConflicts: ['Thrombophilia'],
    });
    expect(
      rows.every((row) =>
        row.archiveConflicts?.every((name) => rows.some((other) => other.name === name))
      )
    ).toBe(true);
  });
  it('marks a modifier unchanged only while its points match Season 1', () => {
    for (const [id, points] of unchangedPoints) {
      const art = modifierArt(id).src;
      expect(archive.find((row) => art?.includes(row.id))?.points).toBe(points);
    }
    const perk = (slug: string, points: number) => ({
      id: 'preview:untar-control:' + slug,
      name: 'text',
      description: 'text',
      points,
    });
    const personal = [perk('lucky', -1), perk('unlucky', 2), perk('exhaustion', 5)];
    const preview = {
      season: { data: { perks: { common: [], personal } } },
      season_en: { data: { text: 'Text' } },
    } as unknown as SeasonPreview;
    expect(previewModifiers(preview).map((item) => item.unchanged)).toEqual([true, false, false]);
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
    const ids = [...returningIds.values(), 'preview:untar-control:deadline'];
    const changed = withSeasonOne(ids.map(item), archive).filter((entry) => entry.previous);
    expect(changed).toHaveLength(31);
    expect(changed.find((entry) => entry.id.endsWith(':hercules'))?.previous).toEqual({
      netCost: 5,
      effect: 'Strength and Endurance skills start at level 15',
    });
    expect(withSeasonOne(ids.map(item), []).some((entry) => entry.previous)).toBe(false);
  });
  it('uses a returning icon by ID and poster artwork for a new perk', () => {
    const old = archive.find((row) => row.name === 'Hemophilia')!;
    expect(modifierArt('preview:untar-control:hemophilia').src).toBe(
      'https://assets.tarkov.dev/' + old.id + '.webp'
    );
    expect(modifierArt('preview:untar-control:deadline')).toEqual({
      src: '/img/seasonal-modifiers/untar-control/deadline.png',
      symbol: 'i-mdi-clock-alert',
    });
  });
});
