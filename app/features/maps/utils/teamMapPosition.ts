import type { RaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
/** Past this age a teammate has probably moved on, so their marker fades. */
export const TEAM_POSITION_STALE_MS = 2 * 60_000;
/** Past this age a position says nothing useful, so it is neither shown nor sent. */
export const TEAM_POSITION_EXPIRY_MS = 10 * 60_000;
const TEAM_MAP_MESSAGE_VERSION = 1;
const MAX_COORDINATE = 10_000;
const MAP_ID_PATTERN = /^[\w-]{1,64}$/;
export interface TeamMapPoint extends RaidScreenshotPosition {
  mapId: string;
  capturedAt: number;
}
export type TeamPositionPlacement = 'right' | 'left' | 'top' | 'bottom';
/** Literal classes, so Tailwind finds every one of them. */
export interface TeamPositionColor {
  ring: string;
  arrow: string;
  label: string;
  swatch: string;
}
// The viewer's own marker is info blue, so blue is left out. Neighbours in the list are far
// apart in hue and lightness because most squads only reach the first four.
const TEAM_POSITION_COLORS: readonly TeamPositionColor[] = [
  {
    ring: 'ring-fuchsia-400',
    arrow: 'text-fuchsia-300',
    label: 'bg-fuchsia-300',
    swatch: 'bg-fuchsia-400',
  },
  { ring: 'ring-lime-400', arrow: 'text-lime-300', label: 'bg-lime-300', swatch: 'bg-lime-400' },
  {
    ring: 'ring-orange-400',
    arrow: 'text-orange-300',
    label: 'bg-orange-300',
    swatch: 'bg-orange-400',
  },
  {
    ring: 'ring-yellow-300',
    arrow: 'text-yellow-200',
    label: 'bg-yellow-200',
    swatch: 'bg-yellow-300',
  },
  {
    ring: 'ring-violet-400',
    arrow: 'text-violet-300',
    label: 'bg-violet-300',
    swatch: 'bg-violet-400',
  },
  { ring: 'ring-red-400', arrow: 'text-red-300', label: 'bg-red-300', swatch: 'bg-red-400' },
  {
    ring: 'ring-emerald-400',
    arrow: 'text-emerald-300',
    label: 'bg-emerald-300',
    swatch: 'bg-emerald-400',
  },
  { ring: 'ring-cyan-300', arrow: 'text-cyan-200', label: 'bg-cyan-200', swatch: 'bg-cyan-300' },
  { ring: 'ring-rose-300', arrow: 'text-rose-200', label: 'bg-rose-200', swatch: 'bg-rose-300' },
  {
    ring: 'ring-stone-300',
    arrow: 'text-stone-200',
    label: 'bg-stone-200',
    swatch: 'bg-stone-300',
  },
];
const PLACEMENTS: readonly TeamPositionPlacement[] = ['right', 'left', 'top', 'bottom'];
/** Taken from the whole roster, so every teammate sees the same color for the same player. */
export function teamPositionColor(roster: readonly string[], userId: string): TeamPositionColor {
  const index = Math.max(0, [...roster].sort().indexOf(userId));
  return TEAM_POSITION_COLORS[index % TEAM_POSITION_COLORS.length]!;
}
/** Teammates standing together keep readable names because each label takes its own side. */
export function teamPositionPlacement(index: number): TeamPositionPlacement {
  return PLACEMENTS[index % PLACEMENTS.length]!;
}
export function isTeamPositionExpired(point: Pick<TeamMapPoint, 'capturedAt'>, now: number) {
  return now - point.capturedAt >= TEAM_POSITION_EXPIRY_MS;
}
export function isTeamPositionStale(point: Pick<TeamMapPoint, 'capturedAt'>, now: number) {
  return now - point.capturedAt >= TEAM_POSITION_STALE_MS;
}
/**
 * The age travels instead of a timestamp, so a teammate whose clock is wrong still shows the
 * right age.
 */
export function createTeamPositionMessage(userId: string, point: TeamMapPoint, now: number) {
  return {
    v: TEAM_MAP_MESSAGE_VERSION,
    userId,
    mapId: point.mapId,
    x: point.x,
    y: point.y,
    z: point.z,
    heading: point.heading,
    ageMs: Math.max(0, Math.round(now - point.capturedAt)),
  };
}
export function createTeamClearMessage(userId: string) {
  return { v: TEAM_MAP_MESSAGE_VERSION, userId };
}
type MessageFields = Record<string, unknown>;
function readFields(payload: unknown): MessageFields | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const fields = payload as MessageFields;
  return fields.v === TEAM_MAP_MESSAGE_VERSION ? fields : null;
}
function isCoordinate(value: unknown): value is number {
  return Number.isFinite(value) && Math.abs(value as number) <= MAX_COORDINATE;
}
function isLiveAge(value: unknown): value is number {
  return (
    Number.isFinite(value) && (value as number) >= 0 && Number(value) < TEAM_POSITION_EXPIRY_MS
  );
}
function readSender(fields: MessageFields | null, teammates: readonly string[]): string | null {
  const sender = fields?.userId;
  return typeof sender === 'string' && teammates.includes(sender) ? sender : null;
}
function readPoint(fields: MessageFields, now: number): TeamMapPoint | null {
  const { mapId, x, y, z, heading, ageMs } = fields;
  if (typeof mapId !== 'string' || !MAP_ID_PATTERN.test(mapId)) return null;
  if (![x, y, z, heading].every(isCoordinate) || !isLiveAge(ageMs)) return null;
  return { mapId, x, y, z, heading, capturedAt: now - ageMs } as TeamMapPoint;
}
/** Everything on the channel came from another browser, so anything unexpected is dropped. */
export function parseTeamPositionMessage(
  payload: unknown,
  teammates: readonly string[],
  now: number
): { userId: string; point: TeamMapPoint } | null {
  const fields = readFields(payload);
  const userId = readSender(fields, teammates);
  const point = fields && userId ? readPoint(fields, now) : null;
  return userId && point ? { userId, point } : null;
}
export function parseTeamClearMessage(
  payload: unknown,
  teammates: readonly string[]
): string | null {
  return readSender(readFields(payload), teammates);
}
