import { describe, expect, it } from 'vitest';
import fixture from '@/utils/__tests__/fixtures/extractRuleData.json';
import {
  extractRuleSource,
  extractRulesForMode,
  isExtractCuesSection,
  isExtractRequirementsSection,
  isExtractRuleData,
  isOtherModeExtract,
  type ExtractRuleData,
} from '@/utils/extractRuleData';
const source = { clientBuild: '1.3.0.0.48484', definitionsSha256: 'a'.repeat(64) };
const section = (rules: unknown[], sources: unknown = { regular: source }) => ({
  sources,
  maps: { map: { exit: { name: 'exit', rules } } },
});
describe('extract rule data validation', () => {
  it('accepts sections copied from a published overlay', () => {
    expect(isExtractRequirementsSection(fixture.requirements)).toBe(true);
    expect(isExtractCuesSection(fixture.cues)).toBe(true);
    expect(isExtractRuleData(fixture)).toBe(true);
  });
  it.each([
    ['a non-hex definitions hash', section([], { regular: { ...source, definitionsSha256: 'x' } })],
    ['an empty catalog', { sources: { regular: source }, maps: {} }],
    ['a catalog of empty maps', { sources: { regular: source }, maps: { map: {} } }],
    ['a chance above 100%', section([{ type: 'chance', percent: 101 }])],
    ['a PvE chance above 100%', section([{ type: 'chance', percent: 50, percentPve: 150 }])],
    ['a transfer without an item', section([{ type: 'transfer', count: 20000 }])],
    ['a transfer without a count', section([{ type: 'transfer', item: 'roubles' }])],
    ['an item rule without an item', section([{ type: 'item', count: 1 }])],
    ['an empty-slot rule without a slot', section([{ type: 'empty' }])],
    ['a skill rule without a skill', section([{ type: 'skill', level: 5 }])],
    ['a skill rule without a level', section([{ type: 'skill', skill: 'Endurance' }])],
    ['a skill rule with a blank skill', section([{ type: 'skill', skill: ' ', level: 5 }])],
    ['a non-numeric skill level', section([{ type: 'skill', skill: 'Endurance', level: '5' }])],
    ['an unknown rule type', section([{ type: 'teleport' }])],
  ])('rejects %s', (_case, value) => {
    expect(isExtractRequirementsSection(value)).toBe(false);
  });
  it('accepts complete rules and requires keys on key cues', () => {
    expect(
      isExtractRequirementsSection(
        section([
          { type: 'transfer', item: 'roubles', count: 20000, vehicle: true },
          { type: 'chance', percent: 100, percentPve: 0 },
          { type: 'skill', skill: 'Endurance', level: 5 },
        ])
      )
    ).toBe(true);
    const cue = (cues: unknown[]) => ({ map: { exit: { name: 'exit', cues, reference: 'ref' } } });
    expect(isExtractCuesSection(cue([{ type: 'key', item: 'key-id' }]))).toBe(true);
    expect(isExtractCuesSection(cue([{ type: 'key' }]))).toBe(false);
    // An empty cue section is valid: a release may carry no curated cues.
    expect(isExtractCuesSection({})).toBe(true);
  });
});
describe('extract rule selection', () => {
  const coop = [{ type: 'coop' as const }];
  const data = (entry: object, sources: object = { regular: source }) =>
    ({
      requirements: { sources, maps: { map: { exit: { name: 'exit', ...entry } } } },
      cues: {},
    }) as ExtractRuleData;
  const ids = { mapId: 'map', extractId: 'exit' };
  it('prefers shared rules, then the mode list, with PvE on the regular list', () => {
    const both = { regular: source, 'pvp-season': source };
    const split = data({ pvp: coop, seasonal: [] }, both);
    expect(extractRulesForMode(split, ids, 'pvp')).toEqual(coop);
    expect(extractRulesForMode(split, ids, 'pve')).toEqual(coop);
    expect(extractRulesForMode(split, ids, 'seasonal')).toEqual([]);
    expect(extractRulesForMode(data({ rules: coop }, both), ids, 'seasonal')).toEqual(coop);
    // Shared rules win over a mode's own list when an entry carries both.
    const shared = [{ type: 'activation' as const }];
    const mixed = data({ rules: shared, pvp: coop, seasonal: coop }, both);
    for (const mode of ['pvp', 'pve', 'seasonal']) {
      expect(extractRulesForMode(mixed, ids, mode)).toEqual(shared);
    }
  });
  it('places an extract in another mode only when its entry lists rules for that mode alone', () => {
    const both = { regular: source, 'pvp-season': source };
    const modesHiding = (entry: object, sources: object = both) =>
      ['pvp', 'pve', 'seasonal'].filter((mode) =>
        isOtherModeExtract(data(entry, sources), ids, mode)
      );
    expect(modesHiding({ seasonal: coop })).toEqual(['pvp', 'pve']);
    expect(modesHiding({ pvp: coop })).toEqual(['seasonal']);
    // An empty list is a real entry: the exit exists in that mode without requirements.
    expect(modesHiding({ pvp: [], seasonal: coop })).toEqual([]);
    expect(modesHiding({ rules: [] })).toEqual([]);
    // No Seasonal capture, no entry, and an unsupported mode prove nothing.
    expect(modesHiding({ pvp: coop }, { regular: source })).toEqual([]);
    const missing = { mapId: 'map', extractId: 'missing' };
    expect(isOtherModeExtract(data({ pvp: coop }, both), missing, 'seasonal')).toBe(false);
    expect(isOtherModeExtract(data({ seasonal: coop }, both), ids, 'arena')).toBe(false);
  });
  it('gives a mode without a capture no rules, even when shared rules exist', () => {
    const regularOnly = data({ rules: coop });
    expect(extractRulesForMode(regularOnly, ids, 'seasonal')).toBeUndefined();
    expect(extractRuleSource(regularOnly, 'seasonal')).toBeUndefined();
    expect(extractRulesForMode(regularOnly, ids, 'arena')).toBeUndefined();
    expect(extractRulesForMode(regularOnly, { mapId: 'map', extractId: 'toString' }, 'pvp')).toBe(
      undefined
    );
  });
});
