import { mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue';
import { createI18n } from 'vue-i18n';
import type { MapRecommendationMode, RecommendedMapItem } from '@/utils/mapRecommender';
const { useRecommendedMapsMock } = vi.hoisted(() => ({
  useRecommendedMapsMock: vi.fn(),
}));
vi.mock('@/composables/useRecommendedMaps', () => ({
  useRecommendedMaps: useRecommendedMapsMock,
}));
// Use the real plural and interpolation logic with no catalog fallback.
const composer = createI18n({
  legacy: false,
  locale: 'en',
  fallbackLocale: false,
  missingWarn: false,
  fallbackWarn: false,
}).global;
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => composer,
}));
const createItem = (overrides: Partial<RecommendedMapItem> = {}): RecommendedMapItem => ({
  mapId: 'customs',
  mapName: 'Customs',
  normalizedName: 'customs',
  mode: 'solo',
  breakdown: {
    baseScore: 42,
    overlapBonus: 0,
    coverageBonus: 0,
    synergyBonus: 0,
    squadMultiplier: 1,
    totalScore: 42,
    taskCount: 3,
    objectiveCount: 4,
    pinnedCount: 1,
    kappaCount: 1,
    lightkeeperCount: 0,
    traderUnlockCount: 0,
    activeMemberCount: 1,
    sharedTaskCount: 0,
  },
  highlights: ['pinned', 'kappa'],
  ...overrides,
});
const mountCard = async (
  props: { mode?: MapRecommendationMode; variant?: 'dashboard' | 'team'; limit?: number } = {},
  mockState: {
    soloItems?: RecommendedMapItem[];
    squadItems?: RecommendedMapItem[];
    hasVisibleTeammates?: boolean | Ref<boolean>;
    filtersActive?: boolean;
  } = {}
) => {
  const soloItems = mockState.soloItems ?? [];
  const squadItems = mockState.squadItems ?? [];
  const hasVisibleTeammates = ref(mockState.hasVisibleTeammates ?? false);
  const filtersActive = ref(mockState.filtersActive ?? false);
  useRecommendedMapsMock.mockImplementation(
    (modeInput: MaybeRefOrGetter<MapRecommendationMode>) => ({
      items: computed(() => (toValue(modeInput) === 'squad' ? squadItems : soloItems)),
      hasAnyItems: computed(
        () => soloItems.length > 0 || (hasVisibleTeammates.value && squadItems.length > 0)
      ),
      hasVisibleTeammates,
      visibleMemberCount: ref(hasVisibleTeammates.value ? 2 : 1),
      filtersActive,
    })
  );
  const { default: RecommendedMapsCard } =
    await import('@/components/maps/RecommendedMapsCard.vue');
  return mountSuspended(RecommendedMapsCard, {
    props,
    global: {
      stubs: {
        NuxtLink: {
          props: ['to'],
          template:
            '<a :href="typeof to === \'string\' ? to : to.path" :data-map="to?.query?.map" :data-scope="to?.query?.recommendation"><slot /></a>',
        },
        AppTooltip: {
          props: ['text'],
          template: '<span :data-tooltip="text"><slot /></span>',
        },
        UIcon: true,
      },
    },
  });
};
describe('RecommendedMapsCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('hides itself on dashboard when there are no recommended maps', async () => {
    const wrapper = await mountCard({ variant: 'dashboard', mode: 'solo' }, { soloItems: [] });
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(false);
  });
  it('renders ranked solo maps with links to /tasks/maps?map=<id> and hides mode toggle without teammates', async () => {
    const wrapper = await mountCard(
      { variant: 'dashboard', mode: 'solo' },
      {
        soloItems: [
          createItem({ mapId: 'customs', mapName: 'Customs' }),
          createItem({ mapId: 'woods', mapName: 'Woods', highlights: ['trader-unlock'] }),
        ],
        hasVisibleTeammates: false,
      }
    );
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-maps-mode-toggle"]').exists()).toBe(false);
    const customsLink = wrapper.find('[data-testid="recommended-map-customs"]');
    expect(customsLink.attributes('href')).toBe('/tasks/maps');
    expect(customsLink.attributes('data-map')).toBe('customs');
    expect(customsLink.attributes('data-scope')).toBe('solo');
    expect(wrapper.text()).toContain('Customs');
    expect(wrapper.text()).toContain('3 tasks · 4 objectives');
    expect(wrapper.text()).toContain('Pinned');
    expect(wrapper.text()).toContain('Kappa');
    expect(wrapper.find('[data-tooltip]').attributes('data-tooltip')).toBe(
      'Score: 42 pts (3 tasks · 4 objectives · 1 pinned · 1 Kappa)'
    );
  });
  it('prefers a translated label and falls back for missing score and plural messages', async () => {
    composer.setLocaleMessage('en', { recommended_maps: { title: 'Local title' } });
    try {
      const wrapper = await mountCard({}, { soloItems: [createItem()] });
      expect(wrapper.get('h2').text()).toBe('Local title');
      expect(wrapper.get('[data-testid="recommended-map-score"]').text()).toBe('42 pts');
      expect(wrapper.text()).toContain('3 tasks · 4 objectives');
      expect(wrapper.text()).toContain('Open maps');
    } finally {
      composer.setLocaleMessage('en', {});
    }
  });
  it('shows the filtered indicator on dashboard when task filters are active', async () => {
    const wrapper = await mountCard(
      { variant: 'dashboard', mode: 'solo' },
      { soloItems: [createItem()], filtersActive: true }
    );
    expect(wrapper.find('[data-testid="recommended-maps-filter-badge"]').text()).toContain(
      'Filtered'
    );
  });
  it('allows switching between solo and squad on dashboard when teammates are visible', async () => {
    const hasVisibleTeammates = ref(true);
    const squadItem = createItem({
      mapId: 'interchange',
      mapName: 'Interchange',
      mode: 'squad',
      breakdown: {
        baseScore: 40,
        overlapBonus: 30,
        coverageBonus: 20,
        synergyBonus: 50,
        squadMultiplier: 1.2,
        totalScore: 108,
        taskCount: 2,
        objectiveCount: 4,
        pinnedCount: 0,
        kappaCount: 0,
        lightkeeperCount: 0,
        traderUnlockCount: 0,
        activeMemberCount: 2,
        sharedTaskCount: 2,
      },
      highlights: [],
    });
    const wrapper = await mountCard(
      { variant: 'dashboard', mode: 'solo' },
      {
        soloItems: [createItem({ mapId: 'customs', mapName: 'Customs' })],
        squadItems: [squadItem],
        hasVisibleTeammates,
      }
    );
    expect(wrapper.find('[data-testid="recommended-maps-mode-toggle"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-map-customs"]').exists()).toBe(true);
    await wrapper.find('[data-testid="recommended-maps-mode-squad"]').trigger('click');
    expect(
      wrapper.get('[data-testid="recommended-map-interchange"]').attributes('data-scope')
    ).toBe('squad');
    expect(wrapper.find('[data-testid="recommended-map-squad-summary"]').text()).toContain(
      '2 players · 2 shared'
    );
    expect(wrapper.text().match(/2 shared/g)).toHaveLength(1);
    expect(wrapper.get('[data-tooltip]').attributes('data-tooltip')).toBe(
      'Score: 108 pts (base 40 + overlap 30 + coverage 20, 1.2× squad multiplier).'
    );
    hasVisibleTeammates.value = false;
    await nextTick();
    expect(wrapper.find('[data-testid="recommended-maps-mode-toggle"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="recommended-map-customs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-map-interchange"]').exists()).toBe(false);
  });
  it('keeps the dashboard card and mode switch visible when solo is empty but squad has results', async () => {
    const squadItem = createItem({ mapId: 'woods', mapName: 'Woods', mode: 'squad' });
    const wrapper = await mountCard(
      { variant: 'dashboard', mode: 'solo' },
      { soloItems: [], squadItems: [squadItem], hasVisibleTeammates: true }
    );
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-maps-mode-toggle"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-maps-empty"]').text()).toContain(
      'No active solo map objectives right now.'
    );
    await wrapper.find('[data-testid="recommended-maps-mode-squad"]').trigger('click');
    expect(wrapper.find('[data-testid="recommended-map-woods"]').exists()).toBe(true);
  });
  it('hides the team card when only the local player remains visible', async () => {
    const hasVisibleTeammates = ref(true);
    const wrapper = await mountCard(
      { variant: 'team', mode: 'squad' },
      { squadItems: [createItem({ mode: 'squad' })], hasVisibleTeammates }
    );
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(true);
    hasVisibleTeammates.value = false;
    await nextTick();
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(false);
  });
  it('renders squad empty state on the team page when no visible teammate has map objectives', async () => {
    const wrapper = await mountCard(
      { variant: 'team', mode: 'squad' },
      { squadItems: [], hasVisibleTeammates: true }
    );
    expect(wrapper.find('[data-testid="recommended-maps-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="recommended-maps-empty"]').text()).toContain(
      'No active map objectives across visible teammates right now.'
    );
  });
});
