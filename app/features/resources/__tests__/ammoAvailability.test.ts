import { expect, it } from 'vitest';
import { ammoSummary, matchesRound } from '@/features/resources/ammoAvailability';
import { plotPoints } from '@/features/resources/ammoPlot';
it('separates unique flea eligibility from offers and applies level before quest gates', () => {
  const offer = { trader: 'a', minTraderLevel: 2, taskUnlock: 'q' };
  const items = [
    {
      id: '1',
      types: ['ammo', 'noFlea'],
      ammoType: 'bullet',
      buyFromTrader: [offer, { ...offer, trader: 'b' }],
    },
    {
      id: '2',
      types: ['ammo'],
      ammoType: 'buckshot',
      buyFromTrader: [
        { ...offer, taskUnlock: null },
        { ...offer, trader: 'b', taskUnlock: null },
      ],
    },
    { id: '3', types: ['ammo'], ammoType: 'grenade' },
    { id: '4', types: ['ammo', 'ammoBox'] },
    { id: '5', types: ['ammo', 'noFlea'], ammoType: 'bullet' },
  ];
  const traders = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ];
  expect(
    ammoSummary(items, traders, {
      playerLevel: 1,
      unlock: () => null,
      level: (id) => (id === 'a' ? 2 : 1),
      completed: () => false,
    })
  ).toMatchObject({
    types: 3,
    flea: 1,
    restricted: 2,
    rows: [
      { id: 'a', total: 2, ready: 1, quest: 1, loyalty: 0 },
      { id: 'b', total: 2, ready: 0, quest: 0, loyalty: 2 },
    ],
  });
  expect(
    ammoSummary(items, traders, {
      playerLevel: 1,
      unlock: () => null,
      level: () => 4,
      completed: (id) => id === 'q',
    }).rows.map((row) => row.ready)
  ).toEqual([2, 2]);
});
const accessProgress = {
  playerLevel: 24,
  level: () => 4,
  completed: () => false,
  unlock: () => null,
};
const sellers = [
  { id: 'a', name: 'A' },
  { id: 'b', name: 'B' },
];
const round = { id: 'r', name: 'Round', types: ['ammo'], ammoType: 'bullet', minLevelForFlea: 25 };
it('respects flea restrictions before level and never uses preview loyalty for flea access', () => {
  const items = [round, { ...round, id: 'blocked', types: ['ammo', 'noFlea'] }];
  expect(ammoSummary(items, sellers, accessProgress).stats.map((row) => row.fleaStatus)).toEqual([
    'level',
    'restricted',
  ]);
  expect(
    ammoSummary(items, sellers, { ...accessProgress, playerLevel: 25 }).stats.map(
      (row) => row.fleaStatus
    )
  ).toEqual(['eligible', 'restricted']);
});
it('selects a qualifying offer over cheaper locked traders and keeps zero prices unknown', () => {
  const item = {
    ...round,
    buyFromTrader: [
      { trader: 'a', priceRUB: 3, minTraderLevel: 1 },
      { trader: 'b', priceRUB: 10, minTraderLevel: 2 },
    ],
  };
  const progress = {
    ...accessProgress,
    unlock: (trader: { id: string }) =>
      trader.id === 'a' ? { kind: 'task' as const, task: { id: 't', name: 'Intro' } } : null,
  };
  const summary = ammoSummary([item], sellers, progress);
  expect(summary.stats[0]?.offer).toMatchObject({ trader: 'B', status: 'ready', price: 10 });
  expect(summary.rows[0]).toMatchObject({ ready: 0, locked: 1 });
  const zero = { ...round, buyFromTrader: [{ trader: 'a', priceRUB: 0, minTraderLevel: 1 }] };
  expect(ammoSummary([zero], sellers, progress).stats[0]?.price).toBeUndefined();
});
it('keeps both exact values in a label when both axes clip', () => {
  const { stats } = ammoSummary(
    [{ ...round, damage: 190, penetrationPower: 80 }],
    sellers,
    accessProgress
  );
  expect(plotPoints(stats, 600, 400)[0]?.text).toBe('Round (190, 80)');
});
it.each([
  ['', true],
  ['  ', true],
  ['bp', true],
  ['BP 5.45', true],
  ['5.45×39', true],
  [' 545bp ', true],
  ['bt', false],
  ['5.45 ps', false],
])('matches rounds by every word of the query: %j', (query, expected) => {
  const round = { name: '5.45x39mm BP gs', label: '545BP', caliber: '5.45×39' };
  expect(matchesRound(round, query)).toBe(expected);
});
