import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ref } from 'vue';
import DrawerGameSettings from '@/features/drawer/DrawerGameSettings.vue';
import { ACTIVE_SEASON_NUMBER, GAME_MODES, type GameMode } from '@/utils/constants';
const season = vi.hoisted(() => ({ endsAt: null as string | null, live: false }));
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    get ACTIVE_SEASON() {
      return { ...constants.ACTIVE_SEASON, endsAt: season.endsAt };
    },
    get TRACKING_GAME_MODES() {
      const { PVP, PVE, SEASONAL } = constants.GAME_MODES;
      return season.live ? [PVP, PVE, SEASONAL] : [PVP, PVE];
    },
  };
});
const switchGameModeMock = vi.fn(async (mode: GameMode) => {
  currentGameMode.value = mode;
});
const setPMCFactionMock = vi.fn();
const metadataLoading = ref(false);
const currentGameMode = ref<GameMode>(GAME_MODES.PVP);
const fetchAllDataMock = vi.fn(async () => undefined);
const setLoadingMock = vi.fn((value: boolean) => {
  metadataLoading.value = value;
});
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    fetchAllData: fetchAllDataMock,
    loading: metadataLoading,
    setLoading: setLoadingMock,
    updateLanguageAndGameMode: vi.fn(),
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => currentGameMode.value,
    getPMCFaction: () => 'USEC',
    setPMCFaction: setPMCFactionMock,
    switchGameMode: switchGameModeMock,
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (
      key: string,
      paramsOrFallback?: Record<string, string | number> | string,
      fallback?: string
    ) => {
      const params = typeof paramsOrFallback === 'object' ? paramsOrFallback : {};
      const template = typeof paramsOrFallback === 'string' ? paramsOrFallback : (fallback ?? key);
      return Object.entries(params).reduce(
        (result, [name, value]) => result.replace(`{${name}}`, String(value)),
        template
      );
    },
  }),
}));
const setSeasonEnd = (endsAt: string, now: string) => {
  season.endsAt = endsAt;
  onTestFinished(() => {
    season.endsAt = null;
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
};
describe('DrawerGameSettings', () => {
  beforeEach(() => {
    currentGameMode.value = GAME_MODES.PVP;
    metadataLoading.value = false;
    season.live = false;
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('lists every mode and switches to PvE', async () => {
    const wrapper = mount(DrawerGameSettings);
    const group = wrapper.get('[role="group"][aria-label="Select game mode"]');
    const buttons = group.findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['PvP', 'PvE', 'Seasonal']);
    expect(buttons.map((button) => button.get('img').attributes('src'))).toEqual([
      '/img/game-modes/pvp.png',
      '/img/game-modes/pve.png',
      '/img/game-modes/seasonal.png',
    ]);
    expect(group.get('[aria-pressed="true"]').text()).toBe('PvP');
    expect(buttons[1]!.attributes('aria-pressed')).toBe('false');
    await buttons[1]!.trigger('click');
    await vi.waitFor(() => expect(switchGameModeMock).toHaveBeenCalledWith(GAME_MODES.PVE));
    expect(fetchAllDataMock).toHaveBeenCalled();
    expect(group.get('[aria-pressed="true"]').text()).toBe('PvE');
    wrapper.unmount();
  });
  it('shows Seasonal disabled with the reason until the season is live', async () => {
    const wrapper = mount(DrawerGameSettings);
    const buttons = wrapper.get('[role="group"][aria-label="Select game mode"]').findAll('button');
    const seasonal = buttons[2]!;
    expect(buttons.map((button) => button.element.disabled)).toEqual([false, false, true]);
    expect(wrapper.get(`[id="${seasonal.attributes('aria-describedby')}"]`).text()).toBe(
      'Seasonal unlocks once the new season is live'
    );
    await seasonal.trigger('click');
    expect(switchGameModeMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('enables Seasonal once the season is live', async () => {
    season.live = true;
    const wrapper = mount(DrawerGameSettings);
    const group = wrapper.get('[role="group"][aria-label="Select game mode"]');
    const seasonal = group.findAll('button')[2]!;
    expect(seasonal.element.disabled).toBe(false);
    expect(seasonal.attributes('aria-describedby')).toBeUndefined();
    expect(wrapper.text()).not.toContain('Seasonal unlocks');
    await seasonal.trigger('click');
    await vi.waitFor(() => expect(switchGameModeMock).toHaveBeenCalledWith(GAME_MODES.SEASONAL));
    expect(group.get('[aria-pressed="true"]').text()).toBe('Seasonal');
    wrapper.unmount();
  });
  it('renders BEAR before USEC with their matching emblems', async () => {
    const wrapper = mount(DrawerGameSettings);
    const group = wrapper.get('[role="group"][aria-label="Select faction"]');
    const buttons = group.findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['BEAR', 'USEC']);
    expect(buttons[0]!.get('[aria-hidden="true"]').attributes('style')).toContain(
      '/img/factions/BEAR.webp'
    );
    expect(buttons[1]!.get('[aria-hidden="true"]').attributes('style')).toContain(
      '/img/factions/USEC.webp'
    );
    expect(buttons[1]!.attributes('aria-pressed')).toBe('true');
    await buttons[0]!.trigger('click');
    expect(setPMCFactionMock).toHaveBeenCalledWith('BEAR');
    wrapper.unmount();
  });
  it('gives each mode button its own selected-state tone', () => {
    const wrapper = mount(DrawerGameSettings);
    const buttons = wrapper.get('[role="group"][aria-label="Select game mode"]').findAll('button');
    expect(buttons[0]!.classes()).toContain('aria-pressed:border-pvp-500/70');
    expect(buttons[1]!.classes()).toContain('aria-pressed:border-pve-500/70');
    wrapper.unmount();
  });
  it('marks PvP selected for an unrecognized saved mode', () => {
    currentGameMode.value = 'unknown' as GameMode;
    const wrapper = mount(DrawerGameSettings);
    const group = wrapper.get('[role="group"][aria-label="Select game mode"]');
    expect(group.get('[aria-pressed="true"]').text()).toBe('PvP');
    wrapper.unmount();
  });
  it.each(Object.values(GAME_MODES))(
    'shows the season countdown and exact end timestamp in %s mode',
    (mode) => {
      setSeasonEnd('2026-12-07T12:00:00.000Z', '2026-12-07T09:00:00.000Z');
      currentGameMode.value = mode;
      const wrapper = mount(DrawerGameSettings);
      const countdown = wrapper.get('time');
      expect(countdown.text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 3h 0m`);
      expect(countdown.attributes('datetime')).toBe('2026-12-07T12:00:00.000Z');
      wrapper.unmount();
    }
  );
  it('hides the countdown when the season has no announced end', () => {
    const wrapper = mount(DrawerGameSettings);
    expect(wrapper.find('time').exists()).toBe(false);
    expect(wrapper.text()).not.toMatch(/NaN|Invalid|Season \d/);
    wrapper.unmount();
  });
  it('counts down each minute to the end and stops its timer on unmount', async () => {
    setSeasonEnd('2026-12-07T12:00:00.000Z', '2026-12-07T11:58:00.000Z');
    const wrapper = mount(DrawerGameSettings);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 0h 2m`);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 0h 1m`);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} has ended`);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
