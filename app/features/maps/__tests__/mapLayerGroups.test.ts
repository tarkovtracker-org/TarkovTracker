import { describe, expect, it } from 'vitest';
import {
  buildMapLayerGroups,
  countVisibleLayers,
  getLayerGroupState,
  NEUTRAL_OBJECTIVE_SWATCH,
  type MapLayerGroupsInput,
} from '@/features/maps/utils/mapLayerGroups';
import { MAP_MARKER_COLORS } from '@/utils/theme-colors';
const toggle = (value: boolean) => ({ value });
const createInput = (available: Partial<MapLayerGroupsInput['available']> = {}) =>
  ({
    t: (key: string) => key,
    colors: { ...MAP_MARKER_COLORS },
    objectives: { self: toggle(true), pinned: toggle(true), team: toggle(false) },
    extracts: { pmc: toggle(true), scav: toggle(false), shared: toggle(true), coop: toggle(true) },
    transit: toggle(true),
    spawns: toggle(false),
    bosses: toggle(false),
    landmarks: toggle(false),
    minefields: toggle(false),
    snipers: toggle(false),
    otherHazards: toggle(false),
    switches: toggle(false),
    locks: toggle(false),
    available: {
      pmc: true,
      scav: true,
      shared: true,
      unknownFaction: false,
      coop: true,
      transit: true,
      spawns: true,
      bosses: false,
      landmarks: false,
      minefields: false,
      snipers: false,
      otherHazards: false,
      switches: false,
      locks: false,
      ...available,
    },
  }) satisfies MapLayerGroupsInput;
const keysOf = (input: MapLayerGroupsInput) =>
  buildMapLayerGroups(input).map((group) => [group.key, group.items.map((item) => item.key)]);
describe('buildMapLayerGroups', () => {
  it('lists every available marker type with its swatch, color, and toggle', () => {
    const input = createInput({ bosses: true });
    expect(keysOf(input)).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['extracts', ['pmc', 'scav', 'shared', 'coop', 'transit']],
      ['spawns', ['spawns', 'bosses']],
    ]);
    const extracts = buildMapLayerGroups(input)[1]!.items;
    expect(extracts.map((item) => item.swatch)).toEqual([
      'pmc',
      'scav',
      'shared',
      'coop',
      'transit',
    ]);
    expect(extracts[0]!.color).toBe(MAP_MARKER_COLORS.PMC_EXTRACT);
    expect(extracts[0]!.visible).toBe(input.extracts.pmc);
    expect(extracts[2]!.label).toBe('maps.layers.shared');
    expect(extracts[2]!.hint).toBe('maps.layers.shared_hint');
    const shared = buildMapLayerGroups(createInput({ unknownFaction: true }))[1]!.items[2]!;
    expect(shared.label).toBe('maps.layers.shared_or_unknown');
    expect(shared.hint).toBe('maps.layers.shared_or_unknown_hint');
  });
  it('omits marker types and groups the current map does not have', () => {
    expect(keysOf(createInput({ shared: false, transit: false, spawns: false }))).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['extracts', ['pmc', 'scav', 'coop']],
    ]);
    const noExtracts = { pmc: false, scav: false, shared: false, coop: false };
    expect(keysOf(createInput(noExtracts))).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['extracts', ['transit']],
      ['spawns', ['spawns']],
    ]);
  });
  it('lists landmarks alone and hazards and interactables as their own groups, only with data', () => {
    const extras = (available: Partial<MapLayerGroupsInput['available']>) =>
      keysOf(createInput(available)).slice(3);
    expect(extras({})).toEqual([]);
    expect(extras({ snipers: true })).toEqual([['hazards', ['snipers']]]);
    const all = {
      landmarks: true,
      minefields: true,
      snipers: true,
      otherHazards: true,
      locks: true,
      switches: true,
    };
    expect(extras(all)).toEqual([
      ['landmarks', ['landmarks']],
      ['hazards', ['minefields', 'snipers', 'otherHazards']],
      ['interactables', ['locks', 'switches']],
    ]);
    const groups = buildMapLayerGroups(createInput(all));
    expect(groups.filter((group) => group.standalone).map((group) => group.key)).toEqual([
      'landmarks',
    ]);
    const hazards = groups.find((group) => group.key === 'hazards')!;
    expect(new Set(hazards.items.map((item) => item.color)).size).toBe(3);
  });
  it('reads a checkbox over several rows as all, some or none shown', () => {
    const layers = [toggle(true), toggle(false)].map((visible, index) => ({
      key: String(index),
      visible,
    }));
    expect(countVisibleLayers(layers)).toBe(1);
    expect(getLayerGroupState(layers)).toBe('mixed');
    layers[1]!.visible.value = true;
    expect(getLayerGroupState(layers)).toBe(true);
    layers.forEach((layer) => (layer.visible.value = false));
    expect(getLayerGroupState(layers)).toBe(false);
  });
  it('shows task category colors only while chips are colored by category', () => {
    const colorsOf = (objectiveColorMode?: MapLayerGroupsInput['objectiveColorMode']) =>
      buildMapLayerGroups({ ...createInput(), objectiveColorMode })[0]!.items.map(
        (item) => item.color
      );
    const categoryColors = [
      MAP_MARKER_COLORS.SELF_OBJECTIVE,
      MAP_MARKER_COLORS.PINNED_OBJECTIVE,
      MAP_MARKER_COLORS.TEAM_OBJECTIVE,
    ];
    expect(colorsOf()).toEqual(categoryColors);
    expect(colorsOf('category')).toEqual(categoryColors);
    expect(colorsOf('task')).toEqual(Array(3).fill(NEUTRAL_OBJECTIVE_SWATCH));
    expect(colorsOf('type')).toEqual(Array(3).fill(NEUTRAL_OBJECTIVE_SWATCH));
  });
});
