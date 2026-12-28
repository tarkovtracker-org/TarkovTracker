import { describe, expect, it } from 'vitest';
import {
  buildMapLayerGroups,
  countHiddenLayers,
  countVisibleLayers,
  getLayerGroupState,
  getLayerGroupToggleTargets,
  NEUTRAL_OBJECTIVE_SWATCH,
  standardLayerGroups,
  type MapLayerGroup,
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
  it('counts hidden rows', () => {
    expect(countHiddenLayers(buildMapLayerGroups(createInput()))).toBe(3);
    expect(countHiddenLayers(buildMapLayerGroups(createInput({ spawns: false })))).toBe(2);
  });
  it('nests hazards and interactables under map details, only with data', () => {
    const details = (available: Partial<MapLayerGroupsInput['available']>) =>
      buildMapLayerGroups(createInput(available)).find((group) => group.key === 'details');
    const nested = (group: MapLayerGroup | undefined) =>
      group?.subgroups?.map((sub) => [sub.key, sub.items.map((item) => item.key)]);
    expect(details({})).toBeUndefined();
    const some = details({ snipers: true });
    expect(some?.items).toEqual([]);
    expect(nested(some)).toEqual([['hazards', ['snipers']]]);
    const all = details({
      landmarks: true,
      minefields: true,
      snipers: true,
      otherHazards: true,
      locks: true,
      switches: true,
    });
    expect(all?.items.map((item) => item.key)).toEqual(['landmarks']);
    expect(nested(all)).toEqual([
      ['hazards', ['minefields', 'snipers', 'otherHazards']],
      ['interactables', ['locks', 'switches']],
    ]);
    const hazardColors = all!.subgroups![0]!.items.map((item) => item.color);
    expect(new Set(hazardColors).size).toBe(3);
  });
  it('leaves map details out of the hidden count and Show all', () => {
    const all = buildMapLayerGroups(createInput({ minefields: true, switches: true, locks: true }));
    expect(countHiddenLayers(all)).toBe(countHiddenLayers(buildMapLayerGroups(createInput())));
    expect(standardLayerGroups(all).map((group) => group.key)).not.toContain('details');
  });
  it('reads a group checkbox from its rows and shows hidden rows before hiding all', () => {
    const [tasks, extracts, spawns] = buildMapLayerGroups(createInput());
    expect(countVisibleLayers(tasks!)).toBe(2);
    expect(getLayerGroupState(tasks!)).toBe('mixed');
    expect(getLayerGroupToggleTargets(tasks!).map((item) => item.key)).toEqual(['team']);
    expect(getLayerGroupState(extracts!)).toBe('mixed');
    extracts!.items.find((item) => item.key === 'scav')!.visible.value = true;
    expect(getLayerGroupState(extracts!)).toBe(true);
    expect(getLayerGroupToggleTargets(extracts!)).toHaveLength(5);
    expect(getLayerGroupState(spawns!)).toBe(false);
    expect(getLayerGroupToggleTargets(spawns!).map((item) => item.key)).toEqual(['spawns']);
  });
  it('reads and toggles a group through the rows of its subgroups', () => {
    const input = createInput({ landmarks: true, minefields: true, locks: true });
    const details = buildMapLayerGroups(input).at(-1)!;
    expect(getLayerGroupState(details)).toBe(false);
    input.minefields.value = true;
    expect(getLayerGroupState(details)).toBe('mixed');
    expect(getLayerGroupState(details.subgroups![0]!)).toBe(true);
    expect(getLayerGroupToggleTargets(details).map((item) => item.key)).toEqual([
      'landmarks',
      'locks',
    ]);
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
