import { MAP_TACTICAL_COLORS } from '@/utils/theme-colors';
import type { MapPinGlyphKind } from '@/features/maps/utils/markerGlyphs';
import type { MapObjectiveColorMode } from '@/utils/maps/objectiveColors';
import type { MapMarkerColors } from '@/utils/theme-colors';
type TranslateFn = (key: string) => string;
type Toggle = { value: boolean };
/** How a layer row draws its swatch: a pin glyph, objective chip or text icon. */
export type MapLayerSwatch = MapPinGlyphKind | 'objective' | 'label';
export interface MapLayerItem {
  key: string;
  label: string;
  hint?: string;
  color: string;
  swatch: MapLayerSwatch;
  visible: Toggle;
}
export interface MapLayerGroup {
  key: string;
  label: string;
  items: MapLayerItem[];
  /** A single row that needs no heading of its own. */
  standalone?: true;
}
/** What the checkboxes read: whether one kind of marker is shown. */
export type MapLayerToggle = Pick<MapLayerItem, 'key' | 'visible'>;
export interface MapLayerGroupsInput {
  t: TranslateFn;
  colors: MapMarkerColors;
  /** Outside category mode the Regular, Pinned and Team rows filter but no longer set colors. */
  objectiveColorMode?: MapObjectiveColorMode;
  objectives: { self: Toggle; pinned: Toggle; team: Toggle };
  extracts: { pmc: Toggle; scav: Toggle; shared: Toggle; coop: Toggle };
  transit: Toggle;
  spawns: Toggle;
  bosses: Toggle;
  landmarks: Toggle;
  minefields: Toggle;
  snipers: Toggle;
  otherHazards: Toggle;
  switches: Toggle;
  locks: Toggle;
  /** Whether the selected map has each marker type (task rows are always listed). */
  available: {
    pmc: boolean;
    scav: boolean;
    shared: boolean;
    unknownFaction: boolean;
    coop: boolean;
    transit: boolean;
    spawns: boolean;
    bosses: boolean;
    landmarks: boolean;
    minefields: boolean;
    snipers: boolean;
    otherHazards: boolean;
    switches: boolean;
    locks: boolean;
  };
}
type Candidate = MapLayerItem & { available: boolean };
const keepAvailable = (items: Candidate[]): MapLayerItem[] =>
  items.filter((item) => item.available).map(({ available: _available, ...item }) => item);
/** Neutral swatch for the category rows while chips are colored by quest or objective type. */
export const NEUTRAL_OBJECTIVE_SWATCH = '#9ca3af';
function objectiveItems({
  t,
  colors,
  objectives,
  objectiveColorMode = 'category',
}: MapLayerGroupsInput): Candidate[] {
  const swatch = (color: string) =>
    objectiveColorMode === 'category' ? color : NEUTRAL_OBJECTIVE_SWATCH;
  return [
    {
      key: 'self',
      label: t('maps.legend.regular'),
      color: swatch(colors.SELF_OBJECTIVE),
      swatch: 'objective',
      visible: objectives.self,
      available: true,
    },
    {
      key: 'pinned',
      label: t('maps.legend.pinned'),
      color: swatch(colors.PINNED_OBJECTIVE),
      swatch: 'objective',
      visible: objectives.pinned,
      available: true,
    },
    {
      key: 'team',
      label: t('common.team'),
      color: swatch(colors.TEAM_OBJECTIVE),
      swatch: 'objective',
      visible: objectives.team,
      available: true,
    },
  ];
}
function exitItems({ t, colors, extracts, transit, available }: MapLayerGroupsInput): Candidate[] {
  return [
    {
      key: 'pmc',
      label: t('maps.factions.pmc'),
      color: colors.PMC_EXTRACT,
      swatch: 'pmc',
      visible: extracts.pmc,
      available: available.pmc,
    },
    {
      key: 'scav',
      label: t('common.scav'),
      color: colors.SCAV_EXTRACT,
      swatch: 'scav',
      visible: extracts.scav,
      available: available.scav,
    },
    {
      key: 'shared',
      label: t(available.unknownFaction ? 'maps.layers.shared_or_unknown' : 'maps.layers.shared'),
      hint: t(
        available.unknownFaction ? 'maps.layers.shared_or_unknown_hint' : 'maps.layers.shared_hint'
      ),
      color: colors.SHARED_EXTRACT,
      swatch: 'shared',
      visible: extracts.shared,
      available: available.shared,
    },
    {
      key: 'coop',
      label: t('maps.layers.coop'),
      hint: t('maps.layers.coop_hint'),
      color: colors.COOP_EXTRACT,
      swatch: 'coop',
      visible: extracts.coop,
      available: available.coop,
    },
    {
      key: 'transit',
      label: t('maps.layers.transit'),
      color: colors.TRANSIT,
      swatch: 'transit',
      visible: transit,
      available: available.transit,
    },
  ];
}
function spawnItems({ t, colors, spawns, bosses, available }: MapLayerGroupsInput): Candidate[] {
  return [
    {
      key: 'spawns',
      label: t('maps.layers.pmc_spawns'),
      color: colors.PMC_SPAWN,
      swatch: 'spawn',
      visible: spawns,
      available: available.spawns,
    },
    {
      key: 'bosses',
      label: t('maps.layers.boss_spawns'),
      color: colors.BOSS_SPAWN,
      swatch: 'boss',
      visible: bosses,
      available: available.bosses,
    },
  ];
}
const landmarkItem = ({ t, landmarks, available }: MapLayerGroupsInput): Candidate => ({
  key: 'landmarks',
  label: t('maps.layers.landmarks'),
  color: 'currentColor',
  swatch: 'label',
  visible: landmarks,
  available: available.landmarks,
});
const hazardItems = (input: MapLayerGroupsInput): Candidate[] => [
  {
    key: 'minefields',
    label: input.t('maps.layers.minefields'),
    color: MAP_TACTICAL_COLORS.minefield,
    swatch: 'hazard',
    visible: input.minefields,
    available: input.available.minefields,
  },
  {
    key: 'snipers',
    label: input.t('maps.layers.snipers'),
    color: MAP_TACTICAL_COLORS.sniper,
    swatch: 'hazard',
    visible: input.snipers,
    available: input.available.snipers,
  },
  {
    key: 'otherHazards',
    label: input.t('maps.layers.other_hazards'),
    color: MAP_TACTICAL_COLORS.other,
    swatch: 'hazard',
    visible: input.otherHazards,
    available: input.available.otherHazards,
  },
];
const interactableItems = ({ t, switches, locks, available }: MapLayerGroupsInput): Candidate[] => [
  {
    key: 'locks',
    label: t('maps.layers.locks'),
    color: MAP_TACTICAL_COLORS.lock,
    swatch: 'lock',
    visible: locks,
    available: available.locks,
  },
  {
    key: 'switches',
    label: t('maps.layers.switches'),
    hint: t('maps.layers.switches_hint'),
    color: MAP_TACTICAL_COLORS.switch,
    swatch: 'switch',
    visible: switches,
    available: available.switches,
  },
];
/**
 * One list for both the legend and the layer toggles: every row toggles exactly one marker type
 * and shows it as the map draws it, except that the Regular, Pinned and Team rows show a neutral
 * swatch while chips are colored by quest or objective type. Layers the current map lacks are
 * omitted.
 */
export function buildMapLayerGroups(input: MapLayerGroupsInput): MapLayerGroup[] {
  const groups: MapLayerGroup[] = [
    { key: 'tasks', label: input.t('common.tasks'), items: keepAvailable(objectiveItems(input)) },
    {
      key: 'extracts',
      label: input.t('maps.layers.groups.exits'),
      items: keepAvailable(exitItems(input)),
    },
    {
      key: 'spawns',
      label: input.t('maps.layers.groups.spawns'),
      items: keepAvailable(spawnItems(input)),
    },
    {
      key: 'landmarks',
      label: input.t('maps.layers.landmarks'),
      items: keepAvailable([landmarkItem(input)]),
      standalone: true,
    },
    {
      key: 'hazards',
      label: input.t('maps.layers.groups.hazards'),
      items: keepAvailable(hazardItems(input)),
    },
    {
      key: 'interactables',
      label: input.t('maps.layers.groups.interactables'),
      items: keepAvailable(interactableItems(input)),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}
/** Number of rows whose markers are drawn. */
export const countVisibleLayers = (layers: readonly MapLayerToggle[]): number =>
  layers.filter((layer) => layer.visible.value).length;
/** A checkbox over several rows reads checked, unchecked, or mixed from them. */
export type MapLayerGroupState = boolean | 'mixed';
export function getLayerGroupState(layers: readonly MapLayerToggle[]): MapLayerGroupState {
  const visible = countVisibleLayers(layers);
  if (visible === 0) return false;
  return visible === layers.length ? true : 'mixed';
}
