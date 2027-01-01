import { createElevationIndicator, getMapFloorDelta } from '@/features/maps/utils/mapElevation';
import { createMapIconSvg } from '@/features/maps/utils/mapIcons';
import { markerHeading, NAVIGATION_ARROW_PATH } from '@/features/maps/utils/raidMarker';
import { gameToLatLng } from '@/utils/mapCoordinates';
import type {
  TeamMapMember,
  TeamMapPositionsSession,
} from '@/features/maps/composables/useAppTeamMapPositions';
import type { TeamMapPoint, TeamPositionPlacement } from '@/features/maps/utils/teamMapPosition';
import type { TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
interface TeamPositionMarkersOptions {
  session: TeamMapPositionsSession | undefined;
  map: () => TarkovMap;
  instance: Ref<L.Map | null>;
  leaflet: Ref<typeof L | null>;
  floor: Ref<string>;
  nameLabel: (member: TeamMapMember) => string;
  ageLabel: (ageMs: number) => string;
  positionLabel: (name: string, age: string) => string;
  elevationLabel: (delta: number) => string;
}
interface MarkerLabels {
  name: string;
  age: string;
  position: string;
  elevation: string;
}
type PlottedMember = TeamMapMember & { point: TeamMapPoint };
const MARKER_SIZE = 30;
const PLACEMENT_CLASSES: Record<TeamPositionPlacement, string> = {
  right: 'top-1/2 left-full ml-1 -translate-y-1/2',
  left: 'top-1/2 right-full mr-1 -translate-y-1/2',
  top: 'bottom-full left-1/2 mb-1 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-1 -translate-x-1/2',
};
function isSharedOnMap(map: TarkovMap, mapId: string) {
  return map.id === mapId || map.mergedIds?.includes(mapId) === true;
}
function createCore(member: PlottedMember, heading: number) {
  const core = document.createElement('span');
  core.className = `grid size-full place-items-center rounded-full bg-black/85 shadow-lg ring-2 ring-offset-1 ring-offset-black ${member.color.ring}`;
  const arrow = createMapIconSvg(
    NAVIGATION_ARROW_PATH,
    `size-[72%] drop-shadow-sm ${member.color.arrow}`
  );
  arrow.style.rotate = `${heading}rad`;
  core.append(arrow);
  return core;
}
/** Another player chose this name, so it only ever becomes text. */
function createLabel(member: PlottedMember, labels: MarkerLabels) {
  const label = document.createElement('span');
  label.setAttribute('aria-hidden', 'true');
  label.className = `absolute flex max-w-36 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] leading-tight font-bold whitespace-nowrap text-black shadow-sm ring-1 ring-black ${member.color.label} ${PLACEMENT_CLASSES[member.placement]}`;
  const name = document.createElement('span');
  name.className = 'truncate';
  name.textContent = labels.name;
  const age = document.createElement('span');
  age.className = 'shrink-0 font-medium tabular-nums';
  age.textContent = labels.age;
  label.append(name, age);
  return label;
}
function createMarkerElement(
  member: PlottedMember,
  labels: MarkerLabels,
  heading: number,
  floorDelta: number
) {
  const element = document.createElement('span');
  element.dataset.testid = 'map-team-position-marker';
  element.dataset.memberId = member.id;
  element.setAttribute('role', 'img');
  element.setAttribute(
    'aria-label',
    floorDelta ? `${labels.position}. ${labels.elevation}` : labels.position
  );
  element.className = `relative grid size-full place-items-center ${member.stale ? 'opacity-60' : ''}`;
  element.append(createCore(member, heading), createLabel(member, labels));
  const floorBadge = createElevationIndicator(floorDelta, labels.elevation, false);
  if (floorBadge) {
    floorBadge.classList.add('absolute', '-top-2.5', '-right-2.5', 'z-10');
    element.append(floorBadge);
  }
  return element;
}
/** Draws every teammate who shared a recent position on the map that is open. */
export function useTeamPositionMarkers(options: TeamPositionMarkersOptions) {
  const { session } = options;
  if (!session) return;
  const plotted = computed(() =>
    session.members.value.filter(
      (member): member is PlottedMember =>
        member.point !== null && isSharedOnMap(options.map(), member.point.mapId)
    )
  );
  const drawn = computed(() =>
    plotted.value.map((member) => {
      const name = options.nameLabel(member);
      const age = options.ageLabel(member.ageMs);
      const floorDelta = getMapFloorDelta(options.map(), options.floor.value, {
        position: member.point,
      });
      const elevation = options.elevationLabel(floorDelta);
      const position = options.positionLabel(name, age);
      return { member, floorDelta, labels: { name, age, position, elevation } };
    })
  );
  let markers: L.Marker[] = [];
  const removeMarkers = () => {
    for (const marker of markers) marker.remove();
    markers = [];
  };
  watch(
    [drawn, options.instance, options.leaflet],
    ([entries, instance, leaflet]) => {
      removeMarkers();
      if (!instance || !leaflet) return;
      markers = entries.map(({ member, floorDelta, labels }) =>
        leaflet
          .marker(gameToLatLng(member.point.x, member.point.z), {
            interactive: false,
            keyboard: false,
            // Below the viewer's own marker, above every objective.
            zIndexOffset: 1400,
            icon: leaflet.divIcon({
              className: 'pointer-events-none',
              html: createMarkerElement(
                member,
                labels,
                markerHeading(instance, member.point),
                floorDelta
              ),
              iconSize: [MARKER_SIZE, MARKER_SIZE],
            }),
          })
          .addTo(instance)
      );
    },
    { immediate: true }
  );
  const release = session.watchFromMap();
  onScopeDispose(() => {
    release();
    removeMarkers();
  });
}
