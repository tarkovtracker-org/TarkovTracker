import { describe, expect, it } from 'vitest';
import {
  buildMapLayerGroups,
  countHiddenLayers,
  countVisibleLayers,
  getLayerGroupState,
  getLayerGroupToggleTargets,
  NEUTRAL_OBJECTIVE_SWATCH,
  standardLayerGroups,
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
    hazards: toggle(false),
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
      hazards: false,
      switches: false,
      locks: false,
      ...available,
    },
  }) satisfies MapLayerGroupsInput;
const keysOf = (input: MapLayerGroupsInput) =>
  buildMapLayerGroups(input).map((group) => [group.key, group.items.map((item) => item.key)]);
describe('buildMapLayerGroups', () => {
  it('lists every available marker type with its swatch, color, and toggle', () => {
    const input = createInput();
    expect(keysOf(input)).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['extracts', ['pmc', 'scav', 'shared', 'coop']],
      ['locations', ['transit', 'spawns']],
    ]);
    const extracts = buildMapLayerGroups(input)[1]!.items;
    expect(extracts.map((item) => item.swatch)).toEqual(['pmc', 'scav', 'shared', 'coop']);
    expect(extracts[0]!.color).toBe(MAP_MARKER_COLORS.PMC_EXTRACT);
    expect(extracts[0]!.visible).toBe(input.extracts.pmc);
    expect(extracts[2]!.label).toBe('maps.layers.shared');
    expect(extracts[2]!.hint).toBe('maps.layers.shared_hint');
    const shared = buildMapLayerGroups(createInput({ unknownFaction: true }))[1]!.items[2]!;
    expect(shared.label).toBe('maps.layers.shared_or_unknown');
    expect(shared.hint).toBe('maps.layers.shared_or_unknown_hint');
  });
  it('omits marker types the current map does not have', () => {
    expect(keysOf(createInput({ shared: false, transit: false, spawns: false }))).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['extracts', ['pmc', 'scav', 'coop']],
    ]);
    expect(keysOf(createInput({ pmc: false, scav: false, shared: false, coop: false }))).toEqual([
      ['tasks', ['self', 'pinned', 'team']],
      ['locations', ['transit', 'spawns']],
    ]);
  });
  it('counts hidden rows', () => {
    expect(countHiddenLayers(buildMapLayerGroups(createInput()))).toBe(3);
    expect(countHiddenLayers(buildMapLayerGroups(createInput({ spawns: false })))).toBe(2);
  });
  it('lists the opt-in map details last, only with data, without counting them as hidden', () => {
    const input = createInput({ hazards: true, locks: true });
    expect(keysOf(input).at(-1)).toEqual(['details', ['hazards', 'locks']]);
    const all = buildMapLayerGroups(createInput({ hazards: true, switches: true, locks: true }));
    expect(all.at(-1)!.items.map((item) => item.swatch)).toEqual(['hazard', 'switch', 'lock']);
    expect(countHiddenLayers(all)).toBe(countHiddenLayers(buildMapLayerGroups(createInput())));
    expect(standardLayerGroups(all).map((group) => group.key)).not.toContain('details');
  });
  it('reads a group checkbox from its rows and shows hidden rows before hiding all', () => {
    const [tasks, extracts, locations] = buildMapLayerGroups(createInput());
    expect(countVisibleLayers(tasks!)).toBe(2);
    expect(getLayerGroupState(tasks!)).toBe('mixed');
    expect(getLayerGroupToggleTargets(tasks!).map((item) => item.key)).toEqual(['team']);
    const allShown = buildMapLayerGroups({
      ...createInput(),
      extracts: { pmc: toggle(true), scav: toggle(true), shared: toggle(true), coop: toggle(true) },
    })[1]!;
    expect(getLayerGroupState(allShown)).toBe(true);
    expect(getLayerGroupToggleTargets(allShown)).toHaveLength(4);
    expect(getLayerGroupState(extracts!)).toBe('mixed');
    const noneShown = buildMapLayerGroups({
      ...createInput(),
      transit: toggle(false),
    })[2]!;
    expect(getLayerGroupState(noneShown)).toBe(false);
    expect(getLayerGroupToggleTargets(noneShown).map((item) => item.key)).toEqual([
      'transit',
      'spawns',
    ]);
    expect(getLayerGroupState(locations!)).toBe('mixed');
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
