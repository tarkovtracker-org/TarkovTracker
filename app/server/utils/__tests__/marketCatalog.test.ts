import { describe, expect, it, vi } from 'vitest';
import { adaptMarketSnapshot } from '@/server/tarkov-json/adapters/market';
import { buildNeutralCatalog } from '@/server/utils/neutralCatalog';
import { collectGameDataStrings } from '@/utils/gameDataStrings';
import type { NeutralOverlaySnapshot } from '@/server/utils/neutralOverlay';
import type { TarkovJsonOptions } from '@/server/utils/tarkov-json';
import type { MarketSnapshot } from '@/types/market';
const overlayCraft = {
  id: 'overlay-craft',
  station: 'station',
  level: 1,
  duration: 60,
  requiredItems: [{ item: 'input', count: 1 }],
  productItem: { item: 'wanted', count: 1 },
};
const snapshot: NeutralOverlaySnapshot = {
  overlay: { craftsAdd: { 'overlay-craft': overlayCraft } },
  meta: { status: 'fresh', sourceUrl: 'https://example.com/o.json', sha256: 'source' },
  strings: { en: {}, de: {} },
  localeTargets: {},
};
const rawItems = [
  {
    id: 'wanted',
    name: 'wanted Name',
    types: ['noFlea'],
    width: 2,
    height: 3,
    minLevelForFlea: 25,
    avg24hPrice: 9999,
    lastLowPrice: null,
    lastScan: '2026-01-01T00:00:00.000Z',
    properties: { defaultPreset: 'preset' },
    buyFromTrader: [
      {
        trader: 'prapor',
        priceRUB: 500,
        price: 3,
        currency: 'USD',
        minTraderLevel: 2,
        taskUnlock: null,
        buyLimit: null,
      },
    ],
    sellToTrader: [{ trader: 'fence', priceRUB: 100, price: 100, currency: 'RUB' }],
  },
  { id: 'unflagged', width: 1, height: 1, avg24hPrice: 0, lastLowPrice: 40 },
];
const rawBarter = {
  id: 'barter',
  trader: 'prapor',
  minTraderLevel: 1,
  taskUnlock: 'quest',
  requiredItems: [{ item: 'input', count: 2, attributes: { minLevel: 15 } }],
  offeredItem: { item: 'preset', count: 1, attributes: {} },
};
const rawCraft = {
  id: 'upstream-craft',
  station: 'station',
  level: 1,
  duration: 120,
  gameEditions: [],
  requiredItems: [{ item: 'input', count: 1, attributes: { tool: true } }],
  requiredQuestItems: [{ item: 'drive', count: 1, consumed: true }],
  productItem: { item: 'wanted', count: 2, attributes: {} },
};
const responses = (
  mode: string,
  barters: unknown[] = [rawBarter],
  crafts: unknown[] = [rawCraft]
) => ({
  [`https://json.tarkov.dev/${mode}/items`]: {
    data: {
      items: Object.fromEntries(rawItems.map((entry) => [entry.id, entry])),
      fleaMarket: { enabled: true, minPlayerLevel: 15 },
      settings: { globalMaxTraders: false },
    },
    translations: ['$.data.items.*.name'],
  },
  [`https://json.tarkov.dev/${mode}/barters`]: { data: barters },
  [`https://json.tarkov.dev/${mode}/hideout`]: {
    data: [{ id: 'station', levels: [{ id: 'station-1', level: 1 }] }],
  },
  [`https://json.tarkov.dev/${mode}/crafts`]: { data: crafts },
  [`https://json.tarkov.dev/${mode}/traders`]: { data: [] },
  [`https://json.tarkov.dev/${mode}/tasks`]: { data: { tasks: [], questItems: [] } },
});
const upstream = (map: Record<string, unknown>) => {
  const fetcher = vi.fn(async (url: string) => {
    if (!(url in map)) throw new Error(`Unexpected URL ${url}`);
    return map[url];
  });
  const options: TarkovJsonOptions = {
    maxRetries: 1,
    deps: {
      fetcher: fetcher as unknown as NonNullable<TarkovJsonOptions['deps']>['fetcher'],
      logger: { error: vi.fn(), warn: vi.fn() },
    },
  };
  return { fetcher, options };
};
describe('market catalog', () => {
  it('keeps the base item a preset assembles, so its offers can be found', () => {
    const { items } = adaptMarketSnapshot({
      items: [{ id: 'variant', properties: { baseItem: 'gun' } }],
      settings: {},
      fleaMarket: {},
      barters: [],
      hideoutStations: [],
    });
    expect(items[0]).toMatchObject({ id: 'variant', baseItem: 'gun' });
  });
  it('keeps a partial type list unknown unless it explicitly bans the item', () => {
    const { items } = adaptMarketSnapshot({
      items: [['ammo', null], ['noFlea', null], ['ammo']].map((types, index) => ({
        id: String(index),
        types,
        avg24hPrice: 20,
      })),
      settings: {},
      fleaMarket: {},
      barters: [],
      hideoutStations: [],
    });
    expect(items.map((row) => row.fleaBanned)).toEqual([undefined, true, false]);
    expect(items[1]).not.toHaveProperty('avg24hPrice');
  });
  it.each(['regular', 'pve', 'pvp-season'] as const)(
    'reads only %s sources and publishes no translatable strings',
    async (mode) => {
      const { fetcher, options } = upstream(responses(mode));
      const payload = await buildNeutralCatalog('market', mode, { snapshot, upstream: options });
      expect(fetcher.mock.calls.every(([url]) => url.includes(`/${mode}/`))).toBe(true);
      expect(payload.dataOverlay).toBe(snapshot.meta);
      expect(collectGameDataStrings(payload.data).size).toBe(0);
    }
  );
  it('projects prices, restrictions and recipes without inventing missing values', async () => {
    const { options } = upstream(responses('regular'));
    const payload = await buildNeutralCatalog('market', 'regular', {
      snapshot,
      upstream: options,
    });
    const data = payload.data as unknown as MarketSnapshot;
    expect(data.flea).toEqual({ enabled: true, minPlayerLevel: 15 });
    expect(data.globalMaxTraders).toBe(false);
    expect(data.items).toEqual([
      {
        id: 'wanted',
        fleaBanned: true,
        fleaMinLevel: 25,
        slots: 6,
        defaultPreset: 'preset',
        buyFromTrader: [
          {
            trader: 'prapor',
            priceRUB: 500,
            price: 3,
            currency: 'USD',
            minTraderLevel: 2,
            taskUnlock: null,
            buyLimit: null,
          },
        ],
        sellToTrader: [{ trader: 'fence', priceRUB: 100, price: 100, currency: 'RUB' }],
      },
      { id: 'unflagged', lastLowPrice: 40, slots: 1, buyFromTrader: [], sellToTrader: [] },
    ]);
    expect(data.barters).toEqual([
      {
        id: 'barter',
        trader: 'prapor',
        minTraderLevel: 1,
        taskUnlock: 'quest',
        inputs: [{ item: 'input', count: 2, minLevel: 15 }],
        outputs: [{ item: 'preset', count: 1 }],
      },
    ]);
    expect(data.crafts.map(({ id }) => id).sort()).toEqual(['overlay-craft', 'upstream-craft']);
    expect(data.crafts.find(({ id }) => id === 'upstream-craft')).toEqual({
      id: 'upstream-craft',
      station: 'station',
      level: 1,
      duration: 120,
      gameEditions: [],
      inputs: [{ item: 'input', count: 1, tool: true }],
      questInputs: ['drive'],
      outputs: [{ item: 'wanted', count: 2 }],
    });
  });
  it('takes crafts from a hideout catalog the caller already built', async () => {
    const { fetcher, options } = upstream(responses('regular'));
    const hideout = await buildNeutralCatalog('hideout', 'regular', {
      snapshot,
      upstream: options,
    });
    const direct = await buildNeutralCatalog('market', 'regular', { snapshot, upstream: options });
    fetcher.mockClear();
    const reused = await buildNeutralCatalog('market', 'regular', {
      snapshot,
      upstream: options,
      hideout,
    });
    expect(fetcher.mock.calls.map(([url]) => url.split('/').at(-1)).sort()).toEqual([
      'barters',
      'items',
    ]);
    expect(reused).toEqual(direct);
  });
  it('applies overlay item corrections and additions', async () => {
    const { options } = upstream(responses('regular'));
    const payload = await buildNeutralCatalog('market', 'regular', {
      snapshot: {
        ...snapshot,
        overlay: {
          ...snapshot.overlay,
          items: { unflagged: { minLevelForFlea: 30 } },
          itemsAdd: { added: { id: 'added', name: 'Added' } },
        },
      },
      upstream: options,
    });
    const { items } = payload.data as unknown as MarketSnapshot;
    expect(items.map(({ id }) => id)).toEqual(['wanted', 'unflagged', 'added']);
    expect(items.find(({ id }) => id === 'unflagged')?.fleaMinLevel).toBe(30);
  });
  it('never turns an unreadable craft list into no restriction', async () => {
    const crafts = [
      { ...rawCraft, id: 'no-inputs', requiredItems: [] },
      { ...rawCraft, id: 'unreadable-inputs', requiredItems: undefined },
      { ...rawCraft, id: 'unreadable-lists', gameEditions: undefined, requiredQuestItems: [null] },
    ];
    const { options } = upstream(responses('regular', [rawBarter], crafts));
    const payload = await buildNeutralCatalog('market', 'regular', {
      snapshot: { ...snapshot, overlay: {} },
      upstream: options,
    });
    const data = payload.data as unknown as MarketSnapshot;
    expect(data.crafts.map(({ id }) => id)).toEqual(['no-inputs', 'unreadable-lists']);
    expect(data.crafts[1]).not.toHaveProperty('gameEditions');
    expect(data.crafts[1]).not.toHaveProperty('questInputs');
  });
  it('trusts a craft list that an overlay patch replaces', async () => {
    const crafts = [
      { ...rawCraft, id: 'repaired', requiredItems: undefined, requiredQuestItems: undefined },
      { ...rawCraft, id: 'untouched', requiredItems: undefined },
    ];
    const { options } = upstream(responses('regular', [rawBarter], crafts));
    const repair = { requiredItems: [{ item: { id: 'input' }, count: 3 }], requiredQuestItems: [] };
    const levels = { 'station-1': { crafts: { repaired: repair, untouched: { duration: 30 } } } };
    const payload = await buildNeutralCatalog('market', 'regular', {
      snapshot: { ...snapshot, overlay: { hideout: { station: { levels } } } },
      upstream: options,
    });
    const data = payload.data as unknown as MarketSnapshot;
    expect(data.crafts.map(({ id }) => id)).toEqual(['repaired']);
    expect(data.crafts[0]).toMatchObject({
      inputs: [{ item: 'input', count: 3 }],
      questInputs: [],
    });
  });
  it('drops a barter whose inputs are only partly readable', async () => {
    const partial = {
      ...rawBarter,
      id: 'partial',
      requiredItems: [{ item: 'input', count: 1 }, { item: 'unreadable' }],
    };
    const { options } = upstream(responses('regular', [rawBarter, partial]));
    const payload = await buildNeutralCatalog('market', 'regular', {
      snapshot,
      upstream: options,
    });
    const data = payload.data as unknown as MarketSnapshot;
    expect(data.barters.map(({ id }) => id)).toEqual(['barter']);
  });
  it('refuses an empty item source that the overlay adds items to', async () => {
    const map = responses('regular');
    const url = 'https://json.tarkov.dev/regular/items';
    const { options } = upstream({ ...map, [url]: { data: { ...map[url]!.data, items: {} } } });
    const overlay = { ...snapshot.overlay, itemsAdd: { added: { id: 'added', name: 'Added' } } };
    await expect(
      buildNeutralCatalog('market', 'regular', {
        snapshot: { ...snapshot, overlay },
        upstream: options,
      })
    ).rejects.toThrow('Invalid or empty market source catalog');
  });
  it('refuses to publish an empty source so the previous release stays active', async () => {
    const { options } = upstream(responses('regular', []));
    await expect(
      buildNeutralCatalog('market', 'regular', { snapshot, upstream: options })
    ).rejects.toThrow('Invalid or empty market source catalog');
  });
});
