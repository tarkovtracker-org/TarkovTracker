import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, shallowRef } from 'vue';
import maps from '@/data/maps.json';
import { useTeamPositionMarkers } from '@/features/maps/composables/useTeamPositionMarkers';
import {
  teamPositionColor,
  teamPositionPlacement,
  type TeamMapPoint,
} from '@/features/maps/utils/teamMapPosition';
import type {
  TeamMapMember,
  TeamMapPositionsSession,
} from '@/features/maps/composables/useAppTeamMapPositions';
import type { MapSvgConfig, TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
const roster = ['ana', 'ben', 'cy', 'dee'];
const pointOn = (mapId: string): TeamMapPoint => ({
  mapId,
  x: 130,
  y: 17,
  z: 65,
  heading: 0,
  capturedAt: 1,
});
const member = (id: string, changes: Partial<TeamMapMember> = {}): TeamMapMember => ({
  id,
  name: id,
  color: teamPositionColor(roster, id),
  placement: teamPositionPlacement(roster.indexOf(id)),
  point: pointOn('ground-zero'),
  ageMs: 0,
  stale: false,
  ...changes,
});
function setupMarkers(initial: TeamMapMember[]) {
  const scope = effectScope();
  const members = shallowRef(initial);
  const map = shallowRef({
    id: 'ground-zero',
    mergedIds: ['ground-zero-21'],
    name: 'Ground Zero',
    svg: maps.groundzero.svg as unknown as MapSvgConfig,
  } as TarkovMap);
  const plotted = new Set<HTMLElement>();
  const release = vi.fn();
  const watchFromMap = vi.fn(() => release);
  const instance = {
    project: ({ lat, lng }: L.LatLngLiteral) => ({ x: -lat, y: -lng }),
  } as unknown as L.Map;
  const leaflet = {
    divIcon: (options: L.DivIconOptions) => options,
    marker: (_position: L.LatLngLiteral, { icon }: { icon: { html: HTMLElement } }) => ({
      addTo() {
        plotted.add(icon.html);
        return this;
      },
      remove: () => plotted.delete(icon.html),
    }),
  } as unknown as typeof L;
  const floor = ref('Ground_Level');
  scope.run(() =>
    useTeamPositionMarkers({
      session: { members, watchFromMap } as unknown as TeamMapPositionsSession,
      map: () => map.value,
      instance: shallowRef(instance),
      leaflet: shallowRef(leaflet),
      floor,
      nameLabel: ({ name, id }) => name ?? id,
      ageLabel: (ageMs) => `${ageMs / 60_000}m`,
      positionLabel: (name, age) => `${name}, ${age}`,
      elevationLabel: () => 'Go down',
    })
  );
  const drawn = () => [...plotted];
  return { drawn, floor, map, members, release, scope, watchFromMap };
}
describe('team position markers', () => {
  it('draws each teammate with their own name, color, arrow and label side', () => {
    const { drawn, scope } = setupMarkers(['ben', 'cy', 'dee'].map((id) => member(id)));
    const labels = drawn().map((element) => element.children[1]!);
    expect(drawn().map((element) => element.dataset.memberId)).toEqual(['ben', 'cy', 'dee']);
    expect(labels.map((label) => label.textContent)).toEqual(['ben0m', 'cy0m', 'dee0m']);
    expect(new Set(labels.map((label) => label.className)).size).toBe(3);
    for (const element of drawn()) {
      expect(element.querySelector('svg')!.style.rotate).toMatch(/rad$/);
      expect(element.getAttribute('aria-label')).toMatch(/^\w+, 0m\. Go down$/);
    }
    scope.stop();
  });
  it('shows only teammates whose position belongs to the open map or one of its variants', async () => {
    const { drawn, map, scope } = setupMarkers([
      member('ben', { point: pointOn('ground-zero-21') }),
      member('cy', { point: pointOn('customs') }),
      member('dee', { point: null }),
    ]);
    expect(drawn().map((element) => element.dataset.memberId)).toEqual(['ben']);
    map.value = { id: 'customs', name: 'Customs' } as TarkovMap;
    await nextTick();
    expect(drawn().map((element) => element.dataset.memberId)).toEqual(['cy']);
    scope.stop();
  });
  it('fades an old position and drops the floor hint on the matching floor', async () => {
    const { drawn, floor, members, scope } = setupMarkers([member('ben')]);
    expect(drawn()[0]!.classList.contains('opacity-60')).toBe(false);
    expect(drawn()[0]!.querySelector('.map-elevation')).not.toBeNull();
    members.value = [member('ben', { ageMs: 180_000, stale: true })];
    floor.value = 'Garage';
    await nextTick();
    expect(drawn()).toHaveLength(1);
    expect(drawn()[0]!.classList.contains('opacity-60')).toBe(true);
    expect(drawn()[0]!.querySelector('.map-elevation')).toBeNull();
    expect(drawn()[0]!.getAttribute('aria-label')).toBe('ben, 3m');
    scope.stop();
  });
  it('never treats a teammate’s name as markup', () => {
    const name = '<img src=x onerror=alert(1)>';
    const { drawn, scope } = setupMarkers([member('ben', { name })]);
    expect(drawn()[0]!.querySelector('img')).toBeNull();
    expect(drawn()[0]!.textContent).toContain(name);
    scope.stop();
  });
  it('listens only while the map is open and clears its markers afterwards', () => {
    const { drawn, release, scope, watchFromMap } = setupMarkers([member('ben')]);
    expect(watchFromMap).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
    scope.stop();
    expect(release).toHaveBeenCalledOnce();
    expect(drawn()).toEqual([]);
  });
});
