import {
  createElevationIndicator,
  getMapFloorDelta,
  getPositionFloor,
} from '@/features/maps/utils/mapElevation';
import { createMapIconSvg, MAP_ELEVATION_ARROW_PATHS } from '@/features/maps/utils/mapIcons';
import { gameToLatLng } from '@/utils/mapCoordinates';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { RaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
import type { TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
interface RaidPositionMarkerOptions {
  session: () => RaidPositionSession | undefined;
  map: () => TarkovMap;
  instance: Ref<L.Map | null>;
  leaflet: Ref<typeof L | null>;
  floor: Ref<string>;
  setFloor: (floor: string) => void;
  positionLabel: () => string;
  elevationLabel: (delta: number) => string;
}
function markerHeading(instance: L.Map, position: RaidScreenshotPosition) {
  const { x, z, heading } = position;
  const origin = instance.project(gameToLatLng(x, z));
  const ahead = instance.project(gameToLatLng(x + Math.sin(heading), z + Math.cos(heading)));
  return Math.atan2(ahead.x - origin.x, origin.y - ahead.y);
}
function createMarkerElement(
  labels: { position: string; elevation: string },
  heading: number,
  floorDelta: number
) {
  const element = document.createElement('span');
  element.dataset.testid = 'map-raid-position-marker';
  element.setAttribute('role', 'img');
  element.setAttribute(
    'aria-label',
    floorDelta ? `${labels.position}. ${labels.elevation}` : labels.position
  );
  element.className =
    'ring-primary-400 relative flex size-8 items-center justify-center rounded-full bg-black/85 text-white shadow-lg ring-2';
  const arrow = createMapIconSvg(MAP_ELEVATION_ARROW_PATHS.up, 'text-primary-300 size-6');
  arrow.style.rotate = `${heading}rad`;
  element.append(arrow);
  const floorBadge = createElevationIndicator(floorDelta, labels.elevation, false);
  if (floorBadge) {
    floorBadge.classList.add('absolute', '-top-2', '-right-2');
    element.append(floorBadge);
  }
  return element;
}
export function useRaidPositionMarker(options: RaidPositionMarkerOptions) {
  const position = computed(() => options.session()?.position.value);
  const following = computed(() => options.session()?.follow.value);
  const floorDelta = computed(() =>
    getMapFloorDelta(options.map(), options.floor.value, { position: position.value ?? undefined })
  );
  const labels = computed(() => ({
    position: options.positionLabel(),
    elevation: options.elevationLabel(floorDelta.value),
  }));
  let marker: L.Marker | undefined;
  function removeMarker() {
    marker?.remove();
    marker = undefined;
  }
  watch(
    [position, options.instance, options.leaflet, labels],
    ([point, instance, leaflet, markerLabels]) => {
      removeMarker();
      if (!point || !instance || !leaflet) return;
      const element = createMarkerElement(
        markerLabels,
        markerHeading(instance, point),
        floorDelta.value
      );
      marker = leaflet
        .marker(gameToLatLng(point.x, point.z), {
          interactive: false,
          keyboard: false,
          zIndexOffset: 1500,
          icon: leaflet.divIcon({
            className: 'pointer-events-none',
            html: element,
            iconSize: [32, 32],
          }),
        })
        .addTo(instance);
    },
    { immediate: true }
  );
  watch(
    [position, options.instance, following],
    ([point, instance, follow]) => {
      if (!point || !instance || !follow) return;
      const floor = getPositionFloor(options.map(), point);
      if (floor) options.setFloor(floor);
      instance.panTo(gameToLatLng(point.x, point.z), { animate: false });
    },
    { immediate: true }
  );
  onScopeDispose(removeMarker);
}
