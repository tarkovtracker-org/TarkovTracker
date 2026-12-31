import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ref } from 'vue';
import FactionWordmark from '@/components/FactionWordmark.vue';
import DrawerProfileSwitcher from '@/features/drawer/DrawerProfileSwitcher.vue';
import DrawerSeasonCountdown from '@/features/drawer/DrawerSeasonCountdown.vue';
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
const currentFaction = ref('USEC');
const setPMCFactionMock = vi.fn((faction: string) => {
  currentFaction.value = faction;
});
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
    getPMCFaction: () => currentFaction.value,
    setPMCFaction: setPMCFactionMock,
    switchGameMode: switchGameModeMock,
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: ref('de'),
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
const UPopover = {
  emits: ['update:open'],
  props: ['open'],
  template: `<div><div @click="$emit('update:open', !open)"><slot /></div><slot v-if="open" name="content" /></div>`,
};
const MODES = '[role="group"][aria-label="Select game mode"]';
const mountSwitcher = (isCollapsed = false) =>
  mount(DrawerProfileSwitcher, { global: { stubs: { UPopover } }, props: { isCollapsed } });
const mountOpen = async (isCollapsed = false) => {
  const wrapper = mountSwitcher(isCollapsed);
  await wrapper.get('button').trigger('click');
  return wrapper;
};
describe('DrawerProfileSwitcher', () => {
  beforeEach(() => {
    currentGameMode.value = GAME_MODES.PVP;
    currentFaction.value = 'USEC';
    metadataLoading.value = false;
    season.live = false;
    vi.clearAllMocks();
  });
  it('shows only the active mode and faction until opened', async () => {
    const wrapper = mountSwitcher();
    expect(wrapper.get('button').text()).toBe('PvP');
    expect(wrapper.getComponent(FactionWordmark).props('faction')).toBe('USEC');
    expect(wrapper.get('button').attributes('aria-label')).toBe(
      'PvP, USEC. Change game mode or faction'
    );
    expect(wrapper.find(MODES).exists()).toBe(false);
    wrapper.unmount();
  });
  it('lists every mode, switches to PvE and closes', async () => {
    const wrapper = await mountOpen();
    const buttons = wrapper.get(MODES).findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['PvP', 'PvE', 'Seasonal']);
    expect(buttons.map((button) => button.get('img').attributes('src'))).toEqual([
      '/img/game-modes/pvp.png',
      '/img/game-modes/pve.png',
      `/img/game-modes/seasonal.png?v=${ACTIVE_SEASON_NUMBER}`,
    ]);
    expect(wrapper.get(`${MODES} [aria-pressed="true"]`).text()).toBe('PvP');
    await buttons[1]!.trigger('click');
    await vi.waitFor(() => expect(wrapper.find(MODES).exists()).toBe(false));
    expect(switchGameModeMock).toHaveBeenCalledWith(GAME_MODES.PVE);
    expect(fetchAllDataMock).toHaveBeenCalled();
    expect(wrapper.get('button').text()).toContain('PvE');
    wrapper.unmount();
  });
  it('keeps the menu open with the error when a switch fails', async () => {
    switchGameModeMock.mockRejectedValueOnce(new Error('offline'));
    const wrapper = await mountOpen();
    await wrapper.get(MODES).findAll('button')[1]!.trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toBe('settings.game_settings.switch_mode_failed')
    );
    expect(wrapper.get(`${MODES} [aria-pressed="true"]`).text()).toBe('PvP');
    wrapper.unmount();
  });
  it('shows Seasonal disabled with the reason until the season is live', async () => {
    const wrapper = await mountOpen();
    const buttons = wrapper.get(MODES).findAll('button');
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
    const wrapper = await mountOpen();
    const seasonal = wrapper.get(MODES).findAll('button')[2]!;
    expect(seasonal.text()).toContain(`S${ACTIVE_SEASON_NUMBER} · UNTAR Control`);
    expect(seasonal.attributes('aria-label')).toBe('Seasonal');
    expect(seasonal.element.disabled).toBe(false);
    expect(wrapper.get(`[id="${seasonal.attributes('aria-describedby')}"]`).text()).toContain(
      'UNTAR Control'
    );
    expect(wrapper.text()).not.toContain('Seasonal unlocks');
    await seasonal.trigger('click');
    await vi.waitFor(() => expect(switchGameModeMock).toHaveBeenCalledWith(GAME_MODES.SEASONAL));
    expect(wrapper.get('button').text()).toContain(`Season ${ACTIVE_SEASON_NUMBER}`);
    expect(wrapper.get('button').text()).toContain('UNTAR Control');
    expect(wrapper.get('button img').classes()).toContain('drop-shadow-sm');
    wrapper.unmount();
  });
  it('lists BEAR before USEC with their emblems, then saves the choice and closes', async () => {
    const wrapper = await mountOpen();
    const buttons = wrapper.get('[role="group"][aria-label="Select faction"]').findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['BEAR', 'USEC']);
    expect(buttons[0]!.get('[aria-hidden="true"]').attributes('style')).toContain(
      '/img/factions/BEAR.webp'
    );
    expect(buttons[1]!.attributes('aria-pressed')).toBe('true');
    await buttons[0]!.trigger('click');
    expect(setPMCFactionMock).toHaveBeenCalledWith('BEAR');
    expect(wrapper.find(MODES).exists()).toBe(false);
    expect(wrapper.getComponent(FactionWordmark).props('faction')).toBe('BEAR');
    wrapper.unmount();
  });
  it('names the mode and faction and opens the same menu in the collapsed drawer', async () => {
    const wrapper = await mountOpen(true);
    const trigger = wrapper.get('button');
    expect(trigger.text()).toBe('');
    expect(trigger.attributes('aria-label')).toContain('PvP, USEC');
    expect(wrapper.get(MODES).findAll('button')).toHaveLength(3);
    wrapper.unmount();
  });
  it('shows PvP for an unrecognized saved mode', () => {
    currentGameMode.value = 'unknown' as GameMode;
    const wrapper = mountSwitcher();
    expect(wrapper.get('button').text()).toContain('PvP');
    wrapper.unmount();
  });
});
describe('DrawerSeasonCountdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('shows the time left and the exact end timestamp', () => {
    setSeasonEnd('2026-12-07T12:00:00.000Z', '2026-12-07T09:00:00.000Z');
    const wrapper = mount(DrawerSeasonCountdown);
    const countdown = wrapper.get('time');
    expect(countdown.text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 3h 0m`);
    expect(countdown.attributes('datetime')).toBe('2026-12-07T12:00:00.000Z');
    // The tooltip uses the app language (German here), not the browser's.
    expect(countdown.attributes('title')).toBe(
      new Date('2026-12-07T12:00:00.000Z').toLocaleString('de')
    );
    wrapper.unmount();
  });
  it('leaves out minutes while days remain', () => {
    setSeasonEnd('2026-12-09T12:00:00.000Z', '2026-12-07T08:30:00.000Z');
    const wrapper = mount(DrawerSeasonCountdown);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 2d 3h`);
    wrapper.unmount();
  });
  it('hides the countdown when the season has no announced end', () => {
    const wrapper = mount(DrawerSeasonCountdown);
    expect(wrapper.find('time').exists()).toBe(false);
    expect(wrapper.text()).not.toMatch(/NaN|Invalid|Season \d/);
    wrapper.unmount();
  });
  it('counts down each minute to the end and stops its timer on unmount', async () => {
    setSeasonEnd('2026-12-07T12:00:00.000Z', '2026-12-07T11:58:00.000Z');
    const wrapper = mount(DrawerSeasonCountdown);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 0h 2m`);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} ends in 0d 0h 1m`);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrapper.get('time').text()).toBe(`Season ${ACTIVE_SEASON_NUMBER} has ended`);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
