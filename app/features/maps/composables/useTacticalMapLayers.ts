import { useWikiLink } from '@/composables/useWikiLink';
import { hazardAreas, zoneRings, type HazardArea } from '@/features/maps/utils/mapZoneUnion';
import { createMapPinElement, MAP_PIN_ICON_CLASS } from '@/features/maps/utils/markerGlyphs';
import {
  createTacticalDetails,
  type KeyDetails,
  type TacticalDetailLine,
} from '@/features/maps/utils/tacticalDetails';
import { useMetadataStore } from '@/stores/useMetadata';
import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
import { gameToLatLng } from '@/utils/mapCoordinates';
import {
  getTacticalHazards,
  getTacticalLocks,
  getTacticalSwitches,
  type MapHazardKind,
  type TacticalLock,
  type TacticalSwitch,
} from '@/utils/maps/tacticalLocations';
import { buildItemImageUrl, buildItemPageUrl } from '@/utils/tarkovUrls';
import { MAP_TACTICAL_COLORS } from '@/utils/theme-colors';
import type { MapElevation } from '@/features/maps/utils/mapElevation';
import type { MapTacticalGlyphKind } from '@/features/maps/utils/markerGlyphs';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TarkovItem, TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
/** The Layers row that owns each kind of hazard. */
const HAZARD_LAYERS = {
  minefields: 'minefield',
  snipers: 'sniper',
  otherHazards: 'other',
} as const satisfies Record<string, MapHazardKind>;
type HazardLayerKey = keyof typeof HAZARD_LAYERS;
type TacticalLayerKey = HazardLayerKey | 'switches' | 'locks';
const hazardLayerKeys = Object.keys(HAZARD_LAYERS) as HazardLayerKey[];
interface TacticalMapLayersOptions {
  map: () => TarkovMap;
  /** False while the map has no artwork, so nothing could be placed on it. */
  drawable: () => boolean;
  instance: Ref<L.Map | null>;
  leaflet: Ref<typeof L | null>;
  layer: Ref<L.LayerGroup | null>;
  floorFilter: Ref<(elevation: MapElevation) => boolean>;
  visible: Record<TacticalLayerKey, Ref<boolean>>;
  /** Objective marks currently drawn; their keys highlight the doors they open. */
  visibleMarks: () => MapMark[];
  /** Pin color of a door whose key a visible task needs. */
  neededColor: () => string;
  popupClass: string;
  fitPopup: (popup: L.Popup) => void;
  /** Add the floor badge and fade when the location is off the selected floor. */
  markElevation: (pin: HTMLElement, elevation: MapElevation) => void;
  /** "Go up 1 level" while the location is off the selected floor. */
  floorHint: (elevation: MapElevation) => string | null;
  t: (key: string, params?: Record<string, unknown>) => string;
}
type PopupDetails = { label: string; lines: () => TacticalDetailLine[]; key?: () => KeyDetails };
/** `notes` join the accessible name, for what the pin otherwise says with color alone. */
type PinDetails = PopupDetails & { notes?: string[]; color: string };
/** Tasks that require a key, and tasks that accept it as one of several. */
type KeyUse = { required: Set<string>; alternative: Set<string> };
function addKeyGroup(uses: Map<string, KeyUse>, group: TarkovItem[], taskName = ''): void {
  if (!taskName) return;
  group.forEach(({ id }) => {
    const use = uses.get(id) ?? { required: new Set(), alternative: new Set() };
    use[group.length > 1 ? 'alternative' : 'required'].add(taskName);
    uses.set(id, use);
  });
}
const noLines = (): TacticalDetailLine[] => [];
const HAZARD_PANE = 'mapHazards';
/** Hazard areas under the objective zones and dots, which must stay the first thing a tap hits. */
function hazardPane(instance: L.Map): string {
  if (!instance.getPane(HAZARD_PANE)) {
    instance.createPane(HAZARD_PANE).style.zIndex = '350';
  }
  return HAZARD_PANE;
}
/** Leaflet removes the focus outline from areas; a solid white edge replaces it. */
const HAZARD_FOCUS_CLASS =
  'focus-visible:[stroke:white] focus-visible:[stroke-width:4] focus-visible:[stroke-dasharray:none]';
/**
 * Leaflet makes pins focusable buttons but leaves areas to the mouse. Give areas the same role,
 * name and tab stop; Leaflet already opens a popup when Enter reaches its layer, but not Space.
 */
function makeAreaFocusable(area: L.Polygon, instance: L.Map, label: string): void {
  const element = area.getElement();
  if (!element || element.hasAttribute('role')) return;
  element.setAttribute('role', 'button');
  element.setAttribute('tabindex', '0');
  element.setAttribute('aria-label', label);
  element.addEventListener('focus', () => {
    // A click focuses too, and must not move the map under the pointer.
    if (element.matches(':focus-visible')) instance.panInside(area.getBounds().getCenter());
  });
}
/** Opt-in hazards, switches and locked doors. */
export function useTacticalMapLayers(options: TacticalMapLayersOptions) {
  const { visible, t } = options;
  const metadataStore = useMetadataStore();
  const { toWikiUrl } = useWikiLink();
  const listOf = <T>(read: (map: TarkovMap) => T[]) =>
    computed(() => (options.drawable() ? read(options.map()) : []));
  const hazards = listOf(getTacticalHazards);
  const hazardsByLayer = computed(() => {
    const merged = hazardAreas(options.map(), hazards.value);
    const ofKind = (key: HazardLayerKey) =>
      merged.filter(({ kind }) => kind === HAZARD_LAYERS[key]);
    return {
      minefields: ofKind('minefields'),
      snipers: ofKind('snipers'),
      otherHazards: ofKind('otherHazards'),
    };
  });
  const switches = listOf(getTacticalSwitches);
  const locks = listOf(getTacticalLocks);
  /**
   * Task names by the ID of a key the player still needs. Marks also cover completed, locked and
   * teammate objectives, so only `selfNeedsObjective` counts. A key from a group with
   * alternatives is one way in, not a requirement.
   */
  const tasksByKey = computed(() => {
    const uses = new Map<string, KeyUse>();
    if (!visible.locks.value) return uses;
    options
      .visibleMarks()
      .filter((mark) => mark.selfNeedsObjective)
      .forEach(({ id, taskId }) => {
        const task = metadataStore.getTaskById(taskId ?? '');
        const objective = task?.objectives?.find((candidate) => candidate.id === id);
        objective?.requiredKeys?.forEach((group) => addKeyGroup(uses, group, task?.name));
      });
    return uses;
  });
  /** Built when it opens, so its links follow the current wiki preference. */
  function bindDetails(
    target: L.Layer,
    { label, lines, key }: PopupDetails,
    lift: number
  ): L.Layer {
    target.bindPopup(() => createTacticalDetails(label, lines(), key?.()), {
      className: options.popupClass,
      offset: [0, lift],
    });
    // Leaflet handles Enter for both markers and polygons, but leaves Space to page scrolling.
    target.on('keydown', ({ originalEvent }: L.LeafletKeyboardEvent) => {
      if (originalEvent.key !== ' ') return;
      originalEvent.preventDefault();
      target.openPopup();
    });
    target.on('popupopen', (event: L.PopupEvent) => options.fitPopup(event.popup));
    return target;
  }
  function createPin(
    leafletApi: typeof L,
    kind: MapTacticalGlyphKind,
    elevation: HazardArea['elevation'],
    details: PinDetails
  ): L.Layer {
    const { label, notes = [], color } = details;
    const pin = createMapPinElement(kind, color, label);
    pin.setAttribute('aria-label', [label, ...notes].join('. '));
    options.markElevation(pin, elevation);
    const { x, z } = elevation.position;
    const marker = leafletApi.marker(gameToLatLng(x, z), {
      icon: leafletApi.divIcon({
        className: `tactical-marker tactical-marker--${kind} ${MAP_PIN_ICON_CLASS}`,
        html: pin,
        iconAnchor: [0, 0],
        iconSize: undefined,
      }),
      keyboard: true,
      // Above objectives, below the extract, spawn and boss pins that are on by request too.
      zIndexOffset: 500,
    });
    return bindDetails(marker, details, -28);
  }
  function createHazard(leafletApi: typeof L, instance: L.Map, hazard: HazardArea): L.Layer {
    const label = t(`maps.tactical.hazards.${hazard.kind}`);
    const color = MAP_TACTICAL_COLORS[hazard.kind];
    if (!hazard.outline) {
      return createPin(leafletApi, 'hazard', hazard.elevation, { label, color, lines: noLines });
    }
    const hint = options.floorHint(hazard.elevation);
    const fade = hint ? 0.4 : 1;
    const area = leafletApi.polygon(zoneRings(hazard.outline, hazard.holes), {
      className: `map-hazard map-hazard--${hazard.kind} ${HAZARD_FOCUS_CLASS}`,
      pane: hazardPane(instance),
      color,
      weight: 1.5,
      dashArray: '6 4',
      opacity: 0.9 * fade,
      fillOpacity: 0.22 * fade,
    });
    area.on('add', () => makeAreaFocusable(area, instance, hint ? `${label}, ${hint}` : label));
    return bindDetails(area, { label, lines: noLines }, 0);
  }
  const switchLabel = (name: string | null): string => name ?? t('maps.tactical.switch');
  /** "Unlocks: Saferoom Exfil Switch"; empty lists add no line. */
  function switchLine(key: string, names: (string | null)[]): TacticalDetailLine[] {
    if (!names.length) return [];
    return [{ text: t(key, { names: [...new Set(names.map(switchLabel))].join(', ') }) }];
  }
  const createSwitch = (leafletApi: typeof L, entry: TacticalSwitch): L.Layer =>
    createPin(leafletApi, 'switch', entry.elevation, {
      label: switchLabel(entry.name),
      color: MAP_TACTICAL_COLORS.switch,
      lines: () => [
        ...switchLine('maps.tactical.use_first', entry.requires),
        ...switchLine('maps.tactical.unlocks', entry.unlocks),
      ],
    });
  function keyDetails(item: TarkovItem): KeyDetails {
    return {
      image: buildItemImageUrl(item.id, 'icon'),
      wikiUrl: toWikiUrl(item.wikiLink),
      wikiLabel: t('common.view_on_wiki'),
      devUrl: toTrustedGameLinkUrl(item.link) ?? buildItemPageUrl(item.id),
      devLabel: t('common.view_on_tarkov_dev'),
    };
  }
  function neededLine(key: string, names: Set<string> | undefined): TacticalDetailLine[] {
    if (!names?.size) return [];
    return [{ text: t(key, { tasks: [...names].join(', ') }), highlight: true }];
  }
  function neededLines(keyId: string | null): TacticalDetailLine[] {
    const use = tasksByKey.value.get(keyId ?? '');
    return [
      ...neededLine('maps.tactical.needed_for', use?.required),
      ...neededLine('maps.tactical.one_of_keys_for', use?.alternative),
    ];
  }
  function createLock(leafletApi: typeof L, { keyId, needsPower, elevation }: TacticalLock) {
    const needed = neededLines(keyId);
    const item = metadataStore.itemsById?.get(keyId ?? '');
    const power = needsPower ? [{ text: t('maps.tactical.needs_power') }] : [];
    const color = needed.length ? options.neededColor() : MAP_TACTICAL_COLORS.lock;
    return createPin(leafletApi, 'lock', elevation, {
      label: item?.name || t('maps.tactical.unknown_key'),
      key: item ? () => keyDetails(item) : undefined,
      notes: needed.map(({ text }) => text),
      color,
      lines: () => [...needed, ...power],
    });
  }
  function drawnWhen<T extends { elevation: MapElevation }>(
    enabled: Ref<boolean>,
    entries: T[]
  ): T[] {
    return enabled.value
      ? entries.filter((entry) => options.floorFilter.value(entry.elevation))
      : [];
  }
  function draw(): void {
    const { layer, leaflet, instance } = options;
    layer.value?.clearLayers();
    if (!layer.value || !leaflet.value || !instance.value) return;
    const leafletApi = leaflet.value;
    const map = instance.value;
    const entries = [
      ...hazardLayerKeys.flatMap((key) =>
        drawnWhen(visible[key], hazardsByLayer.value[key]).map((entry) =>
          createHazard(leafletApi, map, entry)
        )
      ),
      ...drawnWhen(visible.switches, switches.value).map((entry) =>
        createSwitch(leafletApi, entry)
      ),
      ...drawnWhen(visible.locks, locks.value).map((entry) => createLock(leafletApi, entry)),
    ];
    entries.forEach((entry) => layer.value!.addLayer(entry));
  }
  /** Redraw only when the highlighted doors change, so a task update keeps an open popup. */
  const neededSignature = computed(() =>
    JSON.stringify([...tasksByKey.value.keys()].sort().map((key) => [key, neededLines(key)]))
  );
  watch(
    [
      options.leaflet,
      options.instance,
      options.layer,
      options.floorFilter,
      ...Object.values(visible),
      hazards,
      switches,
      locks,
      neededSignature,
      options.neededColor,
      () => metadataStore.itemsById,
    ],
    draw,
    { immediate: true }
  );
  /** Which layers the map has data for; the others get no toggle. */
  const available = computed(() => ({
    minefields: hazardsByLayer.value.minefields.length > 0,
    snipers: hazardsByLayer.value.snipers.length > 0,
    otherHazards: hazardsByLayer.value.otherHazards.length > 0,
    switches: switches.value.length > 0,
    locks: locks.value.length > 0,
  }));
  return { available };
}
