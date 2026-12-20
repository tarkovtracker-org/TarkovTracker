import {
  useRaidMarkerAppearance,
  type RaidMarkerAppearance,
} from '@/features/maps/composables/useRaidMarkerAppearance';
import {
  createElevationIndicator,
  getMapFloorDelta,
  getPositionFloor,
} from '@/features/maps/utils/mapElevation';
import { createMapIconSvg } from '@/features/maps/utils/mapIcons';
import { gameToLatLng } from '@/utils/mapCoordinates';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { RaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
import type { TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
interface RaidPositionMarkerOptions {
  session: () =>
    | Pick<RaidPositionSession, 'position' | 'follow' | 'confirmedMapId' | 'onScreenshotPlotted'>
    | undefined;
  canCleanupScreenshots: () => boolean;
  map: () => TarkovMap;
  instance: Ref<L.Map | null>;
  leaflet: Ref<typeof L | null>;
  loading: Ref<boolean>;
  floor: Ref<string>;
  setFloor: (floor: string) => void;
  positionLabel: () => string;
  playerLabel: () => string;
  elevationLabel: (delta: number) => string;
}
const MARKER_SIZE = 40;
const CORE_CLASSES = 'grid size-full place-items-center';
const RING_CLASSES =
  'from-info-800 ring-info-100 shadow-info-500/70 rounded-full bg-linear-to-b to-black shadow-lg ring-2 ring-offset-2 ring-offset-black';
// mdi:navigation points up before applying the screen-space heading.
const NAVIGATION_ARROW_PATH = 'M12 2L4.5 20.29l.71.71L12 18l6.79 3l.71-.71z';
function markerHeading(instance: L.Map, position: RaidScreenshotPosition) {
  const { x, z, heading } = position;
  const origin = instance.project(gameToLatLng(x, z));
  const ahead = instance.project(gameToLatLng(x + Math.sin(heading), z + Math.cos(heading)));
  return Math.atan2(ahead.x - origin.x, origin.y - ahead.y);
}
function createMarkerElement(
  labels: { position: string; player: string; elevation: string },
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
  element.className = 'relative isolate grid size-full place-items-center';
  const face = document.createElement('span');
  face.className =
    'absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center';
  face.dataset.raidMarkerFace = '';
  element.append(face);
  const pulse = document.createElement('span');
  pulse.dataset.raidPositionPulse = '';
  pulse.setAttribute('aria-hidden', 'true');
  pulse.className =
    'border-info-100/80 pointer-events-none absolute inset-0 -z-10 rounded-full border-2 motion-safe:animate-ping motion-safe:[animation-duration:2.6s]';
  const core = document.createElement('span');
  const arrow = createMapIconSvg(NAVIGATION_ARROW_PATH, 'text-info-50 size-[70%] drop-shadow-sm');
  arrow.style.rotate = `${heading}rad`;
  core.append(arrow);
  const player = document.createElement('span');
  player.setAttribute('aria-hidden', 'true');
  player.className =
    'bg-info-100 pointer-events-none absolute top-full left-1/2 -translate-x-1/2 rounded-full px-2 py-0.5 text-[10px] leading-none font-bold tracking-wide whitespace-nowrap text-black uppercase shadow-sm ring-1 ring-black';
  player.textContent = labels.player;
  face.append(pulse, core, player);
  const floorBadge = createElevationIndicator(floorDelta, labels.elevation, false);
  if (floorBadge) {
    floorBadge.classList.add('absolute', '-top-2', '-right-2', 'z-10');
    face.append(floorBadge);
  }
  const updateAppearance = ({ style, size }: RaidMarkerAppearance) => {
    const arrowOnly = style === 'arrow';
    face.style.width = face.style.height = `${size}%`;
    core.className = arrowOnly ? CORE_CLASSES : `${CORE_CLASSES} ${RING_CLASSES}`;
    pulse.hidden = player.hidden = arrowOnly;
    arrow.classList.toggle('stroke-black', arrowOnly);
    arrow.classList.toggle('stroke-[1.5]', arrowOnly);
  };
  return { element, updateAppearance };
}
export function useRaidPositionMarker(options: RaidPositionMarkerOptions) {
  const appearance = useRaidMarkerAppearance();
  const position = computed(() => {
    const session = options.session();
    const confirmedMap = session?.confirmedMapId?.value;
    if (confirmedMap && confirmedMap !== options.map().id) return undefined;
    return session?.position.value;
  });
  const following = computed(() => !options.loading.value && options.session()?.follow.value);
  const floorDelta = computed(() =>
    getMapFloorDelta(options.map(), options.floor.value, { position: position.value ?? undefined })
  );
  const labels = computed(() => ({
    position: options.positionLabel(),
    player: options.playerLabel(),
    elevation: options.elevationLabel(floorDelta.value),
  }));
  let marker: L.Marker | undefined;
  let updateMarkerAppearance: ((value: RaidMarkerAppearance) => void) | undefined;
  watch(appearance, (value) => updateMarkerAppearance?.(value));
  function removeMarker() {
    marker?.remove();
    marker = undefined;
    updateMarkerAppearance = undefined;
  }
  watch(
    [position, options.instance, options.leaflet, labels],
    ([point, instance, leaflet, markerLabels]) => {
      removeMarker();
      if (!point || !instance || !leaflet) return;
      const { element, updateAppearance } = createMarkerElement(
        markerLabels,
        markerHeading(instance, point),
        floorDelta.value
      );
      updateMarkerAppearance = updateAppearance;
      updateAppearance(appearance.value);
      marker = leaflet
        .marker(gameToLatLng(point.x, point.z), {
          interactive: false,
          keyboard: false,
          zIndexOffset: 1500,
          icon: leaflet.divIcon({
            className: 'pointer-events-none',
            html: element,
            iconSize: [MARKER_SIZE, MARKER_SIZE],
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
  const cleanupReady = computed(() => options.canCleanupScreenshots() && !options.loading.value);
  // Check the active surface after Vue has applied v-show, and again just before file removal.
  watch(
    [position, cleanupReady, options.instance, options.leaflet],
    ([point]) => {
      const plottedMarker = marker;
      if (!point || !plottedMarker) return;
      const isStillPlotted = () => {
        if (!cleanupReady.value || marker !== plottedMarker || point !== position.value)
          return false;
        return (
          plottedMarker.getElement()?.checkVisibility?.({
            opacityProperty: true,
            visibilityProperty: true,
          }) ?? false
        );
      };
      if (isStillPlotted()) options.session()?.onScreenshotPlotted(point, isStillPlotted);
    },
    { flush: 'post' }
  );
  onScopeDispose(removeMarker);
}
