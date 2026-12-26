import L from 'leaflet';
import { expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, shallowRef } from 'vue';
import maps from '@/data/maps.json';
import { useMapLandmarks } from '@/features/maps/composables/useMapLandmarks';
import type { TarkovMap } from '@/types/tarkov';
it('projects Customs labels, reveals overlaps after zoom and detaches on disable', async () => {
  const map = L.map(document.createElement('div'), { crs: L.CRS.Simple }).setView([0, 0], 0);
  const scope = effectScope();
  const enabled = ref(true);
  try {
    const customs = shallowRef(maps.customs as unknown as TarkovMap);
    scope.run(() => useMapLandmarks(shallowRef(map), customs, ref('Ground_Level'), enabled));
    await nextTick();
    const pane = map.getPane('landmarks')!;
    const label = (name: string) =>
      Array.from(pane.querySelectorAll('span')).find((el) => el.textContent === name)!;
    const bigRed = label('Big Red');
    const dorms = label('Dorms');
    const point = map.latLngToLayerPoint([-119, -215]);
    expect(bigRed.style.left).toBe(`${point.x}px`);
    expect(bigRed.style.top).toBe(`${point.y}px`);
    expect(pane.classList.contains('pointer-events-none')).toBe(true);
    vi.spyOn(bigRed, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 50, 16));
    const bounds = vi.spyOn(dorms, 'getBoundingClientRect');
    bounds.mockReturnValue(new DOMRect(20, 0, 50, 16));
    map.fire('viewreset');
    expect(bigRed.style.visibility).toBe('visible');
    expect(dorms.style.visibility).toBe('hidden');
    bounds.mockReturnValue(new DOMRect(100, 0, 50, 16));
    map.fire('zoomend');
    expect(dorms.style.visibility).toBe('visible');
    enabled.value = false;
    await nextTick();
    expect(pane.childElementCount).toBe(0);
    bounds.mockClear();
    map.fire('zoomend');
    expect(bounds).not.toHaveBeenCalled();
  } finally {
    scope.stop();
    map.remove();
  }
});
