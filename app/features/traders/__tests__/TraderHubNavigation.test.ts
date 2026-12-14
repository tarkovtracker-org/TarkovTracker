// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { traderTaskRosterKey } from '@/features/tasks/task-context';
import TraderHub from '@/features/traders/TraderHub.vue';
const route = { path: '/traders/tasks/', query: { trader: 'therapist', q: 'gas' } };
mockNuxtImport('useRoute', () => () => route);
mockNuxtImport('useRouter', () => () => ({}));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => ({}) }));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    getTaskTraderView: 'prapor',
    taskSecondaryView: 'locked',
    getTaskSortMode: 'alphabetical',
    getTaskSortDirection: 'asc',
  }),
}));
const mountHub = () => {
  const roster = ref([
    { id: 'prapor', completedTasks: 0, totalTasks: 12, percentage: 0 },
    { id: 'therapist', completedTasks: 0, totalTasks: 12, percentage: 0 },
  ]);
  return mount(TraderHub, {
    global: {
      mocks: { $t: (key: string) => key },
      provide: {
        [traderTaskRosterKey]: {
          roster,
          sorted: roster,
          traderGameMode: ref('pvp'),
          traderSortMode: ref('default'),
          traderSortDirection: ref('asc'),
          traderSortOptions: ref([]),
        },
      },
      stubs: {
        PageHeader: true,
        TraderChoice: true,
        UIcon: true,
        NuxtLink: {
          props: ['to'],
          template: '<a :data-to="JSON.stringify(to)"><slot /></a>',
        },
      },
    },
  });
};
describe('Trader hub navigation', () => {
  it('keeps the selected trader and restores task filters in the hub tabs', () => {
    const wrapper = mountHub();
    const tabs = wrapper.get('nav[aria-label="common.traders"]').findAll('a');
    expect(tabs.map((tab) => tab.text())).toEqual([
      'common.overview',
      'page.traders.tasks_tab',
      'page.traders.unlocks_tab',
    ]);
    expect(tabs.map((tab) => JSON.parse(tab.attributes('data-to') ?? ''))).toEqual([
      { path: '/traders', query: { trader: 'therapist' } },
      {
        path: '/traders/tasks',
        query: {
          trader: 'therapist',
          q: 'gas',
          status: 'locked',
          sort: 'alphabetical',
          sortDir: 'asc',
        },
      },
      { path: '/traders/unlocks', query: { trader: 'therapist' } },
    ]);
    expect(tabs.map((tab) => tab.attributes('aria-current'))).toEqual([
      undefined,
      'page',
      undefined,
    ]);
  });
});
