import { mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue';
import type { MapRecommendationMode, RecommendedMapItem } from '@/utils/mapRecommender';
const { useRecommendedMapsMock } = vi.hoisted(() => ({
  useRecommendedMapsMock: vi.fn(),
}));
vi.mock('@/composables/useRecommendedMaps', () => ({
  useRecommendedMaps: useRecommendedMapsMock,
}));
const translations: Record<string, string> = {
  'page.dashboard.up_next.filtered_badge': 'Filtered',
  'recommended_maps.title': 'Recommended maps',
  'recommended_maps.squad_title': 'Recommended squad maps',
  'recommended_maps.open_maps': 'Open maps',
  'recommended_maps.mode_toggle_label': 'Recommendation scope',
  'recommended_maps.mode_solo': 'Solo',
  'recommended_maps.mode_squad': 'Squad',
  'recommended_maps.score_badge': '{score} pts',
  'recommended_maps.tasks_count': '1 task | {count} tasks',
  'recommended_maps.objectives_count': '1 objective | {count} objectives',
  'recommended_maps.members_count': '1 player | {count} players',
  'recommended_maps.shared_tasks': '1 shared | {count} shared',
  'recommended_maps.badge_trader_unlock': 'Trader unlock',
  'recommended_maps.badge_pinned': 'Pinned',
  'recommended_maps.badge_lightkeeper': 'Lightkeeper',
  'recommended_maps.badge_kappa': 'Kappa',
  'recommended_maps.factor_trader_unlock': '1 trader unlock | {count} trader unlocks',
  'recommended_maps.factor_pinned': '1 pinned | {count} pinned',
  'recommended_maps.factor_lightkeeper': '1 Lightkeeper | {count} Lightkeeper',
  'recommended_maps.factor_kappa': '1 Kappa | {count} Kappa',
  'recommended_maps.score_summary_solo': 'Score: {total} pts ({details})',
  'recommended_maps.score_summary_squad':
    'Score: {total} pts ({base} + {overlap} + {coverage}, {multiplier}x)',
  'recommended_maps.empty_solo':
    'No active solo map objectives right now. Switch to Squad to see teammate maps.',
  'recommended_maps.empty_squad': 'No active map objectives across visible teammates right now.',
};
const formatTranslation = (key: string, param?: number | Record<string, string | number>) => {
  const raw = translations[key] ?? key;
  if (typeof param === 'number') {
    const parts = raw.split(' | ');
    const chosen = parts.length > 1 ? (param === 1 ? parts[0] : parts[1]) : raw;
    return (chosen ?? raw).replaceAll('{count}', String(param));
  }
  const values = param ?? {};
  return raw.replaceAll(/\{(\w+)\}/g, (_, token) => String(values[token] ?? `{${token}}`));
};
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: formatTranslation,
  }),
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
