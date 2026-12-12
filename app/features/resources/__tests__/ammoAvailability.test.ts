import { expect, it } from 'vitest';
import { ammoSummary } from '@/features/resources/ammoAvailability';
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
    ammoSummary(items, traders, { level: (id) => (id === 'a' ? 2 : 1), completed: () => false })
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
    ammoSummary(items, traders, { level: () => 4, completed: (id) => id === 'q' }).rows.map(
      (row) => row.ready
    )
  ).toEqual([2, 2]);
});
