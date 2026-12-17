import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyFloorVisibility,
  fetchSvgContent,
  findGroundOverlayIndex,
  getFloorGroupRole,
  getFloorIdCandidates,
  getFloorSelection,
  getMapSvgName,
  getMapSvgSources,
  getWheelAction,
  getWheelFloor,
  getWheelZoom,
  isBottomOverlayFloor,
  parseConfiguredOrdinalFloor,
  parseSvgContent,
  parseSvgOrdinalFloor,
  resolveConfiguredFloorToSvgId,
  resolveInitialFloor,
  type FloorSelection,
} from '@/features/maps/utils/mapSvgFloors';
import { logger } from '@/utils/logger';
import type { MapSvgConfig, MapTileConfig } from '@/types/tarkov';
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
const svgConfig = (overrides: Partial<MapSvgConfig> = {}): MapSvgConfig => ({
  file: 'customs.svg',
  floors: ['Ground_Level'],
  defaultFloor: 'Ground_Level',
  coordinateRotation: 0,
  bounds: [
    [0, 0],
    [100, 100],
  ],
  ...overrides,
});
const tileConfig = (overrides: Partial<MapTileConfig> = {}): MapTileConfig => ({
  tilePath: 'https://tiles.example.com/{z}/{x}/{y}.png',
  coordinateRotation: 0,
  bounds: [
    [0, 0],
    [100, 100],
  ],
  ...overrides,
});
describe('getMapSvgName', () => {
  it('uses the drawing file name without its extension', () => {
    expect(getMapSvgName('Customs.SVG', { name: 'Customs', normalizedName: 'customs' })).toBe(
      'Customs'
    );
  });
  it('falls back to the normalized name, then the name, then nothing', () => {
    expect(getMapSvgName('.svg', { name: 'Customs', normalizedName: 'customs' })).toBe('customs');
    expect(getMapSvgName('.svg', { name: 'Customs' })).toBe('Customs');
    expect(getMapSvgName('.svg', null)).toBe('');
  });
});
describe('getMapSvgSources', () => {
  it('tries the per-floor CDN file before the mirror for single-floor maps', () => {
    expect(getMapSvgSources(svgConfig(), 'customs', 'Ground_Level')).toEqual({
      primaryUrl: 'https://assets.tarkov.dev/maps/svg/customs.svg',
      fallbackUrls: [
        'https://assets.tarkov.dev/maps/svg/customs-Ground_Level.svg',
        'https://tarkovtracker.github.io/tarkovdata/maps/customs.svg',
      ],
    });
  });
  it('uses the default floor for the per-floor file when no floor is selected', () => {
    const { fallbackUrls } = getMapSvgSources(svgConfig({ defaultFloor: 'Main' }), 'customs', '');
    expect(fallbackUrls[0]).toBe('https://assets.tarkov.dev/maps/svg/customs-Main.svg');
  });
  it('only uses the mirror as fallback when one drawing holds every floor', () => {
    const config = svgConfig({ floors: ['Ground_Level', '2nd Floor'] });
    expect(getMapSvgSources(config, 'customs', '2nd Floor').fallbackUrls).toEqual([
      'https://tarkovtracker.github.io/tarkovdata/maps/customs.svg',
    ]);
  });
});
describe('fetchSvgContent', () => {
  const okResponse = (content: string) => ({ ok: true, text: async () => content });
  let urlId = 0;
  const uniqueUrl = (label: string) => `https://svg.example.com/${label}-${(urlId += 1)}.svg`;
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('returns and caches the primary drawing', async () => {
    const fetchMock = vi.fn(async () => okResponse('<svg id="primary"/>'));
    vi.stubGlobal('fetch', fetchMock);
    const sources = { primaryUrl: uniqueUrl('primary'), fallbackUrls: [uniqueUrl('mirror')] };
    expect(await fetchSvgContent(sources)).toBe('<svg id="primary"/>');
    expect(await fetchSvgContent(sources)).toBe('<svg id="primary"/>');
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(sources.primaryUrl, { signal: undefined });
  });
  it('keeps an empty drawing as the answer instead of trying fallbacks', async () => {
    const fetchMock = vi.fn(async () => okResponse(''));
    vi.stubGlobal('fetch', fetchMock);
    const sources = { primaryUrl: uniqueUrl('empty'), fallbackUrls: [uniqueUrl('mirror')] };
    expect(await fetchSvgContent(sources)).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('skips empty fallbacks and caches a fallback drawing under the primary URL too', async () => {
    const primaryUrl = uniqueUrl('missing');
    const mirrorUrl = uniqueUrl('mirror');
    const fetchMock = vi.fn(async (url: string) =>
      url === mirrorUrl ? okResponse('<svg id="mirror"/>') : { ok: false, text: async () => '' }
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchSvgContent({ primaryUrl, fallbackUrls: ['', mirrorUrl] })).toBe(
      '<svg id="mirror"/>'
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([primaryUrl, mirrorUrl]);
    expect(await fetchSvgContent({ primaryUrl, fallbackUrls: [] })).toBe('<svg id="mirror"/>');
    expect(await fetchSvgContent({ primaryUrl: mirrorUrl, fallbackUrls: [] })).toBe(
      '<svg id="mirror"/>'
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('reuses a cached fallback without caching it for the primary URL', async () => {
    const mirrorUrl = uniqueUrl('mirror');
    const primaryUrl = uniqueUrl('flaky');
    const fetchMock = vi.fn(async (url: string) =>
      url === mirrorUrl ? okResponse('<svg id="mirror"/>') : { ok: false, text: async () => '' }
    );
    vi.stubGlobal('fetch', fetchMock);
    await fetchSvgContent({ primaryUrl: mirrorUrl, fallbackUrls: [] });
    expect(await fetchSvgContent({ primaryUrl, fallbackUrls: [mirrorUrl] })).toBe(
      '<svg id="mirror"/>'
    );
    expect(await fetchSvgContent({ primaryUrl, fallbackUrls: [] })).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([mirrorUrl, primaryUrl, primaryUrl]);
  });
  it('logs failed sources by kind and returns null when every source fails', async () => {
    const primaryUrl = uniqueUrl('down');
    const mirrorUrl = uniqueUrl('down-mirror');
    const failure = new TypeError('Failed to fetch');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw failure;
      })
    );
    expect(await fetchSvgContent({ primaryUrl, fallbackUrls: [mirrorUrl] })).toBeNull();
    expect(vi.mocked(logger.warn).mock.calls).toEqual([
      [`Failed to fetch SVG from primary URL: ${primaryUrl}`, failure],
      [`Failed to fetch SVG from fallback URL: ${mirrorUrl}`, failure],
    ]);
  });
  it('stops without logging when the request is aborted', async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    const sources = { primaryUrl: uniqueUrl('aborted'), fallbackUrls: [uniqueUrl('mirror')] };
    expect(await fetchSvgContent(sources)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('treats any failure after cancellation as cancelled', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async () => {
      controller.abort();
      throw new TypeError('Network error');
    });
    vi.stubGlobal('fetch', fetchMock);
    const sources = { primaryUrl: uniqueUrl('cancelled'), fallbackUrls: [uniqueUrl('mirror')] };
    expect(await fetchSvgContent(sources, controller.signal)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('does not fetch or read the cache once cancelled', async () => {
    const fetchMock = vi.fn(async () => okResponse('<svg/>'));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();
    const sources = { primaryUrl: uniqueUrl('cancelled'), fallbackUrls: [] };
    expect(await fetchSvgContent(sources, controller.signal)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('stops before the next fallback when cancelled during a failed request', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async () => {
      controller.abort();
      return { ok: false, text: async () => '' };
    });
    vi.stubGlobal('fetch', fetchMock);
    const sources = { primaryUrl: uniqueUrl('slow'), fallbackUrls: [uniqueUrl('mirror')] };
    expect(await fetchSvgContent(sources, controller.signal)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
describe('parseSvgContent', () => {
  beforeEach(() => {
    vi.mocked(logger.error).mockClear();
  });
  it('returns the root SVG element', () => {
    const element = parseSvgContent('<svg xmlns="http://www.w3.org/2000/svg"><g id="A"/></svg>');
    expect(element?.tagName).toBe('svg');
    expect(element?.querySelector('#A')).not.toBeNull();
  });
  it('logs parse errors and returns null', () => {
    expect(parseSvgContent('<svg><g></svg>')).toBeNull();
    expect(logger.error).toHaveBeenCalledWith('SVG parse error:', expect.anything());
  });
});
describe('resolveInitialFloor', () => {
  it('prefers the requested floor, then the default, then the top floor', () => {
    const floors = ['Basement', 'Ground', 'Roof'];
    expect(resolveInitialFloor(svgConfig({ floors }), undefined, 'Roof')).toBe('Roof');
    expect(resolveInitialFloor(svgConfig({ floors, defaultFloor: 'Ground' }))).toBe('Ground');
    expect(resolveInitialFloor(svgConfig({ floors, defaultFloor: '' }))).toBe('Roof');
  });
  it('uses the drawing over tiles and resolves tile-only maps the same way', () => {
    const tiles = tileConfig({ floors: ['First', 'Second'], defaultFloor: 'First' });
    expect(resolveInitialFloor(svgConfig(), tiles)).toBe('Ground_Level');
    expect(resolveInitialFloor(undefined, tiles)).toBe('First');
    expect(resolveInitialFloor(undefined, tileConfig({ floors: ['First', 'Second'] }))).toBe(
      'Second'
    );
    expect(resolveInitialFloor(undefined, tileConfig())).toBe('');
  });
  it('has no floor without a render config', () => {
    expect(resolveInitialFloor(undefined, undefined, 'Ground')).toBe('');
  });
});
describe('floor names', () => {
  it('recognizes underground floors by keyword', () => {
    for (const floor of ['Underground', 'Basement', 'Bunkers', 'Tunnels', 'Garage_Level']) {
      expect(isBottomOverlayFloor(floor)).toBe(true);
    }
    expect(isBottomOverlayFloor('Ground_Level')).toBe(false);
    expect(isBottomOverlayFloor('2nd Floor')).toBe(false);
  });
  it('reads configured floor numbers', () => {
    expect(parseConfiguredOrdinalFloor('2nd Floor')).toBe(2);
    expect(parseConfiguredOrdinalFloor('3RD_FLOOR')).toBe(3);
    expect(parseConfiguredOrdinalFloor('Ground_Level')).toBeNull();
    expect(parseConfiguredOrdinalFloor(`${'9'.repeat(400)}th Floor`)).toBeNull();
  });
  it('reads SVG group floor numbers in digit and word forms', () => {
    expect(parseSvgOrdinalFloor('Floor_3')).toBe(3);
    expect(parseSvgOrdinalFloor('floor-3')).toBe(3);
    expect(parseSvgOrdinalFloor('Floor 12')).toBe(12);
    expect(parseSvgOrdinalFloor('Third_Floor')).toBe(3);
    expect(parseSvgOrdinalFloor('eighth floor')).toBe(8);
    expect(parseSvgOrdinalFloor('Ninth_Floor')).toBeNull();
    expect(parseSvgOrdinalFloor('Ground_Level')).toBeNull();
    expect(parseSvgOrdinalFloor(`Floor_${'9'.repeat(400)}`)).toBeNull();
  });
});
describe('getFloorIdCandidates', () => {
  it('lists the spellings of a plain floor name', () => {
    expect(getFloorIdCandidates('Upper Deck')).toEqual([
      'Upper Deck',
      'Upper_Deck',
      'Upper-Deck',
      'upper deck',
      'upper_deck',
      'upper-deck',
    ]);
  });
  it('adds ground aliases', () => {
    expect(getFloorIdCandidates('Ground_Level')).toEqual([
      'Ground_Level',
      'ground level',
      'ground_level',
      'ground-level',
      'Ground_Floor',
      'Ground',
    ]);
  });
  it('adds underground aliases in keyword order without duplicates', () => {
    expect(getFloorIdCandidates('Underground')).toEqual([
      'Underground',
      'underground',
      'Underground_Level',
      'Basement',
      'Floor-U',
      'Floor-b',
    ]);
    expect(getFloorIdCandidates('Tunnels')).toEqual([
      'Tunnels',
      'tunnels',
      'Tunnel',
      'Basement',
      'Floor-b',
      'Floor-U',
      'Underground_Level',
    ]);
    expect(getFloorIdCandidates('Bunkers')).toEqual([
      'Bunkers',
      'bunkers',
      'Bunker',
      'Bunker_entr',
      'Basement',
      'Floor-b',
      'Floor-U',
      'Underground_Level',
    ]);
    expect(getFloorIdCandidates('Garage')).toEqual([
      'Garage',
      'garage',
      'Garages',
      'Garages-2',
      'Floor-U',
      'Underground_Level',
    ]);
  });
  it('adds the floor number and the number below it', () => {
    expect(getFloorIdCandidates('2nd Floor').slice(6)).toEqual([
      'Second_Floor',
      'Floor-2',
      'First_Floor',
      'Floor-1',
    ]);
    expect(getFloorIdCandidates('1st Floor').slice(6)).toEqual(['First_Floor', 'Floor-1']);
    expect(getFloorIdCandidates('9th Floor').slice(6)).toEqual([
      'Floor-9',
      'Eighth_Floor',
      'Floor-8',
    ]);
  });
});
describe('resolveConfiguredFloorToSvgId', () => {
  it('aligns numbered floors with numbered groups at the top floor', () => {
    const ids = new Set(['Ground_Level', 'First_Floor', 'Second_Floor', 'Third_Floor']);
    const floors = ['Ground_Level', '2nd Floor', '3rd Floor', '4th Floor'];
    expect(Object.fromEntries(resolveConfiguredFloorToSvgId(floors, ids))).toEqual({
      '2nd Floor': 'First_Floor',
      '3rd Floor': 'Second_Floor',
      '4th Floor': 'Third_Floor',
      Ground_Level: 'Ground_Level',
    });
  });
  it('prefers *_Floor groups over other groups with the same number', () => {
    const floors = ['1st Floor'];
    expect(resolveConfiguredFloorToSvgId(floors, new Set(['Floor-1', 'First_Floor']))).toEqual(
      new Map([['1st Floor', 'First_Floor']])
    );
    expect(resolveConfiguredFloorToSvgId(floors, new Set(['Floor-1', 'Floor_1']))).toEqual(
      new Map([['1st Floor', 'Floor-1']])
    );
  });
  it('matches other floors by spelling or alias, ignoring case and separators', () => {
    const ids = new Set(['ground-level', 'Floor-U', 'Bunker_entr', 'Labels']);
    const floors = ['Ground Level', 'Garage', 'Bunkers', 'Roof'];
    expect(Object.fromEntries(resolveConfiguredFloorToSvgId(floors, ids))).toEqual({
      'Ground Level': 'ground-level',
      Garage: 'Floor-U',
      Bunkers: 'Bunker_entr',
    });
  });
  it('uses the last group whose id matches the same spelling', () => {
    const ids = new Set(['Ground_Level', 'ground-level']);
    expect(resolveConfiguredFloorToSvgId(['Ground'], ids).get('Ground')).toBe('ground-level');
  });
  it('matches the remaining numbered floors by name', () => {
    const ids = new Set(['Floor_2', '1st_floor']);
    expect([...resolveConfiguredFloorToSvgId(['1st Floor', '2nd Floor'], ids)]).toEqual([
      ['2nd Floor', 'Floor_2'],
      ['1st Floor', '1st_floor'],
    ]);
  });
});
describe('findGroundOverlayIndex', () => {
  it('picks the nearest ground floor, the lower one on ties', () => {
    expect(findGroundOverlayIndex(['Ground', 'Bunker', 'Tunnels', 'Ground Floor'], 'Bunker')).toBe(
      0
    );
    expect(findGroundOverlayIndex(['Ground', 'Bunker', 'Ground Floor'], 'Bunker')).toBe(0);
    expect(findGroundOverlayIndex(['Roof', 'Bunker', 'Tunnels', 'Ground'], 'Tunnels')).toBe(3);
  });
  it('uses the floor above, else the floor below, without a ground floor', () => {
    expect(findGroundOverlayIndex(['Basement', 'Lobby'], 'Basement')).toBe(1);
    expect(findGroundOverlayIndex(['Lobby', 'Basement'], 'Basement')).toBe(0);
    expect(findGroundOverlayIndex(['Basement'], 'Basement')).toBe(-1);
    expect(findGroundOverlayIndex(['Basement'], 'Roof')).toBe(-1);
  });
});
describe('getFloorSelection', () => {
  const floorOrder = ['Underground', 'Ground_Level', '2nd Floor', '3rd Floor'];
  const groupIds = ['Underground_Level', 'Ground_Level', 'First_Floor', 'Second_Floor'];
  it('stacks the floors at and below the selected one', () => {
    expect(
      getFloorSelection(groupIds, { floorOrder, selectedFloor: '2nd Floor', stackFloors: true })
    ).toEqual({
      selectedId: 'First_Floor',
      groundOverlayId: undefined,
      stackedIds: new Set(['Underground_Level', 'Ground_Level', 'First_Floor']),
    });
  });
  it('stacks nothing when the drawing disables stacking', () => {
    const selection = getFloorSelection(groupIds, {
      floorOrder,
      selectedFloor: '3rd Floor',
      stackFloors: false,
    });
    expect(selection?.selectedId).toBe('Second_Floor');
    expect(selection?.stackedIds.size).toBe(0);
  });
  it('shows the ground floor over an underground floor instead of stacking', () => {
    expect(
      getFloorSelection(groupIds, { floorOrder, selectedFloor: 'Underground', stackFloors: true })
    ).toEqual({
      selectedId: 'Underground_Level',
      groundOverlayId: 'Ground_Level',
      stackedIds: new Set(),
    });
  });
  it('leaves the drawing unchanged when the floor or its group is unknown', () => {
    const options = { floorOrder, selectedFloor: 'Roof', stackFloors: true };
    expect(getFloorSelection(groupIds, options)).toBeNull();
    expect(getFloorSelection([], { ...options, selectedFloor: 'Ground_Level' })).toBeNull();
    expect(
      getFloorSelection(['Labels_Level'], { ...options, selectedFloor: 'Ground_Level' })
    ).toBeNull();
  });
});
describe('getFloorGroupRole', () => {
  const selection: FloorSelection = {
    selectedId: 'First_Floor',
    groundOverlayId: 'Ground_Level',
    stackedIds: new Set(['Basement']),
  };
  it('assigns each group its role for the selected floor', () => {
    expect(getFloorGroupRole({ id: 'First_Floor', keepWith: null }, selection)).toBe('selected');
    expect(getFloorGroupRole({ id: 'Ground_Level', keepWith: null }, selection)).toBe(
      'groundOverlay'
    );
    expect(getFloorGroupRole({ id: 'Stairs', keepWith: 'first-floor' }, selection)).toBe('faded');
    expect(getFloorGroupRole({ id: 'Basement', keepWith: null }, selection)).toBe('faded');
    expect(getFloorGroupRole({ id: 'Roof', keepWith: 'Second_Floor' }, selection)).toBe('hidden');
    expect(getFloorGroupRole({ id: 'Roof', keepWith: null }, selection)).toBe('hidden');
  });
});
describe('applyFloorVisibility', () => {
  const createDrawing = (markup: string): SVGElement => {
    const doc = new DOMParser().parseFromString(
      `<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`,
      'image/svg+xml'
    );
    return doc.documentElement as unknown as SVGElement;
  };
  const styleOf = (svg: SVGElement, id: string) => {
    const group = svg.querySelector<SVGGElement>(`[id="${id}"]`);
    return [group?.style.display, group?.style.opacity, group?.style.pointerEvents];
  };
  it('styles each floor group and raises the selected floor', () => {
    const svg = createDrawing(
      '<g id="Ground_Level"></g><g id="Underground_Level"></g><g id="First_Floor"></g><g id="Stairs_Level" data-keep-with-group="underground level"></g><g id="Labels"></g>'
    );
    applyFloorVisibility(svg, {
      floorOrder: ['Ground_Level', '2nd Floor', 'Underground'],
      selectedFloor: 'Underground',
      stackFloors: true,
    });
    expect(styleOf(svg, 'Underground_Level')).toEqual(['block', '1', 'auto']);
    expect(styleOf(svg, 'Ground_Level')).toEqual(['block', '0.3', 'auto']);
    expect(styleOf(svg, 'Stairs_Level')).toEqual(['block', '0.7', 'auto']);
    expect(styleOf(svg, 'First_Floor')).toEqual(['none', '0', 'none']);
    expect(styleOf(svg, 'Labels')).toEqual(['', '', '']);
    expect(svg.lastElementChild?.id).toBe('Underground_Level');
  });
  it('leaves the drawing untouched when the selected floor has no group', () => {
    const svg = createDrawing('<g id="Ground_Level"></g><g id="First_Floor"></g>');
    applyFloorVisibility(svg, {
      floorOrder: ['Ground_Level', 'Roof'],
      selectedFloor: 'Roof',
      stackFloors: true,
    });
    expect(styleOf(svg, 'Ground_Level')).toEqual(['', '', '']);
    expect(svg.lastElementChild?.id).toBe('First_Floor');
  });
});
describe('wheel input', () => {
  it('zooms with Shift and changes floors with Ctrl on multi-floor maps', () => {
    expect(getWheelAction({ shiftKey: true, ctrlKey: true }, true)).toBe('zoom');
    expect(getWheelAction({ shiftKey: false, ctrlKey: true }, true)).toBe('floor');
    expect(getWheelAction({ shiftKey: false, ctrlKey: true }, false)).toBeUndefined();
    expect(getWheelAction({ shiftKey: false, ctrlKey: false }, true)).toBeUndefined();
  });
  it('steps the zoom by the zoom delta and snaps it', () => {
    expect(getWheelZoom(3, 100, { zoomDelta: 0.5, zoomSnap: 0.5 })).toBe(2.5);
    expect(getWheelZoom(3, -100, { zoomDelta: 0.5, zoomSnap: 0.5 })).toBe(3.5);
    expect(getWheelZoom(3, 0, { zoomDelta: 0.3, zoomSnap: 0.5 })).toBe(3.5);
    expect(getWheelZoom(3, 100, { zoomDelta: 0.3, zoomSnap: 0 })).toBeCloseTo(2.7);
    expect(getWheelZoom(2.4, 100)).toBe(1);
  });
  it('moves up and down the floor list without leaving it', () => {
    const floors = ['Basement', 'Ground', 'Roof'];
    expect(getWheelFloor(floors, 'Ground', -1)).toBe('Roof');
    expect(getWheelFloor(floors, 'Ground', 1)).toBe('Basement');
    expect(getWheelFloor(floors, 'Roof', -1)).toBeUndefined();
    expect(getWheelFloor(floors, 'Basement', 1)).toBeUndefined();
    expect(getWheelFloor(floors, 'Attic', -1)).toBeUndefined();
  });
});
