// @vitest-environment nuxt
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import AmmoPage from '@/pages/resources/ammo.vue';
const catalog = reactive({
  languageCode: 'en',
  itemsLanguage: 'en',
  tasksCoreGameMode: 'pvp',
  itemsGameMode: 'regular',
  itemsFullLoaded: true,
  getApiGameMode: () => 'regular',
  traders: [{ id: 'a', name: 'A' }],
  tasksRewardsHydrated: true,
  tasksRewardsGameMode: 'pvp',
  storyChaptersGameMode: 'pvp',
  storyChapters: [],
  tasks: [] as { id: string; name: string; finishRewards: { traderUnlock: string[] } }[],
  taskById: new Map(),
  initialize: vi.fn(async () => {
    catalog.itemsFullLoaded = false;
  }),
  fetchEditionsData: vi.fn(async () => {}),
  ensureEditionsData: vi.fn(async () => {}),
  fetchTaskRewardsData: vi.fn(async () => {}),
  items: [
    {
      id: '1',
      name: 'Alpha',
      shortName: 'A',
      properties: { caliber: 'Caliber12g' },
      damage: 15,
      penetrationPower: 0,
      projectileCount: 4,
      types: ['ammo'],
      ammoType: 'bullet',
      buyFromTrader: [{ trader: 'a', minTraderLevel: 2, priceRUB: 250 }],
    },
  ],
  fetchItemsFullData: vi.fn(async () => {
    catalog.itemsLanguage = catalog.languageCode;
    catalog.itemsFullLoaded = true;
  }),
});
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => catalog }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => 'pvp',
    getTraderLevel: () => 1,
    playerLevel: () => 1,
    getCurrentProgressData: () => undefined,
    isTaskComplete: () => false,
  }),
}));
it('reloads full data when a locale switch replaces the item catalog with lite data', async () => {
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    expect(wrapper.find('tbody').exists()).toBe(true);
    catalog.itemsFullLoaded = false;
    catalog.languageCode = 'fr';
    await flushPromises();
    expect(catalog.itemsLanguage).toBe('fr');
    expect(wrapper.find('tbody').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});
it('keeps flea counts available when a loaded catalog has no trader offers', async () => {
  const items = catalog.items;
  catalog.items = items.map((item) => ({ ...item, buyFromTrader: [] }));
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.findAll('table')).toHaveLength(1);
    expect(wrapper.get('tbody').text()).toContain('Alpha');
    expect(wrapper.get('tbody').text()).toContain('No trader offer');
    expect(wrapper.get('tbody').text()).toContain('Flea eligible');
    expect(wrapper.get('dl dd').text()).toBe('1');
  } finally {
    catalog.items = items;
    wrapper.unmount();
  }
});
it('filters points and statistics together, preserving zero values and level previews', async () => {
  const items = catalog.items;
  catalog.items = [
    ...items,
    {
      ...items[0]!,
      id: '2',
      name: 'Beta',
      shortName: 'B',
      properties: { caliber: 'Caliber9x19PARA' },
      damage: 40,
      penetrationPower: 20,
      projectileCount: 1,
      buyFromTrader: [{ trader: 'a', minTraderLevel: 1, priceRUB: 100 }],
    },
  ];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    const points = () => wrapper.findAll('svg [data-round]');
    const rows = () => wrapper.findAll('#ammo-stats tbody tr');
    expect(points()).toHaveLength(2);
    expect(rows()).toHaveLength(2);
    await wrapper.get('#ammo-stats th:nth-child(3) button').trigger('click');
    expect(rows()[0]?.text()).toContain('Beta');
    await wrapper.get('select').setValue('12/70');
    expect(points()).toHaveLength(1);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.text()).toContain('Alpha');
    await wrapper.get('input[type="checkbox"]').setValue(true);
    expect(rows()[0]?.findAll('td')[1]?.text()).toContain('60');
    await wrapper.findAll('input[type="checkbox"]')[1]!.setValue(true);
    expect(rows()).toHaveLength(0);
    await wrapper
      .get('[aria-label="Preview loyalty level for all traders"] button:last-child')
      .trigger('click');
    expect(rows()).toHaveLength(1);
    expect(points()).toHaveLength(1);
  } finally {
    catalog.items = items;
    wrapper.unmount();
  }
});
it('searches rounds by name in the chart and table, and clears the search', async () => {
  const items = catalog.items;
  catalog.items = [...items, { ...items[0]!, id: '2', name: 'Beta', shortName: 'B' }];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    const points = () => wrapper.findAll('svg [data-round]');
    const rows = () => wrapper.findAll('#ammo-stats tbody tr');
    const search = wrapper.get('input[aria-label="Search by round name"]');
    await search.setValue('bet');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.text()).toContain('Beta');
    expect(points()).toHaveLength(1);
    await search.setValue('missing');
    expect(wrapper.text()).toContain('No rounds match these filters.');
    await wrapper.get('button[aria-label="Clear search"]').trigger('click');
    expect(rows()).toHaveLength(2);
    await search.setValue('bet');
    const reset = wrapper.findAll('button').find((button) => button.text() === 'Reset');
    await reset!.trigger('click');
    expect(rows()).toHaveLength(2);
    expect((search.element as HTMLInputElement).value).toBe('');
  } finally {
    catalog.items = items;
    wrapper.unmount();
  }
});
it('shows all names when several rounds share a point', async () => {
  const items = catalog.items;
  catalog.items = [...items, { ...items[0]!, id: '3', name: 'Gamma' }];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    const first = wrapper.get('svg [data-round="1"]');
    expect(first.attributes('role')).toBe('group');
    expect(wrapper.get('[role="group"][aria-label="Caliber"]').findAll('button')).toHaveLength(2);
    expect(first.attributes('tabindex')).toBe('0');
    expect(first.attributes('aria-label')).toContain('Alpha');
    await first.trigger('focus');
    expect(wrapper.get('section').text()).toContain('Gamma');
    await first.trigger('blur');
    expect(wrapper.get('section').text()).not.toContain('Gamma');
    await wrapper.get('svg [data-round="3"]').trigger('pointerenter');
    expect(wrapper.get('section').text()).toContain('Gamma');
    expect(wrapper.get('section').text()).toContain('Alpha');
  } finally {
    catalog.items = items;
    wrapper.unmount();
  }
});
it('keeps trader unlocks and flea restrictions visible across loyalty previews', async () => {
  const items = catalog.items;
  catalog.items = items.map((item) => ({ ...item, types: ['ammo', 'noFlea'] }));
  catalog.tasks = [{ id: 'intro', name: 'Introduction', finishRewards: { traderUnlock: ['a'] } }];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    await wrapper
      .get('[aria-label="Preview loyalty level for all traders"] button:last-child')
      .trigger('click');
    const status = () => wrapper.get('#ammo-stats tbody').text();
    expect(status()).toContain('Trader locked');
    expect(status()).toContain('Introduction');
    expect(status()).toContain('Flea restricted');
    await wrapper.get('svg [data-round]').trigger('focus');
    expect(wrapper.get('section').text()).toContain('Trader locked');
    catalog.tasks = [];
    await flushPromises();
    expect(status()).toContain('Trader ready');
    catalog.tasksRewardsGameMode = 'pve';
    await flushPromises();
    expect(status()).toContain('Trader unconfirmed');
    expect(wrapper.get('#ammo-stats tbody th span').classes()).toContain('text-surface-400');
  } finally {
    wrapper.unmount();
    catalog.items = items;
    catalog.tasks = [];
    catalog.tasksRewardsGameMode = 'pvp';
  }
});
it('restores the focused tooltip after hover and keeps Escape dismissed', async () => {
  const items = catalog.items;
  catalog.items = [...items, { ...items[0]!, id: '4', name: 'Delta', damage: 60 }];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    const first = wrapper.get('svg [data-round="1"]');
    const other = wrapper.get('svg [data-round="4"]');
    await first.trigger('focus');
    await other.trigger('pointerenter');
    expect(wrapper.get('section strong').text()).toBe('Delta');
    await other.trigger('pointerleave');
    expect(wrapper.findAll('section strong').map((el) => el.text())).toEqual(['Alpha']);
    await first.trigger('keydown', { key: 'Escape' });
    await other.trigger('pointerenter');
    await other.trigger('pointerleave');
    expect(wrapper.find('section strong').exists()).toBe(false);
  } finally {
    wrapper.unmount();
    catalog.items = items;
  }
});
it('clears a mouse-clicked tooltip when the pointer leaves the point', async () => {
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    const point = wrapper.get('svg [data-round="1"]');
    await point.trigger('pointerenter');
    await point.trigger('focus');
    await point.trigger('click');
    expect(wrapper.get('section strong').text()).toBe('Alpha');
    await point.trigger('pointerleave');
    expect(wrapper.find('section strong').exists()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
it('keeps the forced retry when initialization replaces the catalog with lite items', async () => {
  catalog.storyChaptersGameMode = 'pve';
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    catalog.fetchItemsFullData.mockClear();
    await wrapper.get('[role="status"] button').trigger('click');
    await flushPromises();
    expect(catalog.initialize).toHaveBeenCalledWith({ gameMode: 'pvp', forceRefresh: true });
    expect(catalog.fetchItemsFullData.mock.calls).toEqual([[true]]);
    expect(catalog.fetchEditionsData).toHaveBeenCalledWith(true);
    expect(wrapper.find('#ammo-stats').exists()).toBe(true);
  } finally {
    wrapper.unmount();
    catalog.storyChaptersGameMode = 'pvp';
  }
});
it('reacquires the full catalog after a forced same-scope lite refresh finishes late', async () => {
  let applyLite!: () => void;
  const lite = new Promise<void>((resolve) => {
    applyLite = resolve;
  }).then(() => {
    catalog.itemsFullLoaded = false;
  });
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    expect(wrapper.find('#ammo-stats').exists()).toBe(true);
    const loads = catalog.fetchItemsFullData.mock.calls.length;
    applyLite();
    await lite;
    await flushPromises();
    expect(catalog.fetchItemsFullData.mock.calls.length).toBe(loads + 1);
    expect(wrapper.find('#ammo-stats').exists()).toBe(true);
  } finally {
    wrapper.unmount();
    catalog.itemsFullLoaded = true;
  }
});
