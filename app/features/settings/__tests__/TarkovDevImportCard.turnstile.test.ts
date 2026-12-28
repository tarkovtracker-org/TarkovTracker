// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import TarkovDevImportCard from '@/features/settings/TarkovDevImportCard.vue';
import TarkovDevSeasonModifiers from '@/features/settings/TarkovDevSeasonModifiers.vue';
import { useTarkovDevImport } from '@/features/settings/useTarkovDevImport';
import { ACTIVE_SEASON } from '@/utils/constants';
import type { DataManagementSession } from '@/features/settings/useDataManagementSession';
/** The card, import flow and Turnstile widget are real; only Cloudflare's API and fetch are not. */
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    ACTIVE_SEASON: {
      ...constants.ACTIVE_SEASON,
      startsAt: '2026-08-03T00:00:00.000Z',
      endsAt: '2026-12-07T12:00:00.000Z',
    },
    TRACKING_GAME_MODES: constants.GAME_MODE_VALUES,
  };
});
mockNuxtImport('useRuntimeConfig', () => () => ({
  public: { turnstileSiteKey: 'test-key', tarkovDevImportCooldownMinutes: 60 },
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: { id: null, loggedIn: false } } }));
mockNuxtImport('useState', () => (_key: string, init: () => unknown) => ref(init()));
mockNuxtImport('useI18n', () => () => ({ locale: ref('en'), t: (key: string) => key }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ locale: ref('en'), t: (key: string) => key }),
}));
vi.mock('@/composables/useGameModeSwitch', () => ({
  useProgressImportBlocked: () => computed(() => false),
  useProgressImportClaim: () => () => () => undefined,
}));
vi.mock('@/composables/useSkillCalculation', () => ({
  useSkillCalculation: () => ({ setTotalSkillLevel: vi.fn() }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ editions: [], playerLevels: [{ exp: 0, level: 1 }] }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => 'pvp',
    getTarkovUid: () => null,
    $state: { pvp: {}, pve: {}, seasonal: {} },
  }),
}));
const seasonStart = Date.parse(ACTIVE_SEASON.startsAt!);
const now = seasonStart + 30 * 86_400_000;
const profile = (updated: number) => ({
  aid: 8560316,
  info: { nickname: 'Tester', side: 'Usec', experience: 0, memberCategory: 0, prestigeLevel: 0 },
  skills: { Common: [] },
  achievements: {},
  updated,
});
const otherSeasonResponses = [
  ['a current response', { status: 'ok', profile: profile(seasonStart - 1) }],
  [
    'a stale response',
    { status: 'stale', ageDays: 30, maxUpdatedAgeDays: 7, updatedAt: seasonStart - 1 },
  ],
] as const;
const fetchMock = vi.fn();
const solve: { token: (value: string) => void } = { token: () => undefined };
const turnstile = {
  render: vi.fn((_element: HTMLElement, options: { callback: (token: string) => void }) => {
    solve.token = options.callback;
    return 'widget';
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};
const mountCard = () => {
  const session = {
    backup: { importState: ref('idle'), restoringSupersededProgress: ref(false) },
    eftLogs: { importState: ref('idle'), isParsing: ref(false) },
    tarkovDev: useTarkovDevImport(),
  } as unknown as DataManagementSession;
  return mount(TarkovDevImportCard, {
    attachTo: document.body,
    props: { session, visible: true },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        GameModeBadge: true,
        GenericCard: { template: '<div><slot name="content" /></div>' },
        'i18n-t': true,
        UAlert: { props: ['description'], template: '<div>{{ description }}</div>' },
        UBadge: { template: '<span><slot /></span>' },
        UButton: {
          props: ['disabled'],
          emits: ['click'],
          template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
        UCheckbox: true,
        UIcon: true,
        UInput: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        UTooltip: { template: '<div><slot /></div>' },
      },
    },
  });
};
beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  localStorage.clear();
  vi.stubGlobal('$fetch', fetchMock.mockReset());
  vi.stubGlobal('turnstile', turnstile);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});
it.each(otherSeasonResponses)(
  'can recheck another-season profile beside fresh PvP and PvE after %s',
  async (_label, seasonal) => {
    fetchMock.mockResolvedValueOnce({
      tarkovUid: 8560316,
      profiles: {
        pvp: { status: 'ok', profile: profile(now) },
        pve: { status: 'ok', profile: profile(now) },
        seasonal,
      },
    });
    const wrapper = mountCard();
    const button = (text: string) =>
      wrapper.findAll('button').find((candidate) => candidate.text().includes(text))!;
    await wrapper.get('input').setValue('https://tarkov.dev/players/regular/8560316');
    await flushPromises();
    solve.token('first');
    await flushPromises();
    await button('settings.tarkov_dev_import.fetch_profile').trigger('click');
    await flushPromises();
    const seasonalButton = (key: string) =>
      wrapper
        .get('[data-testid="tarkov-dev-mode-card-seasonal"]')
        .findAll('button')
        .find((candidate) => candidate.text().includes(`settings.tarkov_dev_import.${key}`))!;
    const recheck = () => seasonalButton('check_for_update');
    expect(wrapper.text()).toContain('settings.tarkov_dev_import.mode_status_other_season');
    expect(wrapper.text()).not.toContain('settings.tarkov_dev_import.include_stale_mode');
    expect(wrapper.text()).toContain('settings.tarkov_dev_import.turnstile_hint');
    await seasonalButton('load_on_tarkov_dev').trigger('click');
    expect(recheck().attributes('disabled')).toBeDefined();
    solve.token('second');
    await flushPromises();
    expect(recheck().attributes('disabled')).toBeUndefined();
    const modifiers = wrapper.findComponent(TarkovDevSeasonModifiers);
    expect(modifiers.props()).toMatchObject({ otherSeason: true, disabled: false });
    fetchMock.mockResolvedValueOnce(profile(seasonStart - 1));
    modifiers.vm.$emit('importOtherSeason');
    await flushPromises();
    expect(fetchMock.mock.lastCall?.[1]).toMatchObject({
      query: { allowStale: '1' },
      headers: { 'x-turnstile-token': 'second' },
    });
    expect(modifiers.props()).toMatchObject({ outcome: { status: 'none' }, disabled: true });
    modifiers.vm.$emit('importOtherSeason');
    await flushPromises();
    expect(modifiers.props('outcome')).toEqual({ status: 'failed' });
    solve.token('third');
    await flushPromises();
    fetchMock.mockResolvedValueOnce(profile(now));
    await recheck().trigger('click');
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.lastCall).toEqual([
      '/api/tarkov-dev/profile',
      {
        query: { fresh: '1', url: 'https://players.tarkov.dev/pvp-season/8560316.json' },
        headers: { 'x-turnstile-token': 'third' },
        retry: 0,
      },
    ]);
    expect(wrapper.text()).not.toContain('settings.tarkov_dev_import.mode_status_other_season');
    expect(modifiers.props('otherSeason')).toBe(false);
    wrapper.unmount();
  }
);
