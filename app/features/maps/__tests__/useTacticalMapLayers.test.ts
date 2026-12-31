// @vitest-environment happy-dom
import L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, ref, shallowRef, type EffectScope } from 'vue';
import { useTacticalMapLayers } from '@/features/maps/composables/useTacticalMapLayers';
import { MAP_TACTICAL_COLORS } from '@/utils/theme-colors';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TarkovMap } from '@/types/tarkov';
const NEEDED = '#123456';
const store = reactive({
  itemsById: new Map([
    [
      'key-1',
      {
        id: 'key-1',
        name: 'Dorm <b>314</b> key',
        link: 'https://tarkov.dev/item/dorm-314',
        wikiLink: 'https://evil.example/wiki',
      },
    ],
  ]),
  getTaskById: (id: string) =>
    id === 'task-1'
      ? { name: 'Chemical', objectives: [{ id: 'obj-1', requiredKeys: [[{ id: 'key-1' }]] }] }
      : id === 'task-2'
        ? {
            name: 'I Need More Power',
            objectives: [{ id: 'obj-2', requiredKeys: [[{ id: 'key-1' }, { id: 'gone' }]] }],
          }
        : undefined,
});
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => store }));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({ getWikiUseAntifandom: false }),
}));
const at = (x: number, z: number, y = 0) => ({ x, y, z });
const fullMap = {
  id: 'customs',
  name: 'Customs',
  hazards: [
    { hazardType: 'minefield', position: at(5, 5), outline: [at(0, 0), at(10, 0), at(10, 10)] },
    { hazardType: 'sniper', position: at(NaN, 5), outline: [] },
  ],
  switches: [
    { id: 's1', name: 'switch_00409_power', position: at(20, 25) },
    { id: 's2', name: 'Главный выключатель питания ТЦ', position: at(21, 26) },
  ],
  locks: [
    { lockType: 'door', key: 'key-1', position: at(30, 30) },
    { lockType: 'door', key: 'gone', needsPower: true, position: at(40, 40) },
  ],
} as unknown as TarkovMap;
const mark = {
  id: 'obj-1',
  taskId: 'task-1',
  zones: [],
  users: ['self'],
  selfNeedsObjective: true,
} as MapMark;
let scope: EffectScope;
let host: HTMLElement;
let instance: L.Map;
const setup = (map = fullMap) => {
  const layer = L.layerGroup().addTo(instance);
  const visible = {
    minefields: ref(false),
    snipers: ref(false),
    otherHazards: ref(false),
    switches: ref(false),
    locks: ref(false),
  };
  const marks = shallowRef<MapMark[]>([]);
  const floorFilter = shallowRef<() => boolean>(() => true);
  const hint = ref<string | null>(null);
  scope = effectScope();
  const { available } = scope.run(() =>
    useTacticalMapLayers({
      map: () => map,
      drawable: () => true,
      instance: shallowRef(instance),
      leaflet: shallowRef(L),
      layer: shallowRef(layer),
      floorFilter,
      visible,
      visibleMarks: () => marks.value,
      neededColor: () => NEEDED,
      popupClass: 'test-popup',
      fitPopup: vi.fn(),
      markElevation: vi.fn(),
      floorHint: () => hint.value,
      t: (key, params) => (params ? `${key} ${Object.values(params).join()}` : key),
    })
  )!;
  return { layer, visible, marks, floorFilter, hint, available };
};
const pins = (kind: string) => [...host.querySelectorAll<HTMLElement>(`.map-pin--${kind}`)];
const pressEnter = (target: Element) => {
  const press = new KeyboardEvent('keypress', { bubbles: true });
  Object.defineProperty(press, 'keyCode', { value: 13 });
  target.dispatchEvent(press);
};
const popupText = () => host.querySelector('.leaflet-popup-content')?.textContent;
describe('useTacticalMapLayers', () => {
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    instance = L.map(host, { center: [0, 0], zoom: 1, zoomAnimation: false, fadeAnimation: false });
  });
  afterEach(() => {
    scope.stop();
    instance.remove();
    host.remove();
  });
  it('removes off-floor tactical layers without changing the enabled layers', async () => {
    const { layer, visible, floorFilter } = setup();
    visible.minefields.value = visible.switches.value = visible.locks.value = true;
    await nextTick();
    const initial = layer.getLayers().length;
    expect(initial).toBeGreaterThan(0);
    floorFilter.value = () => false;
    await nextTick();
    expect(layer.getLayers()).toHaveLength(0);
    floorFilter.value = () => true;
    await nextTick();
    expect(layer.getLayers()).toHaveLength(initial);
  });
  it('draws nothing until a layer is switched on, and clears it when switched off', async () => {
    const { layer, visible } = setup();
    expect(layer.getLayers()).toHaveLength(0);
    visible.locks.value = true;
    await nextTick();
    expect(layer.getLayers()).toHaveLength(2);
    visible.locks.value = false;
    await nextTick();
    expect(layer.getLayers()).toHaveLength(0);
  });
  it('reports only the layers the map has usable data for', () => {
    expect(setup().available.value).toEqual({
      minefields: true,
      snipers: false,
      otherHazards: false,
      switches: true,
      locks: true,
    });
    scope.stop();
    const sparse = { ...fullMap, hazards: [fullMap.hazards![1]!], switches: undefined, locks: [] };
    expect(setup(sparse).available.value).toEqual({
      minefields: false,
      snipers: false,
      otherHazards: false,
      switches: false,
      locks: false,
    });
  });
  it('joins overlapping sniper areas while preserving minefields and separate sniper areas', async () => {
    const zone = (x: number, hazardType = 'sniper') => ({
      hazardType,
      position: at(x, 0),
      outline: [at(x, 0), at(x + 10, 0), at(x + 10, 10), at(x, 10)],
    });
    const { layer, visible } = setup({
      ...fullMap,
      hazards: [zone(0), zone(5), zone(30), zone(0, 'minefield')],
    });
    visible.minefields.value = visible.snipers.value = true;
    await nextTick();
    expect(layer.getLayers()).toHaveLength(3);
    const areas = layer.getLayers() as L.Polygon[];
    expect(areas.map((area) => area.getBounds().getEast()).sort((a, b) => a - b)).toEqual([
      10, 15, 40,
    ]);
    expect(host.querySelectorAll('path.map-hazard--sniper[role="button"]')).toHaveLength(2);
  });
  it('shows and hides each kind of hazard on its own', async () => {
    const zone = (x: number, hazardType: string) => ({
      hazardType,
      position: at(x, 0),
      outline: [at(x, 0), at(x + 10, 0), at(x + 10, 10), at(x, 10)],
    });
    const { layer, visible, available } = setup({
      ...fullMap,
      hazards: [zone(0, 'minefield'), zone(20, 'sniper'), zone(40, 'radiation')],
    });
    const colors = () => (layer.getLayers() as L.Polygon[]).map((area) => area.options.color);
    expect(available.value).toMatchObject({ minefields: true, snipers: true, otherHazards: true });
    visible.snipers.value = true;
    await nextTick();
    expect(colors()).toEqual([MAP_TACTICAL_COLORS.sniper]);
    visible.snipers.value = false;
    visible.otherHazards.value = true;
    await nextTick();
    // An unrecognized hazard is drawn as "other", never as a minefield or sniper zone.
    expect(colors()).toEqual([MAP_TACTICAL_COLORS.other]);
  });
  it('draws hazard areas below objectives, faded off the selected floor', async () => {
    const { layer, visible, floorFilter, hint } = setup();
    visible.minefields.value = true;
    await nextTick();
    const area = () => layer.getLayers()[0] as L.Polygon;
    expect(layer.getLayers()).toHaveLength(1);
    expect(area().options.color).toBe(MAP_TACTICAL_COLORS.minefield);
    expect(Number(instance.getPane(area().options.pane!)!.style.zIndex)).toBeLessThan(400);
    const onFloor = area().options.fillOpacity!;
    area().openPopup();
    expect(popupText()).toBe('maps.tactical.hazards.minefield');
    hint.value = 'up 1';
    floorFilter.value = () => true;
    await nextTick();
    expect(area().options.fillOpacity).toBeLessThan(onFloor);
    expect(area().getElement()!.getAttribute('aria-label')).toBe(
      'maps.tactical.hazards.minefield, up 1'
    );
  });
  it('makes a hazard area a named button that Enter opens', async () => {
    const { visible } = setup();
    visible.minefields.value = true;
    await nextTick();
    const area = host.querySelector('path.map-hazard')!;
    expect(area.getAttribute('role')).toBe('button');
    expect(area.getAttribute('tabindex')).toBe('0');
    expect(area.getAttribute('aria-label')).toBe('maps.tactical.hazards.minefield');
    pressEnter(area);
    expect(popupText()).toBe('maps.tactical.hazards.minefield');
  });
  it('opens a hazard area with Space without scrolling the page', async () => {
    const { visible } = setup();
    visible.minefields.value = true;
    await nextTick();
    const area = host.querySelector('path.map-hazard')!;
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      area.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press('a')).toBe(false);
    expect(popupText()).toBeUndefined();
    expect(press(' ')).toBe(true);
    expect(popupText()).toBe('maps.tactical.hazards.minefield');
  });
  it('opens a focused pin with Space without scrolling the page', async () => {
    const { visible } = setup();
    visible.locks.value = true;
    await nextTick();
    const button = pins('lock')[0]!.parentElement!;
    button.focus();
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(popupText()).toContain('Dorm <b>314</b> key');
  });
  it('opens a switch from the keyboard without showing its internal name', async () => {
    const { visible } = setup();
    visible.switches.value = true;
    await nextTick();
    const button = pins('switch')[0]!.parentElement!;
    expect(button.tabIndex).toBe(0);
    pressEnter(button);
    expect(popupText()).toBe('maps.tactical.switch');
    expect(pins('switch')[1]!.getAttribute('aria-label')).toBe('Главный выключатель питания ТЦ');
    expect(host.innerHTML).not.toContain('switch_00409');
  });
  it('links the key name to the wiki and places the Tarkov.dev logo beside it', async () => {
    const key = store.itemsById.get('key-1')!;
    const original = key.wikiLink;
    try {
      key.wikiLink = 'https://escapefromtarkov.fandom.com/wiki/Dorm_314';
      const { layer, visible } = setup();
      visible.locks.value = true;
      await nextTick();
      layer.getLayers()[0]!.openPopup();
      const panel = host.querySelector('[data-testid="map-tactical-details"]')!;
      expect(panel.querySelector('h3 a')?.getAttribute('href')).toBe(key.wikiLink);
      expect(panel.textContent).toBe(key.name);
      expect(panel.querySelector('img')?.src).toBe('https://assets.tarkov.dev/key-1-icon.webp');
      const dev = panel.querySelector('a[aria-label="common.view_on_tarkov_dev"]');
      expect(dev?.getAttribute('href')).toBe(key.link);
      expect(dev?.querySelector('img')?.getAttribute('src')).toBe('/img/logos/tarkovdevlogo.webp');
    } finally {
      key.wikiLink = original;
    }
  });
  it('names the key as text, with trusted links only', async () => {
    const { layer, visible } = setup();
    visible.locks.value = true;
    await nextTick();
    expect(pins('lock').map((pin) => pin.getAttribute('aria-label'))).toEqual([
      'Dorm <b>314</b> key',
      'maps.tactical.unknown_key',
    ]);
    const [known, unknown] = layer.getLayers() as [L.Marker, L.Marker];
    known.openPopup();
    const popup = host.querySelector('.leaflet-popup-content')!;
    expect(popup.querySelector('b')).toBeNull();
    expect([...popup.querySelectorAll('a')].map((link) => link.href)).toEqual([
      'https://tarkov.dev/item/dorm-314',
    ]);
    unknown.openPopup();
    expect(popupText()).toContain('maps.tactical.needs_power');
  });
  it('highlights doors a visible task needs, keeping popups when nothing changed', async () => {
    const { layer, visible, marks } = setup();
    visible.locks.value = true;
    marks.value = [mark];
    await nextTick();
    const colors = () => pins('lock').map((pin) => pin.style.getPropertyValue('--pin-color'));
    expect(colors()).toEqual([NEEDED, MAP_TACTICAL_COLORS.lock]);
    expect(pins('lock')[0]!.getAttribute('aria-label')).toContain('needed_for Chemical');
    const before = layer.getLayers()[0] as L.Marker;
    before.openPopup();
    expect(host.querySelector('.leaflet-popup-content h3')!.textContent).not.toContain('Chemical');
    expect(popupText()).toContain('needed_for Chemical');
    marks.value = [{ ...mark }];
    await nextTick();
    expect(layer.getLayers()[0]).toBe(before);
    marks.value = [];
    await nextTick();
    expect(colors()).toEqual([MAP_TACTICAL_COLORS.lock, MAP_TACTICAL_COLORS.lock]);
  });
  it('ignores marks the player does not need: completed, locked or teammate-only', async () => {
    const { visible, marks } = setup();
    visible.locks.value = true;
    marks.value = [
      { ...mark, selfNeedsObjective: false },
      { ...mark, users: ['teammate'], selfNeedsObjective: undefined },
    ];
    await nextTick();
    expect(pins('lock')[0]!.getAttribute('aria-label')).not.toContain('needed_for');
    expect(pins('lock')[0]!.style.getPropertyValue('--pin-color')).toBe(MAP_TACTICAL_COLORS.lock);
  });
  it('says when a key is only one of several that work', async () => {
    const { visible, marks } = setup();
    visible.locks.value = true;
    marks.value = [{ ...mark, id: 'obj-2', taskId: 'task-2' }];
    await nextTick();
    pins('lock').forEach((pin) => {
      expect(pin.getAttribute('aria-label')).toContain('one_of_keys_for I Need More Power');
      expect(pin.getAttribute('aria-label')).not.toContain('needed_for');
    });
  });
});
