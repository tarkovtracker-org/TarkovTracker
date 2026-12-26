import floorData from '@/data/mapFloors.json';
import { createMapIconSvg, MAP_ELEVATION_ARROW_PATHS } from '@/features/maps/utils/mapIcons';
import type { TarkovMap } from '@/types/tarkov';
type Bounds = number[][];
type Extent = { height: number[]; bounds?: Bounds[] };
type FloorConfig = {
  order: string[];
  base: string;
  height: number[];
  layers: Array<{ floor: string; extents: Extent[] }>;
};
export type MapElevation = {
  position?: { x: number; y?: number; z: number };
  top?: number;
  bottom?: number;
};
const configs: Record<string, FloorConfig> = floorData;
const inBounds = (position: NonNullable<MapElevation['position']>, bounds: Bounds): boolean =>
  [position.x, position.z].every(
    (value, axis) =>
      value >= Math.min(bounds[0]![axis]!, bounds[1]![axis]!) &&
      value <= Math.max(bounds[0]![axis]!, bounds[1]![axis]!)
  );
const inHeight = (height: number, range: number[]): boolean =>
  height >= range[0]! && height < range[1]!;
export function mapArtworkKey(map: TarkovMap): string {
  if (typeof map.svg === 'object') return map.svg.file.replace(/\.svg$/, '').toLowerCase();
  return map.tile?.elevationKey ?? '';
}
function getRenderedFloors(map: TarkovMap): readonly string[] {
  const render = typeof map.svg === 'object' ? map.svg : map.tile;
  return render?.floors ?? [];
}
function getConfig(map: TarkovMap): FloorConfig | undefined {
  if (getRenderedFloors(map).length < 2) return undefined;
  return configs[mapArtworkKey(map)];
}
function floorsAtHeight(
  config: FloorConfig,
  position: NonNullable<MapElevation['position']>,
  y: number
): string[] {
  const matches = config.layers.flatMap((layer) =>
    layer.extents
      .filter(
        (extent) =>
          inHeight(y, extent.height) &&
          (!extent.bounds || extent.bounds.some((bounds) => inBounds(position, bounds)))
      )
      .map((extent) => ({ floor: layer.floor, scoped: Boolean(extent.bounds) }))
  );
  const scoped = matches.filter((match) => match.scoped);
  const floors = (scoped.length ? scoped : matches).map((match) => match.floor);
  return floors.length ? floors : inHeight(y, config.height) ? [config.base] : [];
}
/** Switch floors only when the extents resolve to one rendered floor. */
export function getPositionFloor(
  map: TarkovMap,
  position: { x: number; y: number; z: number }
): string | undefined {
  const config = getConfig(map);
  if (!config) return undefined;
  const floors = new Set(floorsAtHeight(config, position, position.y));
  if (floors.size !== 1) return undefined;
  return getRenderedFloors(map).find((floor) => floors.has(floor));
}
function heightSamples(marker: MapElevation, config: FloorConfig): number[] {
  const { bottom, top } = marker;
  if (![bottom, top].every(Number.isFinite)) return [marker.position?.y ?? NaN];
  return intervalSamples(bottom!, top!, config);
}
function intervalSamples(bottom: number, top: number, config: FloorConfig): number[] {
  if (bottom > top) return [];
  if (bottom === top) return [bottom];
  const edges = heightEdges(bottom, top, config);
  return heightIntervals(edges).map(([low, high]) => (low + high) / 2);
}
function heightEdges(bottom: number, top: number, config: FloorConfig): number[] {
  return [
    bottom,
    top,
    ...config.layers.flatMap((layer) => layer.extents.flatMap((extent) => extent.height)),
    ...config.height,
  ]
    .filter((y) => y >= bottom && y <= top)
    .sort((a, b) => a - b);
}
function floorIndices(config: FloorConfig, marker: MapElevation): number[] {
  const samples = heightSamples(marker, config);
  if (!samples.length || !samples.every(Number.isFinite)) return [-1];
  const floors = samples.map((y) => floorsAtHeight(config, marker.position!, y));
  if (floors.some((names) => !names.length)) return [-1];
  return floors.flat().map((floor) => config.order.indexOf(floor));
}
type TaskVolume = { position: { x: number; y: number; z: number }; bottom: number; top: number };
function taskVolume({ position, bottom = NaN, top = NaN }: MapElevation): TaskVolume | undefined {
  if (position?.y === undefined) return;
  const { x, y, z } = position;
  if (!(bottom < y && y < top)) return;
  return { position: { x, y, z }, bottom, top };
}
/** Only task trigger volumes get a spill allowance. Keep uncertain or multi-level ranges intact. */
export function objectiveElevation(map: TarkovMap, zone: MapElevation): MapElevation {
  const volume = taskVolume(zone);
  const config = getConfig(map);
  if (!volume || !config) return zone;
  return resolveTaskFloor(map, config, volume) ?? zone;
}
function resolveTaskFloor(map: TarkovMap, config: FloorConfig, volume: TaskVolume) {
  const center = getPositionFloor(map, volume.position);
  if (!center) return;
  return hasMinorSpill(config, volume, center) ? { position: volume.position } : undefined;
}
function hasMinorSpill(config: FloorConfig, volume: TaskVolume, center: string) {
  const { position, bottom, top } = volume;
  const edges = heightEdges(bottom, top, config);
  const centerIndex = config.order.indexOf(center);
  const levels = new Set([centerIndex]);
  let spill = 0;
  for (const [low, high] of heightIntervals(edges)) {
    const floors = new Set(floorsAtHeight(config, position, (low + high) / 2));
    if (floors.size !== 1) return false;
    const floor = floors.values().next().value!;
    levels.add(config.order.indexOf(floor));
    if (floor !== center) spill += high - low;
  }
  return isSmallOverlap(levels, spill, top - bottom);
}
function isSmallOverlap(levels: Set<number>, spill: number, height: number) {
  return (
    !levels.has(-1) &&
    Math.max(...levels) - Math.min(...levels) === 1 &&
    spill <= Math.min(1, height * 0.3)
  );
}
function heightIntervals(edges: number[]): [number, number][] {
  return edges
    .slice(1)
    .flatMap((edge, i) => (edge > edges[i]! ? [[edges[i]!, edge] as [number, number]] : []));
}
/** Match every floor covered by the height range, including zones that span levels. */
export function zoneFloorKey(map: TarkovMap, marker: MapElevation): string {
  const config = getConfig(map);
  if (!config) return 'flat';
  const floors = marker.position ? floorIndices(config, marker) : [-1];
  if (floors.includes(-1)) return JSON.stringify([marker.bottom, marker.top, marker.position?.y]);
  return [...new Set(floors)].sort().join(',');
}
function floorDistance(selected: number, indices: number[]): number {
  if (selected < 0 || indices.includes(-1)) return 0;
  return Math.min(Math.max(selected, Math.min(...indices)), Math.max(...indices)) - selected;
}
/** Signed number of selectable levels toward a marker. Unknown/ambiguous heights have no arrow. */
export function getMapFloorDelta(
  map: TarkovMap,
  selectedFloor: string,
  marker: MapElevation
): number {
  const config = getConfig(map);
  const position = marker.position;
  if (!config || !position || ![position.x, position.z].every(Number.isFinite)) return 0;
  return floorDistance(config.order.indexOf(selectedFloor), floorIndices(config, marker));
}
/** Floor badge position on a pin: on the head's upper-left shoulder, growing away from the head. */
const PIN_BADGE_POSITION_CLASS =
  'absolute -top-1.5 right-5.5 origin-bottom-right group-[.map-pin--lock]/pin:scale-115';
/** One level is clear from the arrow alone; more levels add the count beside it. */
function levelCount(delta: number): HTMLElement[] {
  if (Math.abs(delta) < 2) return [];
  const count = document.createElement('span');
  count.className = 'pr-0.5';
  count.textContent = String(Math.abs(delta));
  return [count];
}
/**
 * Always-visible floor badge: a solid arrow toward the marker's floor, plus the number of levels
 * when it is more than one. The translated description is the badge's accessible name.
 */
export function createElevationIndicator(
  delta: number,
  label: string,
  onPin = true
): HTMLElement | null {
  if (!delta) return null;
  const direction = delta > 0 ? 'up' : 'down';
  const indicator = document.createElement('span');
  indicator.className = `map-elevation pointer-events-none inline-flex h-4.5 min-w-4.5 items-center justify-center gap-px rounded-full bg-black/85 px-0.5 text-[11px] leading-none font-bold text-white tabular-nums shadow-[0_1px_3px_rgba(0,0,0,0.7)] ring-1 ring-white/80 ${onPin ? PIN_BADGE_POSITION_CLASS : ''}`;
  indicator.dataset.direction = direction;
  indicator.append(
    createMapIconSvg(MAP_ELEVATION_ARROW_PATHS[direction], 'size-3.5 shrink-0'),
    ...levelCount(delta)
  );
  indicator.setAttribute('role', 'img');
  indicator.setAttribute('aria-label', label);
  indicator.title = label;
  return indicator;
}
/** Resolve each height band separately. A mall shop can sit inside the broad base range
 * but belong exclusively to an upper floor within that floor's spatial bounds. */
export function isLandmarkOnFloor(
  map: TarkovMap,
  floor: string,
  label: { position: number[]; bottom?: number; top?: number }
): boolean {
  const config = getConfig(map);
  if (!config) return true;
  const position = { x: label.position[0]!, z: label.position[1]! };
  const samples = intervalSamples(label.bottom ?? -Infinity, label.top ?? Infinity, config);
  return samples.some((y) => floorsAtHeight(config, position, y).includes(floor));
}
