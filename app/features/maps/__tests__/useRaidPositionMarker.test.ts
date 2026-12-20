import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, shallowRef } from 'vue';
import maps from '@/data/maps.json';
import { useRaidMarkerAppearance } from '@/features/maps/composables/useRaidMarkerAppearance';
import { useRaidPositionMarker } from '@/features/maps/composables/useRaidPositionMarker';
import type { MapSvgConfig, TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
function setupMarker() {
  const scope = effectScope();
  const position = shallowRef({ x: 130, y: 17, z: 65, heading: 0, capturedAt: 1 });
  const loading = ref(false);
  const canCleanup = ref(true);
  const checkVisibility = vi.fn(() => true);
  const confirmedMapId = ref<string>();
  const follow = ref(false);
  const floor = ref('Ground_Level');
  const positionLabel = ref('Last position');
  const playerLabel = ref('You');
  const elevationLabel = ref('Go down');
  const remove = vi.fn();
  const onScreenshotPlotted = vi.fn();
  const setFloor = vi.fn((value: string) => {
    floor.value = value;
  });
  const panTo = vi.fn();
  const map = {
    id: 'ground-zero',
    name: 'Ground Zero',
    svg: maps.groundzero.svg as unknown as MapSvgConfig,
  } as TarkovMap;
  const instance = {
    panTo,
    project: ({ lat, lng }: L.LatLngLiteral) => ({ x: -lat, y: -lng }),
  } as unknown as L.Map;
  const marker = vi.fn(() => ({
    addTo: () => ({ remove, getElement: () => ({ checkVisibility }) }),
  }));
  const divIcon = vi.fn((options: L.DivIconOptions) => options);
  const leaflet = { marker, divIcon } as unknown as typeof L;
  scope.run(() =>
    useRaidPositionMarker({
      session: () => ({ position, follow, confirmedMapId, onScreenshotPlotted }),
      canCleanupScreenshots: () => canCleanup.value,
      map: () => map,
      instance: shallowRef(instance),
      leaflet: shallowRef(leaflet),
      loading,
      floor,
      setFloor,
      positionLabel: () => positionLabel.value,
      playerLabel: () => playerLabel.value,
      elevationLabel: () => elevationLabel.value,
    })
  );
  const appearance = scope.run(useRaidMarkerAppearance)!;
  const element = () => divIcon.mock.lastCall![0].html as HTMLElement;
  return {
    scope,
    appearance,
    canCleanup,
    checkVisibility,
    loading,
    confirmedMapId,
    position,
    floor,
    follow,
    positionLabel,
    playerLabel,
    elevationLabel,
    remove,
    setFloor,
    panTo,
    onScreenshotPlotted,
    element,
  };
}
describe('raid position marker', () => {
  it('projects heading, replaces the elevation badge, and refreshes its labels with the locale', async () => {
    const marker = setupMarker();
    try {
      expect(Number.parseFloat(marker.element().querySelector('svg')!.style.rotate)).toBeCloseTo(
        -Math.PI / 2
      );
      expect(marker.element().getAttribute('aria-label')).toBe('Last position. Go down');
      expect(marker.element().textContent).toContain('You');
      expect(
        marker.element().querySelector('[data-raid-position-pulse]')?.getAttribute('aria-hidden')
      ).toBe('true');
      expect(marker.element().querySelector('.map-elevation')).not.toBeNull();
      expect(marker.panTo).not.toHaveBeenCalled();
      marker.positionLabel.value = 'Dernière position';
      marker.playerLabel.value = 'Vous';
      marker.elevationLabel.value = 'Descendre';
      await nextTick();
      expect(marker.element().getAttribute('aria-label')).toBe('Dernière position. Descendre');
      expect(marker.element().textContent).toContain('Vous');
      expect(marker.remove).toHaveBeenCalledTimes(1);
      marker.floor.value = 'Garage';
      await nextTick();
      expect(marker.element().querySelector('.map-elevation')).toBeNull();
      expect(marker.remove).toHaveBeenCalledTimes(2);
    } finally {
      marker.scope.stop();
    }
    expect(marker.remove).toHaveBeenCalledTimes(3);
  });
  it('resizes and switches style without replacing the plotted marker or disturbing follow', async () => {
    localStorage.removeItem('map_raid_marker_appearance');
    const marker = setupMarker();
    try {
      const element = marker.element();
      const face = element.querySelector<HTMLElement>('[data-raid-marker-face]')!;
      const pulse = element.querySelector<HTMLElement>('[data-raid-position-pulse]')!;
      const heading = element.querySelector('svg')?.style.rotate;
      expect(face.style.width).toBe('100%');
      expect(pulse.hidden).toBe(false);
      marker.appearance.value = { style: 'arrow', size: 75 };
      await nextTick();
      expect(marker.element()).toBe(element);
      expect(face.style.width).toBe('75%');
      expect(pulse.hidden).toBe(true);
      expect(element.querySelector('.rounded-full.ring-2')).toBeNull();
      expect(element.querySelector('svg')?.classList.contains('stroke-black')).toBe(true);
      expect(element.querySelector('svg')?.style.rotate).toBe(heading);
      expect(element.querySelector('.map-elevation')).not.toBeNull();
      expect(marker.remove).not.toHaveBeenCalled();
      expect(marker.panTo).not.toHaveBeenCalled();
      expect(marker.setFloor).not.toHaveBeenCalled();
      expect(marker.onScreenshotPlotted).not.toHaveBeenCalled();
    } finally {
      marker.scope.stop();
      localStorage.removeItem('map_raid_marker_appearance');
    }
  });
  it('does not plot or follow a capture on a map that differs from the confirmed raid map', async () => {
    const marker = setupMarker();
    try {
      marker.confirmedMapId.value = 'some-other-map';
      marker.follow.value = true;
      await nextTick();
      expect(marker.remove).toHaveBeenCalledOnce();
      expect(marker.panTo).not.toHaveBeenCalled();
      marker.confirmedMapId.value = 'ground-zero';
      await nextTick();
      expect(marker.panTo).toHaveBeenCalledOnce();
    } finally {
      marker.scope.stop();
    }
  });
  it('follows the capture to its floor and map coordinates only when enabled', async () => {
    const marker = setupMarker();
    try {
      expect(marker.setFloor).not.toHaveBeenCalled();
      marker.follow.value = true;
      await nextTick();
      expect(marker.setFloor).toHaveBeenCalledExactlyOnceWith('Garage');
      expect(marker.panTo).toHaveBeenCalledExactlyOnceWith(
        { lat: 65, lng: 130 },
        { animate: false }
      );
    } finally {
      marker.scope.stop();
    }
  });
  it('acknowledges a capture only when plotted on the ready raid map', async () => {
    const marker = setupMarker();
    try {
      marker.onScreenshotPlotted.mockClear();
      marker.loading.value = true;
      marker.position.value = { x: 131, y: 17, z: 66, heading: 0, capturedAt: 2 };
      await nextTick();
      expect(marker.onScreenshotPlotted).not.toHaveBeenCalled();
      marker.confirmedMapId.value = 'another-map';
      marker.loading.value = false;
      await nextTick();
      expect(marker.onScreenshotPlotted).not.toHaveBeenCalled();
      marker.confirmedMapId.value = 'ground-zero';
      await nextTick();
      expect(marker.onScreenshotPlotted).toHaveBeenCalledExactlyOnceWith(
        marker.position.value,
        expect.any(Function)
      );
    } finally {
      marker.scope.stop();
    }
  });
  it('does not acknowledge a hidden map and revokes an in-flight acknowledgment when it hides', async () => {
    const marker = setupMarker();
    try {
      marker.canCleanup.value = false;
      marker.position.value = { x: 131, y: 17, z: 66, heading: 0, capturedAt: 2 };
      await nextTick();
      expect(marker.onScreenshotPlotted).not.toHaveBeenCalled();
      marker.checkVisibility.mockReturnValue(false);
      marker.canCleanup.value = true;
      await nextTick();
      expect(marker.onScreenshotPlotted).not.toHaveBeenCalled();
      marker.checkVisibility.mockReturnValue(true);
      marker.position.value = { ...marker.position.value, capturedAt: 3 };
      await nextTick();
      expect(marker.onScreenshotPlotted).toHaveBeenCalledOnce();
      const isStillPlotted = marker.onScreenshotPlotted.mock.lastCall![1];
      expect(isStillPlotted()).toBe(true);
      marker.canCleanup.value = false;
      expect(isStillPlotted()).toBe(false);
    } finally {
      marker.scope.stop();
    }
  });
  it('follows the latest capture after the loading map has fitted its bounds', async () => {
    const marker = setupMarker();
    try {
      marker.loading.value = true;
      marker.follow.value = true;
      marker.position.value = { x: 131, y: 17, z: 66, heading: 0, capturedAt: 2 };
      await nextTick();
      expect(marker.setFloor).not.toHaveBeenCalled();
      expect(marker.panTo).not.toHaveBeenCalled();
      marker.loading.value = false;
      await nextTick();
      expect(marker.setFloor).toHaveBeenCalledExactlyOnceWith('Garage');
      expect(marker.panTo).toHaveBeenCalledExactlyOnceWith(
        { lat: 66, lng: 131 },
        { animate: false }
      );
    } finally {
      marker.scope.stop();
    }
  });
});
