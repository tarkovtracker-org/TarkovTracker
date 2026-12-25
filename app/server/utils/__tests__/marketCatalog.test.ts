import { describe, expect, it, vi } from 'vitest';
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
  offeredItem: { item: 'preset', baseId: 'wanted', count: 1, attributes: {} },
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
const responses = (mode: string, barters: unknown[] = [rawBarter]) => ({
  [`https://json.tarkov.dev/${mode}/items`]: {
    data: {
      items: rawItems,
      fleaMarket: { enabled: true, minPlayerLevel: 15 },
      settings: { globalMaxTraders: false },
    },
    translations: ['$.data.items.*.name'],
  },
  [`https://json.tarkov.dev/${mode}/barters`]: { data: barters },
  [`https://json.tarkov.dev/${mode}/hideout`]: {
    data: [{ id: 'station', levels: [{ id: 'station-1', level: 1 }] }],
  },
  [`https://json.tarkov.dev/${mode}/crafts`]: { data: [rawCraft] },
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
        outputs: [{ item: 'preset', count: 1, baseItem: 'wanted' }],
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
  it('refuses to publish an empty source so the previous release stays active', async () => {
    const { options } = upstream(responses('regular', []));
    await expect(
      buildNeutralCatalog('market', 'regular', { snapshot, upstream: options })
    ).rejects.toThrow('Invalid or empty market source catalog');
  });
});
