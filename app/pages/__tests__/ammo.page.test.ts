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
  items: [
    {
      id: '1',
      types: ['ammo'],
      ammoType: 'bullet',
      buyFromTrader: [{ trader: 'a', minTraderLevel: 2 }],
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
  catalog.items = [{ id: '1', types: ['ammo'], ammoType: 'bullet', buyFromTrader: [] }];
  const wrapper = await mountSuspended(AmmoPage);
  try {
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('table').exists()).toBe(false);
    expect(wrapper.get('dl dd').text()).toBe('1');
  } finally {
    catalog.items = items;
    wrapper.unmount();
  }
});
