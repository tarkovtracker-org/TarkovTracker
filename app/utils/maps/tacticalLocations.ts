import { isDrawableMapPosition } from '@/utils/maps/mapLocations';
import type { MapHazard, MapPosition, MapSwitch, TarkovMap } from '@/types/tarkov';
export type MapHazardKind = 'minefield' | 'sniper' | 'other';
/** Height range used for floor badges; the position is always drawable. */
type TacticalElevation = { position: MapPosition; top?: number; bottom?: number };
export type TacticalHazard = {
  kind: MapHazardKind;
  /** Area to draw; null falls back to a pin at the position. */
  outline: MapPosition[] | null;
  elevation: TacticalElevation;
};
export type TacticalSwitch = {
  /** Translated name, or null when upstream has none. */
  name: string | null;
  /** Names of the switches this one unlocks, and of those that must be used before it. */
  unlocks: (string | null)[];
  requires: (string | null)[];
  elevation: TacticalElevation;
};
export type TacticalLock = {
  keyId: string | null;
  needsPower: boolean;
  elevation: TacticalElevation;
};
/** Upstream lists are untrusted: anything that is not a list of objects reads as empty. */
const entriesOf = <T extends object>(value: T[] | null | undefined): T[] =>
  Array.isArray(value) ? value.filter((entry) => Boolean(entry) && typeof entry === 'object') : [];
const HAZARD_KINDS: Record<string, MapHazardKind> = { minefield: 'minefield', sniper: 'sniper' };
const hazardKind = (type: unknown): MapHazardKind =>
  typeof type === 'string' && Object.hasOwn(HAZARD_KINDS, type) ? HAZARD_KINDS[type]! : 'other';
const isFinitePoint = (point: MapPosition): boolean =>
  [point?.x, point?.z].every((value) => Number.isFinite(value));
/** One bad point would distort the whole area, so it rejects the outline instead of being skipped. */
function drawableOutline(map: TarkovMap, outline: MapHazard['outline']): MapPosition[] | null {
  if (!Array.isArray(outline) || outline.length < 3) return null;
  if (!outline.every(isFinitePoint)) return null;
  return outline.some((point) => isDrawableMapPosition(map, point)) ? outline : null;
}
function toHazard(map: TarkovMap, hazard: MapHazard): TacticalHazard[] {
  const outline = drawableOutline(map, hazard.outline);
  const position = [hazard.position, ...(outline ?? [])].find((point) =>
    isDrawableMapPosition(map, point)
  );
  if (!position) return [];
  const { top, bottom } = hazard;
  return [{ kind: hazardKind(hazard.hazardType), outline, elevation: { position, top, bottom } }];
}
export const getTacticalHazards = (map: TarkovMap): TacticalHazard[] =>
  entriesOf(map.hazards).flatMap((hazard) => toHazard(map, hazard));
/**
 * Switch names reach the map already translated ("D-2 Power Switch"). Without a translation the
 * internal scene name or its token is left over; those are never shown to players.
 */
const switchName = (name: unknown): string | null =>
  typeof name !== 'string' || !name.trim() || /^(switch_|@tt:)/i.test(name) ? null : name;
/**
 * The Lab's water surface is listed as a switch, but it is what the pump button moves. Matched by
 * ID because its translated name ("Water Level Switch") reads like a real control.
 */
const SCENERY_SWITCH_IDS: ReadonlySet<string> = new Set([
  'e7096cec97efb58f59f78f048792235f89318a94',
]);
const isUsableSwitch = ({ id }: MapSwitch): boolean => !SCENERY_SWITCH_IDS.has(id);
const unlockedIds = (entry: MapSwitch): string[] =>
  entriesOf(entry.activates)
    .filter(({ operation }) => operation === 'Unlock')
    .flatMap((target) => (target.switch ? [target.switch] : []));
export function getTacticalSwitches(map: TarkovMap): TacticalSwitch[] {
  const switches = entriesOf(map.switches).filter(isUsableSwitch);
  const namesWhere = (matches: (other: MapSwitch) => boolean) =>
    switches.filter(matches).map(({ name }) => switchName(name));
  return switches.flatMap((entry) => {
    const { position, top, bottom, name } = entry;
    if (!position || !isDrawableMapPosition(map, position)) return [];
    const targets = unlockedIds(entry);
    return [
      {
        name: switchName(name),
        unlocks: namesWhere(({ id }) => targets.includes(id)),
        requires: namesWhere((other) => unlockedIds(other).includes(entry.id)),
        elevation: { position, top, bottom },
      },
    ];
  });
}
/**
 * Doors only. Upstream "trunk" locks cover cars and safes, and many carry the Factory emergency
 * exit key as a placeholder on other maps, so they would name the wrong key.
 */
export const getTacticalLocks = (map: TarkovMap): TacticalLock[] =>
  entriesOf(map.locks).flatMap(({ lockType, key, needsPower, position, top, bottom }) => {
    if (lockType !== 'door' || !position || !isDrawableMapPosition(map, position)) return [];
    return [
      {
        keyId: typeof key === 'string' && key ? key : null,
        needsPower: needsPower === true,
        elevation: { position, top, bottom },
      },
    ];
  });
