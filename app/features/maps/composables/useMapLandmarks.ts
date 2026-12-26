import data from '@/data/mapLandmarks.json';
import { mapArtworkKey, isLandmarkOnFloor } from '@/features/maps/utils/mapElevation';
import { gameToLatLng } from '@/utils/mapCoordinates';
import type { TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
type Landmark = {
  text: string;
  position: number[];
  size?: number;
  rotation?: number | string;
  bottom?: number;
  top?: number;
};
const landmarks: Record<string, Landmark[]> = data;
function createLabel(label: Landmark) {
  const element = document.createElement('span');
  element.className =
    'absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-bold text-white text-shadow-[0_1px_3px_black,0_0_3px_black] [-webkit-text-stroke:2px_black] [paint-order:stroke_fill]';
  element.textContent = label.text;
  element.style.fontSize = `${Math.max(12, (label.size ?? 100) * 0.16)}px`;
  element.style.rotate = `${Number(label.rotation ?? 0)}deg`;
  return { element, point: gameToLatLng(label.position[0]!, label.position[1]!) };
}
function overlaps(a: DOMRect, b: DOMRect) {
  return (
    a.left < b.right + 4 && a.right + 4 > b.left && a.top < b.bottom + 3 && a.bottom + 3 > b.top
  );
}
function drawLabels(instance: L.Map, labels: Landmark[]) {
  const pane = instance.getPane('landmarks') ?? instance.createPane('landmarks');
  pane.style.zIndex = '300';
  pane.classList.add('pointer-events-none', 'leaflet-zoom-hide');
  const entries = labels.map(createLabel);
  pane.replaceChildren(...entries.map((entry) => entry.element));
  // Panning moves the pane. Measure once per settled zoom, before writing visibility.
  const layout = () => {
    for (const { element, point } of entries) {
      const { x, y } = instance.latLngToLayerPoint(point);
      element.style.left = `${x}px`;
      element.style.top = `${y}px`;
    }
    const boxes = entries.map(({ element }) => element.getBoundingClientRect());
    const visible: DOMRect[] = [];
    boxes.forEach((box, index) => {
      const hidden = visible.some((other) => overlaps(box, other));
      entries[index]!.element.style.visibility = hidden ? 'hidden' : 'visible';
      if (!hidden) visible.push(box);
    });
  };
  instance.on('viewreset zoomend', layout);
  layout();
  return () => {
    instance.off('viewreset zoomend', layout);
    pane.replaceChildren();
  };
}
export function useMapLandmarks(
  instance: Ref<L.Map | null>,
  map: Ref<TarkovMap>,
  floor: Ref<string>,
  enabled: Ref<boolean>
) {
  const labels = computed(() => landmarks[mapArtworkKey(map.value)] ?? []);
  watchEffect(
    (cleanup) => {
      if (!enabled.value || !instance.value || !labels.value.length) return;
      const active = labels.value.filter((label) =>
        isLandmarkOnFloor(map.value, floor.value, label)
      );
      cleanup(drawLabels(instance.value, active));
    },
    { flush: 'post' }
  );
  return computed(() => labels.value.length > 0);
}
