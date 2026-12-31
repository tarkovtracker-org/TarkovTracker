import { describe, expect, it } from 'vitest';
import { listAcquisitionOptions } from '@/utils/marketAcquisition';
import type { MarketItem, MarketSnapshot } from '@/types/market';
import type { AcquisitionContext } from '@/utils/marketAcquisition';
const item = (patch: Partial<MarketItem> = {}): MarketItem => ({
  id: 'wanted',
  fleaBanned: false,
  fleaMinLevel: 0,
  avg24hPrice: 1000,
  scannedAt: '2026-12-27T00:00:00Z',
  buyFromTrader: [{ trader: 'prapor', priceRUB: 900, minTraderLevel: 2, taskUnlock: null }],
  sellToTrader: [],
  ...patch,
});
const snapshot = (patch: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  flea: { enabled: true, minPlayerLevel: 15 },
  items: [item()],
  barters: [
    {
      id: 'barter',
      trader: 'prapor',
      minTraderLevel: 1,
      taskUnlock: null,
      inputs: [{ item: 'input', count: 1 }],
      outputs: [{ item: 'wanted', count: 1 }],
    },
  ],
  crafts: [
    {
      id: 'craft',
      station: 'workbench',
      level: 2,
      taskUnlock: 'quest',
      gameEditions: [],
      inputs: [],
      questInputs: [],
      outputs: [{ item: 'wanted', count: 1 }],
    },
  ],
  ...patch,
});
const context: AcquisitionContext = {
  foundInRaid: false,
  now: Date.parse('2026-12-27T12:00:00Z'),
  playerLevel: 20,
  traderLevel: () => 4,
  stationLevel: () => 3,
  taskCompleted: () => true,
};
const options = (data = snapshot(), patch: Partial<AcquisitionContext> = {}, id = 'wanted') =>
  listAcquisitionOptions(data, id, { ...context, ...patch });
const verdictOf = (source: string, ...args: Parameters<typeof options>) => {
  const option = options(...args).find((entry) => entry.source === source)!;
  return [option.status, option.reasons];
};
describe('listAcquisitionOptions', () => {
  it.each([undefined, 'invalid', '2026-12-26T11:59:59Z', '2026-12-28T00:00:00Z'])(
    'keeps a flea price with an unverifiable or stale scan (%s) out of eligible offers',
    (scannedAt) => {
      expect(verdictOf('flea', snapshot({ items: [item({ scannedAt })] }))).toEqual([
        'unknown',
        ['price'],
      ]);
    }
  );
  it('uses maximum loyalty for purchases and barters without bypassing task gates', () => {
    const data = snapshot({ globalMaxTraders: true });
    const low = { traderLevel: () => 1 };
    data.barters[0]!.minTraderLevel = 3;
    expect(verdictOf('trader', data, low)).toEqual(['eligible', []]);
    expect(verdictOf('barter', data, low)).toEqual(['eligible', []]);
    data.barters[0]!.taskUnlock = 'quest';
    expect(verdictOf('barter', data, { ...low, taskCompleted: () => false })).toEqual([
      'ineligible',
      ['task'],
    ]);
  });
  it('lists every usable source', () => {
    expect(options().map(({ source, status }) => [source, status])).toEqual([
      ['flea', 'eligible'],
      ['trader', 'eligible'],
      ['barter', 'eligible'],
      ['craft', 'eligible'],
    ]);
  });
  it('includes trader offers for the default preset of a base item, with their gates', () => {
    const preset = item({
      id: 'wanted-preset',
      buyFromTrader: [{ trader: 'skier', priceRUB: 700, minTraderLevel: 3, taskUnlock: null }],
    });
    const data = snapshot({
      items: [item({ defaultPreset: 'wanted-preset', buyFromTrader: [] }), preset],
    });
    const traders = (patch: Partial<AcquisitionContext>) =>
      options(data, patch).filter((option) => option.source === 'trader');
    expect(traders({})).toMatchObject([{ preset: 'wanted-preset', status: 'eligible' }]);
    expect(traders({ traderLevel: () => 2 })).toMatchObject([
      { preset: 'wanted-preset', status: 'ineligible', reasons: ['trader_level'] },
    ]);
  });
  it('lists recipes that yield the default preset, and names the preset', () => {
    const data = snapshot({
      items: [item({ defaultPreset: 'wanted-preset' }), item({ id: 'wanted-preset' })],
    });
    const outputs = [{ item: 'wanted-preset', count: 1 }];
    data.barters = [{ ...data.barters[0]!, outputs }];
    data.crafts = [{ ...data.crafts[0]!, outputs }];
    const recipes = options(data).filter((o) => o.source === 'barter' || o.source === 'craft');
    expect(recipes).toMatchObject([
      { source: 'barter', preset: 'wanted-preset', status: 'eligible' },
      { source: 'craft', preset: 'wanted-preset', status: 'eligible' },
    ]);
  });
  it('keeps a locked trader locked when every trader is at maximum loyalty', () => {
    const data = snapshot({ globalMaxTraders: true });
    const locked = { traderLevel: () => 0 };
    expect(verdictOf('trader', data, locked)).toEqual(['ineligible', ['trader_level']]);
    expect(verdictOf('barter', data, locked)).toEqual(['ineligible', ['trader_level']]);
  });
  it('lists offers and recipes for every preset of a base item, not only the default one', () => {
    const variant = item({ id: 'variant', baseItem: 'wanted' });
    const data = snapshot({ items: [item({ buyFromTrader: [] }), variant] });
    data.barters[0]!.outputs = [{ item: 'variant', count: 1 }];
    expect(options(data).filter((entry) => entry.source !== 'flea')).toMatchObject([
      { source: 'trader', preset: 'variant' },
      { source: 'barter', preset: 'variant' },
      { source: 'craft' },
    ]);
  });
  it('gates barters on loyalty level and task unlock', () => {
    expect(verdictOf('barter', snapshot(), { traderLevel: () => 0 })).toEqual([
      'ineligible',
      ['trader_level'],
    ]);
    const barter = { ...snapshot().barters[0]!, taskUnlock: 'quest' };
    const data = snapshot({ barters: [barter] });
    expect(verdictOf('barter', data, { taskCompleted: () => false })).toEqual([
      'ineligible',
      ['task'],
    ]);
  });
  it.each([
    ['edition list', { gameEditions: undefined }, 'edition'],
    ['quest item list', { questInputs: undefined }, 'quest_item'],
  ])('treats a craft with an unreadable %s as unknown', (_name, patch, reason) => {
    const data = snapshot({ crafts: [{ ...snapshot().crafts[0]!, ...patch }] });
    expect(verdictOf('craft', data, { gameEdition: 'standard' })).toEqual(['unknown', [reason]]);
  });
  it('accepts only crafting for a Found in Raid requirement', () => {
    expect(options(snapshot(), { foundInRaid: true }).map((o) => [o.source, o.status])).toEqual([
      ['flea', 'ineligible'],
      ['trader', 'ineligible'],
      ['barter', 'ineligible'],
      ['craft', 'eligible'],
    ]);
    expect(verdictOf('flea', snapshot(), { foundInRaid: true })).toEqual([
      'ineligible',
      ['found_in_raid'],
    ]);
  });
  it('rejects a flea-banned item even when upstream still reports a price', () => {
    const data = snapshot({ items: [item({ fleaBanned: true })] });
    expect(verdictOf('flea', data)).toEqual(['ineligible', ['flea_ban']]);
  });
  it.each<[string, MarketSnapshot, string]>([
    ['ban status', snapshot({ items: [item({ fleaBanned: undefined })] }), 'flea_ban'],
    ['price', snapshot({ items: [item({ avg24hPrice: undefined })] }), 'price'],
    ['flea level', snapshot({ items: [item({ fleaMinLevel: undefined })] }), 'player_level'],
    ['flea availability', snapshot({ flea: { minPlayerLevel: 15 } }), 'flea_disabled'],
  ])('treats unknown %s as neither valid nor banned', (_name, data, reason) => {
    expect(verdictOf('flea', data)).toEqual(['unknown', [reason]]);
  });
  it('does not offer an item the snapshot does not know', () => {
    expect(options(snapshot(), {}, 'missing')).toEqual([
      expect.objectContaining({
        source: 'flea',
        status: 'unknown',
        reasons: ['flea_ban', 'player_level', 'price'],
      }),
    ]);
  });
  it('falls back to the last low price', () => {
    const data = snapshot({ items: [item({ avg24hPrice: undefined, lastLowPrice: 700 })] });
    expect(options(data)[0]).toMatchObject({ status: 'eligible', priceRUB: 700 });
  });
  it('applies the higher of the global and item flea levels', () => {
    expect(verdictOf('flea', snapshot(), { playerLevel: 14 })).toEqual([
      'ineligible',
      ['player_level'],
    ]);
    const data = snapshot({ items: [item({ fleaMinLevel: 25 })] });
    expect(verdictOf('flea', data)).toEqual(['ineligible', ['player_level']]);
    expect(verdictOf('flea', data, { playerLevel: 25 })).toEqual(['eligible', []]);
  });
  it('rejects a disabled flea market', () => {
    const data = snapshot({ flea: { enabled: false, minPlayerLevel: 15 } });
    expect(verdictOf('flea', data)).toEqual(['ineligible', ['flea_disabled']]);
  });
  it('gates trader offers on loyalty level and task unlock', () => {
    expect(verdictOf('trader', snapshot(), { traderLevel: () => 1 })).toEqual([
      'ineligible',
      ['trader_level'],
    ]);
    expect(verdictOf('trader', snapshot(), { traderLevel: undefined })).toEqual([
      'unknown',
      ['trader_level'],
    ]);
    const locked = { trader: 'prapor', priceRUB: 1, minTraderLevel: 1, taskUnlock: 'quest' };
    const data = snapshot({ items: [item({ buyFromTrader: [locked] })] });
    expect(verdictOf('trader', data, { taskCompleted: () => false })).toEqual([
      'ineligible',
      ['task'],
    ]);
  });
  it('gates crafts on station level and leaves an undeclared task unlock unverified', () => {
    expect(verdictOf('craft', snapshot(), { stationLevel: () => 1 })).toEqual([
      'ineligible',
      ['station_level'],
    ]);
    const craft = { ...snapshot().crafts[0]!, taskUnlock: undefined };
    expect(verdictOf('craft', snapshot({ crafts: [craft] }))).toEqual(['unknown', ['task']]);
  });
  it('gates edition recipes and never assumes a quest input is held', () => {
    const craft = { ...snapshot().crafts[0]!, gameEditions: ['edge_of_darkness'] };
    const data = snapshot({ crafts: [craft] });
    expect(verdictOf('craft', data)).toEqual(['unknown', ['edition']]);
    expect(verdictOf('craft', data, { gameEdition: 'standard' })).toEqual([
      'ineligible',
      ['edition'],
    ]);
    expect(verdictOf('craft', data, { gameEdition: 'edge_of_darkness' })).toEqual(['eligible', []]);
    const quest = snapshot({ crafts: [{ ...snapshot().crafts[0]!, questInputs: ['drive'] }] });
    expect(verdictOf('craft', quest)).toEqual(['unknown', ['quest_item']]);
  });
});
