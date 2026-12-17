import { logger } from '@/utils/logger';
import { getMapSvgCdnUrl, getMapSvgFallbackUrl } from '@/utils/mapCoordinates';
import type { MapSvgConfig, MapTileConfig, TarkovMap } from '@/types/tarkov';
/** Drawing text by URL, shared by every map on the page. */
const svgCache = new Map<string, string>();
/** Where a drawing loads from: the tarkov.dev file first, then fallbacks in order. */
export interface MapSvgSources {
  primaryUrl: string;
  fallbackUrls: string[];
}
type SvgSource = { url: string; kind: 'primary' | 'fallback' };
/** The first non-empty value, or an empty string. */
const firstNonEmpty = (values: readonly (string | undefined)[]): string =>
  values.find(Boolean) ?? '';
/** The base name of per-floor CDN drawings: the file name, else the map's names. */
export function getMapSvgName(
  file: string,
  mapData?: Pick<TarkovMap, 'name' | 'normalizedName'> | null
): string {
  return firstNonEmpty([file.replace(/\.svg$/i, ''), mapData?.normalizedName, mapData?.name]);
}
/**
 * The tarkov.dev file, then for single-floor maps the per-floor CDN file, then the GitHub
 * mirror. Multi-floor drawings hold every floor in the one file.
 */
export function getMapSvgSources(
  svgConfig: MapSvgConfig,
  mapName: string,
  selectedFloor: string
): MapSvgSources {
  const perFloorUrl = getMapSvgCdnUrl(mapName, selectedFloor || svgConfig.defaultFloor);
  const fallbackUrl = getMapSvgFallbackUrl(svgConfig.file);
  return {
    primaryUrl: `https://assets.tarkov.dev/maps/svg/${svgConfig.file}`,
    fallbackUrls: svgConfig.floors.length > 1 ? [fallbackUrl] : [perFloorUrl, fallbackUrl],
  };
}
const isAbortError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { name?: unknown }).name === 'AbortError';
/** The request ended because the load was cancelled, not because the source failed. */
const isCancelledRequest = (error: unknown, signal?: AbortSignal): boolean =>
  isAbortError(error) || signal?.aborted === true;
/** Download one source and cache it under its own and the primary URL. */
async function downloadSvg(
  source: SvgSource,
  primaryUrl: string,
  signal?: AbortSignal
): Promise<string | null | undefined> {
  try {
    const response = await fetch(source.url, { signal });
    if (!response.ok) return undefined;
    const content = await response.text();
    svgCache.set(source.url, content);
    svgCache.set(primaryUrl, content);
    return content;
  } catch (error) {
    if (isCancelledRequest(error, signal)) return null;
    logger.warn(`Failed to fetch SVG from ${source.kind} URL: ${source.url}`, error);
    return undefined;
  }
}
/** Content ends the search, null means the load was cancelled, undefined tries the next source. */
async function readSvgSource(
  source: SvgSource,
  primaryUrl: string,
  signal?: AbortSignal
): Promise<string | null | undefined> {
  if (signal?.aborted) return null;
  if (svgCache.has(source.url)) return svgCache.get(source.url);
  return downloadSvg(source, primaryUrl, signal);
}
/** Load drawing text from the first source that answers; null when cancelled or none did. */
export async function fetchSvgContent(
  { primaryUrl, fallbackUrls }: MapSvgSources,
  signal?: AbortSignal
): Promise<string | null> {
  const sources: SvgSource[] = [
    { url: primaryUrl, kind: 'primary' },
    ...fallbackUrls.filter(Boolean).map((url): SvgSource => ({ url, kind: 'fallback' })),
  ];
  for (const source of sources) {
    const content = await readSvgSource(source, primaryUrl, signal);
    if (content !== undefined) return content;
  }
  return null;
}
/** Parses drawing text into its root SVG element. */
export function parseSvgContent(content: string): SVGElement | null {
  const doc = new DOMParser().parseFromString(content, 'image/svg+xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    logger.error('SVG parse error:', parseError.textContent);
    return null;
  }
  return doc.documentElement as unknown as SVGElement;
}
/** The floor a map opens on: the requested floor, else the configured default, else the top floor. */
export function resolveInitialFloor(
  svgConfig?: MapSvgConfig,
  tileConfig?: MapTileConfig,
  preferredFloor?: string
): string {
  const config = svgConfig ?? tileConfig;
  if (!config) return '';
  return firstNonEmpty([preferredFloor, config.defaultFloor, config.floors?.at(-1)]);
}
const normalizeFloorName = (floorName: string): string =>
  floorName.toLowerCase().replace(/_/g, ' ');
/** Compares SVG ids and floor names without case or separators. */
const normalizeFloorIdToken = (token: string): string =>
  token.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Underground floors, listed first in floor navigation and drawn under a faint ground floor. */
export const isBottomOverlayFloor = (floorName: string): boolean =>
  /underground|basement|bunker|tunnel|garage/.test(normalizeFloorName(floorName));
const isGroundFloor = (floorName: string): boolean =>
  /\bground\b/.test(normalizeFloorName(floorName));
const ORDINAL_WORDS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
const SVG_ORDINAL_FLOOR_PATTERN =
  /^(?:floor_(\d+)|(first|second|third|fourth|fifth|sixth|seventh|eighth)_floor)$/;
const parseFiniteInteger = (digits: string): number | null => {
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : null;
};
/** `2nd Floor` is 2; other configured floor names have no number. */
export function parseConfiguredOrdinalFloor(floorName: string): number | null {
  const digits = /^(\d+)(st|nd|rd|th)\s+floor$/.exec(normalizeFloorName(floorName))?.[1];
  return digits ? parseFiniteInteger(digits) : null;
}
/** `Floor_3`, `floor-3` and `Third_Floor` are 3; other SVG group ids have no number. */
export function parseSvgOrdinalFloor(groupId: string): number | null {
  const match = SVG_ORDINAL_FLOOR_PATTERN.exec(groupId.toLowerCase().replace(/[- ]+/g, '_'));
  if (!match) return null;
  if (match[1]) return parseFiniteInteger(match[1]);
  return ORDINAL_WORDS.findIndex((word) => word.toLowerCase() === match[2]) + 1;
}
/** SVG ids a floor may be drawn under besides its own spellings, by floor-name keyword. */
const FLOOR_ID_ALIASES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\bground\b/, ['Ground_Level', 'Ground_Floor', 'Ground']],
  [/underground|basement/, ['Underground_Level', 'Basement', 'Floor-U', 'Floor-b']],
  [/tunnel/, ['Tunnels', 'Tunnel', 'Basement', 'Floor-b', 'Floor-U', 'Underground_Level']],
  [
    /bunker/,
    ['Bunkers', 'Bunker', 'Bunker_entr', 'Basement', 'Floor-b', 'Floor-U', 'Underground_Level'],
  ],
  [/garage/, ['Garage', 'Garages', 'Garages-2', 'Floor-U', 'Underground_Level']],
];
const spellings = (name: string): string[] => [
  name,
  name.replace(/\s+/g, '_'),
  name.replace(/\s+/g, '-'),
];
const ordinalWordFloorId = (ordinal: number): string | undefined => {
  const word = ORDINAL_WORDS[ordinal - 1];
  return word && `${word}_Floor`;
};
/** A numbered floor's ids, then one number lower for drawings that count floors from ground. */
function getOrdinalFloorIds(ordinal: number): string[] {
  const below = ordinal - 1;
  return [
    ordinalWordFloorId(ordinal),
    `Floor-${ordinal}`,
    ordinalWordFloorId(below),
    below > 0 ? `Floor-${below}` : undefined,
  ].filter((id): id is string => id !== undefined);
}
/** Ids to try, in order, when matching a configured floor name to an SVG group. */
export function getFloorIdCandidates(floorName: string): string[] {
  const normalized = normalizeFloorName(floorName);
  const ordinal = parseConfiguredOrdinalFloor(floorName);
  const aliases = FLOOR_ID_ALIASES.flatMap(([pattern, ids]) =>
    pattern.test(normalized) ? ids : []
  );
  return [
    ...new Set([
      ...spellings(floorName),
      ...spellings(normalized),
      ...aliases,
      ...(ordinal === null ? [] : getOrdinalFloorIds(ordinal)),
    ]),
  ];
}
const isFloorSuffixedId = (id: string): boolean => /_floor$/i.test(id);
const shouldTakeOrdinalId = (existing: string | undefined, id: string): boolean =>
  !existing || (isFloorSuffixedId(id) && !isFloorSuffixedId(existing));
/** SVG groups by floor number; the first `*_Floor` id wins over other ids with that number. */
function getSvgIdsByOrdinal(availableIds: Iterable<string>): Map<number, string> {
  const idsByOrdinal = new Map<number, string>();
  for (const id of availableIds) {
    const ordinal = parseSvgOrdinalFloor(id);
    if (ordinal !== null && shouldTakeOrdinalId(idsByOrdinal.get(ordinal), id)) {
      idsByOrdinal.set(ordinal, id);
    }
  }
  return idsByOrdinal;
}
const getOrdinalFloors = (floorOrder: readonly string[]) =>
  floorOrder.flatMap((floorName) => {
    const ordinal = parseConfiguredOrdinalFloor(floorName);
    return ordinal === null ? [] : [{ floorName, ordinal }];
  });
/** Pairs numbered floors with numbered SVG groups, aligning both numberings at the top floor. */
function mapOrdinalFloorsToSvgIds(
  floorOrder: readonly string[],
  availableIds: ReadonlySet<string>
): Map<string, string> {
  const ordinalFloors = getOrdinalFloors(floorOrder);
  const svgIdsByOrdinal = getSvgIdsByOrdinal(availableIds);
  if (!ordinalFloors.length || !svgIdsByOrdinal.size) return new Map();
  const offset =
    Math.max(...svgIdsByOrdinal.keys()) - Math.max(...ordinalFloors.map(({ ordinal }) => ordinal));
  return new Map(
    ordinalFloors.flatMap(({ floorName, ordinal }) => {
      const svgId = svgIdsByOrdinal.get(ordinal + offset);
      return svgId ? [[floorName, svgId] as const] : [];
    })
  );
}
const findSvgIdByName = (
  floorName: string,
  idsByToken: ReadonlyMap<string, string>
): string | undefined =>
  getFloorIdCandidates(floorName)
    .map((candidate) => idsByToken.get(normalizeFloorIdToken(candidate)))
    .find(Boolean);
/** Each configured floor's SVG group id: numbered floors by number, the rest by name. */
export function resolveConfiguredFloorToSvgId(
  floorOrder: readonly string[],
  availableIds: ReadonlySet<string>
): Map<string, string> {
  const floorToId = mapOrdinalFloorsToSvgIds(floorOrder, availableIds);
  const idsByToken = new Map(
    [...availableIds].map((id): [string, string] => [normalizeFloorIdToken(id), id])
  );
  for (const floorName of floorOrder) {
    if (floorToId.has(floorName)) continue;
    const resolvedId = findSvgIdByName(floorName, idsByToken);
    if (resolvedId) floorToId.set(floorName, resolvedId);
  }
  return floorToId;
}
const getAdjacentFloorIndex = (floorCount: number, selectedIndex: number): number => {
  if (selectedIndex + 1 < floorCount) return selectedIndex + 1;
  return selectedIndex > 0 ? selectedIndex - 1 : -1;
};
function findNearestGroundIndex(
  floorNames: readonly string[],
  selectedIndex: number
): number | undefined {
  const distance = (index: number) => Math.abs(index - selectedIndex);
  return floorNames
    .flatMap((floor, index) => (floor && isGroundFloor(floor) ? [index] : []))
    .sort((first, second) => distance(first) - distance(second))[0];
}
/** The floor shown faintly over an underground floor: the nearest ground floor, else a neighbor. */
export function findGroundOverlayIndex(
  floorNames: readonly string[],
  selectedFloorName: string
): number {
  const selectedIndex = floorNames.indexOf(selectedFloorName);
  if (selectedIndex === -1) return -1;
  return (
    findNearestGroundIndex(floorNames, selectedIndex) ??
    getAdjacentFloorIndex(floorNames.length, selectedIndex)
  );
}
export interface FloorVisibilityOptions {
  /** Configured floors, bottom to top. */
  floorOrder: readonly string[];
  selectedFloor: string;
  /** Keep the floors below the selected one visible (the drawing's `stackFloors`). */
  stackFloors: boolean;
}
/** The SVG groups that the selected floor shows. */
export interface FloorSelection {
  selectedId: string;
  /** Ground floor shown faintly over an underground floor. */
  groundOverlayId?: string;
  /** Groups of the floors at and below the selected one. */
  stackedIds: ReadonlySet<string>;
}
export interface FloorGroupInfo {
  id: string;
  /** `data-keep-with-group`: shown whenever that group's floor is selected. */
  keepWith: string | null;
}
export type FloorGroupRole = 'selected' | 'groundOverlay' | 'faded' | 'hidden';
type FloorGroupStyle = Pick<CSSStyleDeclaration, 'display' | 'opacity' | 'pointerEvents'>;
const FLOOR_GROUP_STYLES: Record<FloorGroupRole, FloorGroupStyle> = {
  selected: { display: 'block', opacity: '1', pointerEvents: 'auto' },
  groundOverlay: { display: 'block', opacity: '0.3', pointerEvents: 'auto' },
  faded: { display: 'block', opacity: '0.7', pointerEvents: 'auto' },
  hidden: { display: 'none', opacity: '0', pointerEvents: 'none' },
};
function getGroundOverlayId(
  floorToSvgId: ReadonlyMap<string, string>,
  { floorOrder, selectedFloor }: FloorVisibilityOptions
): string | undefined {
  const groundFloor = floorOrder[findGroundOverlayIndex(floorOrder, selectedFloor)];
  return groundFloor ? floorToSvgId.get(groundFloor) : undefined;
}
function getStackedFloorIds(
  floorToSvgId: ReadonlyMap<string, string>,
  { floorOrder, selectedFloor }: FloorVisibilityOptions
): Set<string> {
  const throughSelected = floorOrder.slice(0, floorOrder.indexOf(selectedFloor) + 1);
  return new Set(
    throughSelected
      .filter(Boolean)
      .map((floor) => floorToSvgId.get(floor))
      .filter((id): id is string => Boolean(id))
  );
}
/** Underground floors show a faint ground floor; others stack lower floors unless disabled. */
function describeFloorSelection(
  selectedId: string,
  floorToSvgId: ReadonlyMap<string, string>,
  options: FloorVisibilityOptions
): FloorSelection {
  const underground = isBottomOverlayFloor(options.selectedFloor);
  return {
    selectedId,
    groundOverlayId: underground ? getGroundOverlayId(floorToSvgId, options) : undefined,
    stackedIds:
      underground || !options.stackFloors
        ? new Set<string>()
        : getStackedFloorIds(floorToSvgId, options),
  };
}
/** The groups shown for the selected floor; null leaves the drawing unchanged. */
export function getFloorSelection(
  groupIds: readonly string[],
  options: FloorVisibilityOptions
): FloorSelection | null {
  if (!options.floorOrder.includes(options.selectedFloor) || !groupIds.length) return null;
  const floorToSvgId = resolveConfiguredFloorToSvgId(options.floorOrder, new Set(groupIds));
  const selectedId = floorToSvgId.get(options.selectedFloor);
  return selectedId ? describeFloorSelection(selectedId, floorToSvgId, options) : null;
}
const isKeptVisible = (group: FloorGroupInfo, selection: FloorSelection): boolean =>
  normalizeFloorIdToken(group.keepWith ?? '') === normalizeFloorIdToken(selection.selectedId) ||
  selection.stackedIds.has(group.id);
export function getFloorGroupRole(
  group: FloorGroupInfo,
  selection: FloorSelection
): FloorGroupRole {
  if (group.id === selection.selectedId) return 'selected';
  if (group.id === selection.groundOverlayId) return 'groundOverlay';
  return isKeptVisible(group, selection) ? 'faded' : 'hidden';
}
const FLOOR_GROUP_ID_PATTERN = /(ground|underground|basement|bunker|tunnel|garage|floor|level)/i;
function getTopLevelFloorGroups(svgElement: SVGElement): SVGGElement[] {
  return Array.from(svgElement.children).filter(
    (child): child is SVGGElement =>
      child instanceof SVGGElement && !!child.id && FLOOR_GROUP_ID_PATTERN.test(child.id)
  );
}
function styleFloorGroup(group: SVGGElement, selection: FloorSelection): void {
  const info = { id: group.id, keepWith: group.getAttribute('data-keep-with-group') };
  Object.assign(group.style, FLOOR_GROUP_STYLES[getFloorGroupRole(info, selection)]);
}
/** Shows the selected floor's group on top of the groups kept with it and hides the rest. */
export function applyFloorVisibility(
  svgElement: SVGElement,
  options: FloorVisibilityOptions
): void {
  const groups = getTopLevelFloorGroups(svgElement);
  const groupIds = groups.map(({ id }) => id);
  const selection = getFloorSelection(groupIds, options);
  if (!selection) return;
  groups.forEach((group) => styleFloorGroup(group, selection));
  const selectedGroup = groups.findLast((group) => group.id === selection.selectedId);
  selectedGroup?.parentNode?.appendChild(selectedGroup);
}
export type WheelAction = 'zoom' | 'floor';
/** Shift+wheel zooms and Ctrl+wheel changes floors; other wheels keep the browser default. */
export function getWheelAction(
  event: Pick<WheelEvent, 'shiftKey' | 'ctrlKey'>,
  hasMultipleFloors: boolean
): WheelAction | undefined {
  if (event.shiftKey) return 'zoom';
  return event.ctrlKey && hasMultipleFloors ? 'floor' : undefined;
}
const snapZoom = (zoom: number, snap: number): number =>
  snap > 0 ? Math.round(zoom / snap) * snap : zoom;
/** One zoom step per wheel event (out when scrolling down), snapped to the map's zoom snap. */
export function getWheelZoom(
  zoom: number,
  deltaY: number,
  options: { zoomDelta?: number; zoomSnap?: number } = {}
): number {
  const step = options.zoomDelta ?? 1;
  return snapZoom(zoom + (deltaY > 0 ? -step : step), options.zoomSnap ?? 1);
}
/** Scrolling up selects the next floor in navigation order, scrolling down the previous one. */
export function getWheelFloor(
  floors: readonly string[],
  selectedFloor: string,
  deltaY: number
): string | undefined {
  const index = floors.indexOf(selectedFloor);
  if (index === -1) return undefined;
  return floors[index + (deltaY < 0 ? 1 : -1)];
}
