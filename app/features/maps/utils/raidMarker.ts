import { gameToLatLng } from '@/utils/mapCoordinates';
import type { RaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
import type L from 'leaflet';
// mdi:navigation points up before applying the screen-space heading.
export const NAVIGATION_ARROW_PATH = 'M12 2L4.5 20.29l.71.71L12 18l6.79 3l.71-.71z';
/** Screen-space rotation of a game heading, which differs per map rotation. */
export function markerHeading(instance: L.Map, position: RaidScreenshotPosition) {
  const { x, z, heading } = position;
  const origin = instance.project(gameToLatLng(x, z));
  const ahead = instance.project(gameToLatLng(x + Math.sin(heading), z + Math.cos(heading)));
  return Math.atan2(ahead.x - origin.x, origin.y - ahead.y);
}
