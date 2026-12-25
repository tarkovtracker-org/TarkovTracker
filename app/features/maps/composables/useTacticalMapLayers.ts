import { useWikiLink } from '@/composables/useWikiLink';
import { createMapPinElement, MAP_PIN_ICON_CLASS } from '@/features/maps/utils/markerGlyphs';
import {
  createTacticalDetails,
  type TacticalDetailLine,
} from '@/features/maps/utils/tacticalDetails';
import { useMetadataStore } from '@/stores/useMetadata';
import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
import { outlineToLatLngArray, gameToLatLng } from '@/utils/mapCoordinates';
import {
  getTacticalHazards,
  getTacticalLocks,
  getTacticalSwitches,
  type TacticalHazard,
  type TacticalLock,
  type TacticalSwitch,
} from '@/utils/maps/tacticalLocations';
import { MAP_TACTICAL_COLORS } from '@/utils/theme-colors';
import type { MapElevation } from '@/features/maps/utils/mapElevation';
import type { MapTacticalGlyphKind } from '@/features/maps/utils/markerGlyphs';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
interface TacticalMapLayersOptions {
  map: () => TarkovMap;
  /** False while the map has no artwork, so nothing could be placed on it. */
  drawable: () => boolean;
  instance: Ref<L.Map | null>;
  leaflet: Ref<typeof L | null>;
  layer: Ref<L.LayerGroup | null>;
  floor: Ref<string>;
  visible: { hazards: Ref<boolean>; switches: Ref<boolean>; locks: Ref<boolean> };
  /** Objective marks currently drawn; their keys highlight the doors they open. */
  visibleMarks: () => MapMark[];
  /** Pin color of a door whose key a visible task needs. */
  neededColor: () => string;
  popupClass: string;
  fitPopup: (popup: L.Popup) => void;
  /** Add the floor badge and fade when the location is off the selected floor. */
  markElevation: (pin: HTMLElement, elevation: MapElevation) => void;
  floorDelta: (elevation: MapElevation) => number;
  t: (key: string, params?: Record<string, unknown>) => string;
}
type DetailLines = () => TacticalDetailLine[];
/** `notes` join the accessible name, for what the pin otherwise says with color alone. */
type PinDetails = { label: string; notes?: string[]; color: string; lines: DetailLines };
const noLines: DetailLines = () => [];
const HAZARD_PANE = 'mapHazards';
const drawnWhen = <T>(visible: Ref<boolean>, entries: Ref<T[]>): T[] =>
  visible.value ? entries.value : [];
/** Hazard areas under the objective zones and dots, which must stay the first thing a tap hits. */
function hazardPane(instance: L.Map): string {
  if (!instance.getPane(HAZARD_PANE)) {
    instance.createPane(HAZARD_PANE).style.zIndex = '350';
  }
  return HAZARD_PANE;
}
/** Opt-in hazards, switches and locked doors. */
export function useTacticalMapLayers(options: TacticalMapLayersOptions) {
  const { visible, t } = options;
  const metadataStore = useMetadataStore();
  const { toWikiUrl } = useWikiLink();
  const listOf = <T>(read: (map: TarkovMap) => T[]) =>
    computed(() => (options.drawable() ? read(options.map()) : []));
  const hazards = listOf(getTacticalHazards);
  const switches = listOf(getTacticalSwitches);
  const locks = listOf(getTacticalLocks);
  /** Task names by the ID of a key one of their visible objectives needs. */
  const tasksByKey = computed(() => {
    const names = new Map<string, Set<string>>();
    if (!visible.locks.value) return names;
    options.visibleMarks().forEach(({ id, taskId }) => {
      const task = metadataStore.getTaskById(taskId ?? '');
      const objective = task?.objectives?.find((candidate) => candidate.id === id);
      objective?.requiredKeys?.flat().forEach((key) => {
        names.set(key.id, (names.get(key.id) ?? new Set()).add(task?.name ?? ''));
      });
    });
    return names;
  });
  /** Built when it opens, so its links follow the current wiki preference. */
  function bindDetails(target: L.Layer, title: string, lines: DetailLines, lift: number): L.Layer {
    target.bindPopup(() => createTacticalDetails(title, lines()), {
      className: options.popupClass,
      offset: [0, lift],
    });
    target.on('popupopen', (event: L.PopupEvent) => options.fitPopup(event.popup));
    return target;
  }
  function createPin(
    leafletApi: typeof L,
    kind: MapTacticalGlyphKind,
    elevation: TacticalHazard['elevation'],
    { label, notes = [], color, lines }: PinDetails
  ): L.Layer {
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
    return bindDetails(marker, label, lines, -28);
  }
  function createHazard(leafletApi: typeof L, instance: L.Map, hazard: TacticalHazard): L.Layer {
    const label = t(`maps.tactical.hazards.${hazard.kind}`);
    const color = MAP_TACTICAL_COLORS[hazard.kind];
    if (!hazard.outline) {
      return createPin(leafletApi, 'hazard', hazard.elevation, { label, color, lines: noLines });
    }
    const fade = options.floorDelta(hazard.elevation) === 0 ? 1 : 0.4;
    const area = leafletApi.polygon(outlineToLatLngArray(hazard.outline), {
      className: `map-hazard map-hazard--${hazard.kind}`,
      pane: hazardPane(instance),
      color,
      weight: 1.5,
      dashArray: '6 4',
      opacity: 0.9 * fade,
      fillOpacity: 0.22 * fade,
    });
    return bindDetails(area, label, noLines, 0);
  }
  /** "Unlocks: Power switch, Alarm switch"; empty lists add no line. */
  function switchLine(key: string, kinds: TacticalSwitch['kind'][]): TacticalDetailLine[] {
    if (!kinds.length) return [];
    const names = [...new Set(kinds)].map((kind) => t(`maps.tactical.switches.${kind}`)).join(', ');
    return [{ text: t(key, { names }) }];
  }
  const createSwitch = (leafletApi: typeof L, entry: TacticalSwitch): L.Layer =>
    createPin(leafletApi, 'switch', entry.elevation, {
      label: t(`maps.tactical.switches.${entry.kind}`),
      color: MAP_TACTICAL_COLORS.switch,
      lines: () => [
        ...switchLine('maps.tactical.use_first', entry.requires),
        ...switchLine('maps.tactical.unlocks', entry.unlocks),
      ],
    });
  function keyLinks(keyId: string | null): TacticalDetailLine[] {
    const key = metadataStore.itemsById?.get(keyId ?? '');
    return [
      { text: t('common.view_on_tarkov_dev'), href: toTrustedGameLinkUrl(key?.link) },
      { text: t('common.view_on_wiki'), href: toWikiUrl(key?.wikiLink) },
    ].filter(({ href }) => href);
  }
  const keyName = (keyId: string | null): string =>
    metadataStore.itemsById?.get(keyId ?? '')?.name || t('maps.tactical.unknown_key');
  function neededLine(keyId: string | null): TacticalDetailLine[] {
    const names = [...(tasksByKey.value.get(keyId ?? '') ?? [])].filter(Boolean);
    if (!names.length) return [];
    return [{ text: t('maps.tactical.needed_for', { tasks: names.join(', ') }), highlight: true }];
  }
  function createLock(leafletApi: typeof L, { keyId, needsPower, elevation }: TacticalLock) {
    const needed = neededLine(keyId);
    const label = t('maps.tactical.locked_door', { key: keyName(keyId) });
    const power = needsPower ? [{ text: t('maps.tactical.needs_power') }] : [];
    const color = needed.length ? options.neededColor() : MAP_TACTICAL_COLORS.lock;
    const lines = () => [...needed, ...power, ...keyLinks(keyId)];
    return createPin(leafletApi, 'lock', elevation, {
      label,
      notes: needed.map(({ text }) => text),
      color,
      lines,
    });
  }
  function draw(): void {
    const { layer, leaflet, instance } = options;
    layer.value?.clearLayers();
    if (!layer.value || !leaflet.value || !instance.value) return;
    const leafletApi = leaflet.value;
    const map = instance.value;
    const entries = [
      ...drawnWhen(visible.hazards, hazards).map((entry) => createHazard(leafletApi, map, entry)),
      ...drawnWhen(visible.switches, switches).map((entry) => createSwitch(leafletApi, entry)),
      ...drawnWhen(visible.locks, locks).map((entry) => createLock(leafletApi, entry)),
    ];
    entries.forEach((entry) => layer.value!.addLayer(entry));
  }
  /** Redraw only when the highlighted doors change, so a task update keeps an open popup. */
  const neededSignature = computed(() =>
    JSON.stringify([...tasksByKey.value].map(([key, names]) => [key, ...names]).sort())
  );
  watch(
    [
      options.leaflet,
      options.instance,
      options.layer,
      options.floor,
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
    hazards: hazards.value.length > 0,
    switches: switches.value.length > 0,
    locks: locks.value.length > 0,
  }));
  return { available };
}
