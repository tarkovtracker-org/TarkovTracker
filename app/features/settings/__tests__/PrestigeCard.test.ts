import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive, ref } from 'vue';
import PrestigeCard from '@/features/settings/PrestigeCard.vue';
import { logger } from '@/utils/logger';
import type { PrestigeRunRecord } from '@/stores/useTarkov';
import type { GameMode } from '@/utils/constants';
const {
  archiveStartMock,
  deletePrestigeRunMock,
  fetchPrestigeRunsMock,
  prestigeModeMock,
  setPrestigeStartedAtMock,
  syncPrestigeLevelMock,
  toastAddMock,
} = vi.hoisted(() => ({
  archiveStartMock: vi.fn((_startedAt: number | undefined) => undefined),
  setPrestigeStartedAtMock: vi.fn(async (_mode: GameMode, _startedAt: number) => undefined),
  deletePrestigeRunMock: vi.fn(async (_runId: string, _mode: GameMode) => undefined),
  fetchPrestigeRunsMock: vi.fn(
    async (_mode: GameMode, _limit: number): Promise<PrestigeRunRecord[]> => []
  ),
  prestigeModeMock: vi.fn(async (_mode: GameMode): Promise<void> => undefined),
  syncPrestigeLevelMock: vi.fn(async (_mode: GameMode, _level: number) => undefined),
  toastAddMock: vi.fn(),
}));
const mockSupabaseUser = reactive({
  id: 'user-1' as string | null,
  loggedIn: true,
});
const mockLocale = ref('en-US');
const mockState = reactive({
  currentGameMode: 'pvp' as GameMode,
  prestigeLevel: 4,
  prestigeStartedAt: 0,
  level: 20,
});
const mockRouter = vi.hoisted(() => ({
  options: {},
  replace: vi.fn(() => Promise.resolve()),
  resolve: vi.fn(() => ({ href: '/' })),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
  afterEach: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $router: mockRouter,
  $supabase: {
    user: mockSupabaseUser,
  },
  $config: {
    public: {
      i18n: {},
    },
  },
  _payloadRevivers: {},
  _route: {
    sync: vi.fn(() => Promise.resolve()),
  },
  deferHydration: () => () => {},
  isHydrating: false,
  runWithContext: (fn: () => unknown) => fn(),
  hooks: {
    hookOnce: vi.fn(),
    callHookWith: vi.fn(() => Promise.resolve()),
    callHook: vi.fn(() => Promise.resolve()),
  },
}));
mockNuxtImport('useToast', () => () => ({
  add: toastAddMock,
}));
mockNuxtImport('useRouter', () => () => mockRouter);
mockNuxtImport('useRuntimeConfig', () => () => ({
  app: {
    baseURL: '/',
  },
  public: {
    i18n: {},
  },
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    getEditionByValue: () => ({
      defaultCultistCircleLevel: 0,
      defaultStashLevel: 0,
    }),
    hideoutStations: [],
    prestigeLevels: [
      {
        id: 'prestige-5',
        prestigeLevel: 5,
        conditions: [
          {
            type: 'playerLevel',
            id: 'player-level',
            playerLevel: 47,
          },
        ],
      },
    ],
    storyChapters: [],
    tasks: [],
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    get currentGameMode() {
      return mockState.currentGameMode;
    },
    deletePrestigeRun: deletePrestigeRunMock,
    fetchPrestigeRuns: fetchPrestigeRunsMock,
    getGameEdition: () => 1,
    getCurrentProgressData: () => ({
      hideoutModules: {},
      level: mockState.level,
      prestigeLevel: mockState.prestigeLevel,
      prestigeStartedAt: mockState.prestigeStartedAt,
      skillOffsets: {},
      storyChapters: {},
      taskCompletions: {},
    }),
    prestigeMode: vi.fn(async (mode: GameMode, _target?: number, startedAt?: number) => {
      archiveStartMock(startedAt);
      await prestigeModeMock(mode);
      mockState.prestigeLevel += 1;
    }),
    setPrestigeStartedAt: vi.fn(async (mode: GameMode, startedAt: number) => {
      await setPrestigeStartedAtMock(mode, startedAt);
      mockState.prestigeStartedAt = startedAt;
    }),
    syncPrestigeLevel: vi.fn(async (mode: GameMode, level: number) => {
      await syncPrestigeLevelMock(mode, level);
      mockState.prestigeLevel = level;
    }),
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: mockLocale,
    t: (key: string, params?: Record<string, unknown> | string) =>
      params && typeof params === 'object' ? `${key}:${Object.values(params).join('|')}` : key,
  }),
}));
const UAlert = {
  template: '<div><slot />{{ title }} {{ description }}</div>',
  props: ['description', 'title'],
};
const UButton = {
  template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  props: ['disabled', 'loading'],
  emits: ['click'],
};
const UInput = {
  template:
    '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  props: ['modelValue'],
  emits: ['update:modelValue'],
};
const UModal = {
  template:
    '<div v-if="open"><slot name="header" /><slot name="body" /><slot name="footer" :close="close" /></div>',
  props: ['open'],
  emits: ['update:open'],
  setup(_props: unknown, { emit }: { emit: (event: 'update:open', value: false) => void }) {
    return { close: () => emit('update:open', false) };
  },
};
const SelectMenuFixed = {
  template:
    '<select :value="modelValue" @change="$emit(\'update:modelValue\', Number($event.target.value))"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
  props: ['items', 'modelValue'],
  emits: ['update:modelValue'],
};
const createPrestigeRun = (id: string): PrestigeRunRecord => ({
  createdAt: '2026-03-01T00:00:00.000Z',
  id,
  mode: 'pvp',
  prestigeFrom: 3,
  prestigeTo: 4,
  summary: {
    completedHideoutModules: 1,
    completedHideoutParts: 1,
    completedObjectives: 2,
    completedStoryChapters: 1,
    completedTasks: 3,
    failedTasks: 0,
    firstActionAt: 1,
    lastActionAt: 2,
    level: 15,
    prestigeLevel: 4,
  },
});
const ARCHIVE_CONFIRM = '[data-testid="prestige-archive-confirm"]';
const ARCHIVE_START = '[data-testid="prestige-archive-start"] input';
const findButtonByText = (wrapper: ReturnType<typeof mount>, text: string) => {
  return wrapper.findAll('button').find((button) => button.text().includes(text));
};
describe('PrestigeCard', () => {
  beforeEach(() => {
    // useWikiLink reads a store; don't depend on another test file leaving Pinia active.
    setActivePinia(createPinia());
    fetchPrestigeRunsMock.mockReset();
    fetchPrestigeRunsMock.mockResolvedValue([]);
    deletePrestigeRunMock.mockReset();
    deletePrestigeRunMock.mockResolvedValue(undefined);
    prestigeModeMock.mockReset();
    archiveStartMock.mockReset();
    prestigeModeMock.mockResolvedValue(undefined);
    syncPrestigeLevelMock.mockReset();
    syncPrestigeLevelMock.mockResolvedValue(undefined);
    toastAddMock.mockReset();
    mockSupabaseUser.loggedIn = true;
    mockSupabaseUser.id = 'user-1';
    mockLocale.value = 'en-US';
    mockState.currentGameMode = 'pvp';
    mockState.prestigeLevel = 4;
    mockState.prestigeStartedAt = 0;
    mockState.level = 20;
    setPrestigeStartedAtMock.mockReset();
    setPrestigeStartedAtMock.mockResolvedValue(undefined);
  });
  const createWrapper = () =>
    mount(PrestigeCard, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'i18n-t': {
            template: '<span><slot /><slot name="word" /></span>',
          },
          GenericCard: {
            template: '<div><slot name="content" /></div>',
          },
          SelectMenuFixed,
          UAlert,
          UBadge: { template: '<span><slot /></span>' },
          UButton,
          UIcon: true,
          UInput,
          UModal,
          UTooltip: {
            template: '<span><slot /></span>',
          },
        },
      },
    });
  it('syncs current prestige without archiving the run', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    await wrapper.find('select').setValue('2');
    const syncButton = findButtonByText(wrapper, 'settings.prestige.set_current');
    expect(syncButton).toBeTruthy();
    await syncButton!.trigger('click');
    await flushPromises();
    expect(syncPrestigeLevelMock).toHaveBeenCalledWith('pvp', 2);
    expect(prestigeModeMock).not.toHaveBeenCalled();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.prestige.sync_success_title',
      })
    );
  });
  it('uses the prestige update failure title when sync fails', async () => {
    syncPrestigeLevelMock.mockRejectedValueOnce(new Error('sync failed'));
    const wrapper = createWrapper();
    await flushPromises();
    await wrapper.find('select').setValue('2');
    const syncButton = findButtonByText(wrapper, 'settings.prestige.set_current');
    expect(syncButton).toBeTruthy();
    await syncButton!.trigger('click');
    await flushPromises();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        title: 'settings.prestige.sync_error_title',
      })
    );
  });
  it('shows a warning when lowering tracker prestige', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    await wrapper.find('select').setValue('2');
    expect(wrapper.text()).toContain('settings.prestige.lowering_warning');
  });
  it('loads archived runs only after login', async () => {
    mockSupabaseUser.loggedIn = false;
    mockSupabaseUser.id = null;
    fetchPrestigeRunsMock.mockResolvedValue([createPrestigeRun('run-1')]);
    const wrapper = createWrapper();
    await flushPromises();
    expect(fetchPrestigeRunsMock).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('settings.prestige.login_required');
    mockSupabaseUser.loggedIn = true;
    mockSupabaseUser.id = 'user-1';
    await nextTick();
    await flushPromises();
    expect(fetchPrestigeRunsMock).toHaveBeenCalledTimes(1);
  });
  it('formats history dates with the active i18n locale', async () => {
    mockLocale.value = 'fr-FR';
    const run = createPrestigeRun('run-1');
    fetchPrestigeRunsMock.mockResolvedValue([run]);
    const wrapper = createWrapper();
    await flushPromises();
    const expected = new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(Date.parse(run.createdAt));
    const fallback = new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(Date.parse(run.createdAt));
    expect(wrapper.text()).toContain(expected);
    expect(wrapper.text()).not.toContain(fallback);
  });
  it('loads history, sets the level, and archives runs in PvE mode', async () => {
    mockState.currentGameMode = 'pve';
    fetchPrestigeRunsMock.mockResolvedValue([{ ...createPrestigeRun('run-1'), mode: 'pve' }]);
    const wrapper = createWrapper();
    await flushPromises();
    expect(fetchPrestigeRunsMock).toHaveBeenCalledWith('pve', 20);
    expect(wrapper.text()).not.toContain('settings.prestige.persistent_mode_unsupported_title');
    await wrapper.find('select').setValue('2');
    await findButtonByText(wrapper, 'settings.prestige.set_current')!.trigger('click');
    await flushPromises();
    expect(syncPrestigeLevelMock).toHaveBeenCalledWith('pve', 2);
    await findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
    await wrapper
      .find<HTMLInputElement>(ARCHIVE_CONFIRM)
      .setValue('settings.prestige.confirm_word');
    const archiveButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'));
    await archiveButtons[archiveButtons.length - 1]!.trigger('click');
    await flushPromises();
    expect(prestigeModeMock).toHaveBeenCalledWith('pve');
  });
  it.each([
    ['pvp', 'pve'],
    ['pve', 'pvp'],
  ] as const)('clears archive confirmation when switching from %s to %s', async (from, to) => {
    mockState.currentGameMode = from;
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
    await wrapper
      .find<HTMLInputElement>(ARCHIVE_CONFIRM)
      .setValue('settings.prestige.confirm_word');
    mockState.currentGameMode = to;
    await nextTick();
    await flushPromises();
    expect(wrapper.find<HTMLInputElement>(ARCHIVE_CONFIRM).exists()).toBe(false);
    expect(prestigeModeMock).not.toHaveBeenCalled();
    await findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
    expect(wrapper.find<HTMLInputElement>(ARCHIVE_CONFIRM).element.value).toBe('');
    const archiveButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'));
    expect(archiveButtons[archiveButtons.length - 1]!.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
  it.each([
    ['pvp', 'pve'],
    ['pve', 'pvp'],
  ] as const)('closes history deletion when switching from %s to %s', async (from, to) => {
    mockState.currentGameMode = from;
    fetchPrestigeRunsMock.mockImplementation(async (mode: GameMode) => [
      { ...createPrestigeRun(`${mode}-run`), mode },
    ]);
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.delete_history_cta')!.trigger('click');
    expect(findButtonByText(wrapper, 'common.delete_archived_run')).toBeTruthy();
    mockState.currentGameMode = to;
    await nextTick();
    await flushPromises();
    expect(fetchPrestigeRunsMock).toHaveBeenLastCalledWith(to, 20);
    expect(findButtonByText(wrapper, 'common.delete_archived_run')).toBeUndefined();
    expect(deletePrestigeRunMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it.each([
    ['pvp', 'pve'],
    ['pve', 'pvp'],
  ] as const)('resets an unsaved level when switching from %s to %s', async (from, to) => {
    mockState.currentGameMode = from;
    const wrapper = createWrapper();
    await flushPromises();
    await wrapper.find('select').setValue('2');
    mockState.currentGameMode = to;
    await nextTick();
    expect(wrapper.find('select').element.value).toBe('4');
    expect(
      findButtonByText(wrapper, 'settings.prestige.set_current')!.attributes('disabled')
    ).toBeDefined();
    expect(syncPrestigeLevelMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it.each(['success', 'error'] as const)(
    'keeps the archived mode in the %s toast after switching modes',
    async (outcome) => {
      mockState.currentGameMode = 'pve';
      let finish!: () => void;
      prestigeModeMock.mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = () =>
              outcome === 'success' ? resolve() : reject(new Error('archive failed'));
          })
      );
      const wrapper = createWrapper();
      await flushPromises();
      await findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
      await wrapper
        .find<HTMLInputElement>(ARCHIVE_CONFIRM)
        .setValue('settings.prestige.confirm_word');
      const archiveButtons = wrapper
        .findAll('button')
        .filter((button) => button.text().includes('settings.prestige.archive_cta'));
      await archiveButtons[archiveButtons.length - 1]!.trigger('click');
      expect(prestigeModeMock).toHaveBeenCalledWith('pve');
      mockState.currentGameMode = 'pvp';
      await nextTick();
      finish();
      await flushPromises();
      expect(toastAddMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          color: outcome,
          description:
            outcome === 'success'
              ? 'settings.prestige_pvp.success_description:5|common.pve'
              : 'settings.prestige_pvp.error_description:common.pve',
        })
      );
      wrapper.unmount();
    }
  );
  it('reports prestige as unavailable in Seasonal PvP', async () => {
    mockState.currentGameMode = 'seasonal';
    fetchPrestigeRunsMock.mockResolvedValue([createPrestigeRun('run-1')]);
    const wrapper = createWrapper();
    await flushPromises();
    expect(fetchPrestigeRunsMock).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('settings.prestige.persistent_mode_unsupported_title');
    expect(wrapper.text()).toContain('settings.prestige.seasonal_mode_unsupported');
    expect(wrapper.text()).not.toContain('settings.prestige.set_current');
    expect(syncPrestigeLevelMock).not.toHaveBeenCalled();
  });
  it('requires a fresh confirmation after dismissing the archive modal', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    const openArchive = () =>
      findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
    await openArchive();
    await wrapper.get<HTMLInputElement>(ARCHIVE_CONFIRM).setValue('settings.prestige.confirm_word');
    const openModal = wrapper.findAllComponents(UModal).find((modal) => modal.props('open'));
    expect(openModal).toBeDefined();
    openModal!.vm.$emit('update:open', false);
    await nextTick();
    expect(wrapper.find<HTMLInputElement>(ARCHIVE_CONFIRM).exists()).toBe(false);
    await openArchive();
    expect(wrapper.get<HTMLInputElement>(ARCHIVE_CONFIRM).element.value).toBe('');
    const confirm = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'));
    expect(confirm.at(-1)?.attributes('disabled')).toBeDefined();
    expect(prestigeModeMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('archives a run only after explicit confirmation', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    const openButton = findButtonByText(wrapper, 'settings.prestige.archive_cta');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    const input = wrapper.find<HTMLInputElement>(ARCHIVE_CONFIRM);
    await input.setValue('settings.prestige.confirm_word');
    const archiveButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'));
    const confirmButton = archiveButtons[archiveButtons.length - 1];
    expect(confirmButton).toBeTruthy();
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(prestigeModeMock).toHaveBeenCalledWith('pvp');
    // Left at its default, the in-game prestige time is "now", chosen by the store at archive.
    expect(archiveStartMock).toHaveBeenCalledWith(undefined);
    expect(syncPrestigeLevelMock).not.toHaveBeenCalled();
  });
  const openArchiveDialog = async (wrapper: ReturnType<typeof mount>) => {
    await findButtonByText(wrapper, 'settings.prestige.archive_cta')!.trigger('click');
    await wrapper.get<HTMLInputElement>(ARCHIVE_CONFIRM).setValue('settings.prestige.confirm_word');
  };
  const archiveConfirmButton = (wrapper: ReturnType<typeof mount>) =>
    wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'))
      .at(-1)!;
  it('archives with the in-game prestige time the player enters', async () => {
    mockState.prestigeStartedAt = Date.parse('2026-10-01T00:00:00');
    const wrapper = createWrapper();
    await flushPromises();
    await openArchiveDialog(wrapper);
    expect(wrapper.text()).toContain('settings.prestige.archive_start_label');
    await wrapper.get(ARCHIVE_START).setValue('2026-11-01T12:30:00');
    await archiveConfirmButton(wrapper).trigger('click');
    await flushPromises();
    expect(prestigeModeMock).toHaveBeenCalledWith('pvp');
    expect(archiveStartMock).toHaveBeenCalledWith(Date.parse('2026-11-01T12:30:00'));
    wrapper.unmount();
  });
  it.each([
    ['2026-09-01T00:00:00', 'settings.prestige.archive_start_before_run_error'],
    ['2999-01-01T00:00:00', 'settings.prestige.start_time_future_error'],
    ['', 'settings.prestige.archive_start_required_error'],
    ['1969-12-31T00:00:00', 'settings.prestige.archive_start_required_error'],
  ])('blocks archiving with an unusable in-game prestige time %j', async (value, error) => {
    mockState.prestigeStartedAt = Date.parse('2026-10-01T00:00:00');
    const wrapper = createWrapper();
    await flushPromises();
    await openArchiveDialog(wrapper);
    await wrapper.get(ARCHIVE_START).setValue(value);
    expect(wrapper.get('[data-testid="prestige-archive-start"] [role="alert"]').text()).toBe(error);
    expect(archiveConfirmButton(wrapper).attributes('disabled')).toBeDefined();
    await archiveConfirmButton(wrapper).trigger('click');
    await flushPromises();
    expect(prestigeModeMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('uses the prestige archive failure title when archiving fails', async () => {
    prestigeModeMock.mockRejectedValueOnce(new Error('archive failed'));
    const wrapper = createWrapper();
    await flushPromises();
    const openButton = findButtonByText(wrapper, 'settings.prestige.archive_cta');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    await wrapper
      .find<HTMLInputElement>(ARCHIVE_CONFIRM)
      .setValue('settings.prestige.confirm_word');
    const archiveButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('settings.prestige.archive_cta'));
    await archiveButtons[archiveButtons.length - 1]!.trigger('click');
    await flushPromises();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        title: 'settings.prestige_pvp.error_title',
      })
    );
  });
  it('deletes the selected archived run without changing current progress', async () => {
    fetchPrestigeRunsMock.mockResolvedValue([
      createPrestigeRun('run-1'),
      createPrestigeRun('run-2'),
    ]);
    const wrapper = createWrapper();
    await flushPromises();
    const openDeleteButton = findButtonByText(wrapper, 'settings.prestige.delete_history_cta');
    expect(openDeleteButton).toBeTruthy();
    await openDeleteButton!.trigger('click');
    const deleteButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('common.delete_archived_run'));
    const confirmDeleteButton = deleteButtons[deleteButtons.length - 1];
    expect(confirmDeleteButton).toBeTruthy();
    await confirmDeleteButton!.trigger('click');
    await flushPromises();
    expect(deletePrestigeRunMock).toHaveBeenCalledWith('run-1', 'pvp');
    expect(syncPrestigeLevelMock).not.toHaveBeenCalled();
    expect(prestigeModeMock).not.toHaveBeenCalled();
    expect(wrapper.findAll('select')[1]!.findAll('option')).toHaveLength(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.prestige.delete_history_success_title',
      })
    );
  });
  it('tells players who prestiged in game to archive instead of only setting the level', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    const guidance = wrapper.find('[data-testid="prestige-guidance"]');
    expect(guidance.text()).toContain('settings.prestige.guidance_title');
    expect(guidance.text()).toContain('settings.prestige.guidance_description');
  });
  it('asks for a start time when the current prestige run has none', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    const field = wrapper.find('[data-testid="prestige-start-time"]');
    expect(field.text()).toContain('settings.prestige.start_time_not_set');
    expect(field.text()).toContain('settings.prestige.start_time_not_set_hint');
    expect(findButtonByText(wrapper, 'settings.prestige.start_time_set_cta')).toBeTruthy();
  });
  it('hides the start time at prestige 0, where no run boundary exists', async () => {
    mockState.prestigeLevel = 0;
    const wrapper = createWrapper();
    await flushPromises();
    expect(wrapper.find('[data-testid="prestige-start-time"]').exists()).toBe(false);
  });
  it('shows a saved start time and pre-fills it for editing', async () => {
    const startedAt = Date.parse('2026-11-01T12:00:00Z');
    mockState.prestigeStartedAt = startedAt;
    const wrapper = createWrapper();
    await flushPromises();
    const value = wrapper.find('[data-testid="start-time-value"] time');
    expect(value.attributes('datetime')).toBe(new Date(startedAt).toISOString());
    expect(wrapper.text()).toContain('settings.prestige.start_time_hint');
    await findButtonByText(wrapper, 'settings.prestige.start_time_edit_cta')!.trigger('click');
    const input = wrapper.find('[data-testid="prestige-start-time"] input');
    expect(Date.parse((input.element as HTMLInputElement).value)).toBe(startedAt);
  });
  it('saves an edited start time as local time and rejects the future', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.start_time_set_cta')!.trigger('click');
    const input = wrapper.find('[data-testid="prestige-start-time"] input');
    const save = () => findButtonByText(wrapper, 'settings.prestige.start_time_save_cta')!;
    await input.setValue('2999-01-01T00:00:00');
    expect(wrapper.text()).toContain('settings.prestige.start_time_future_error');
    expect(save().attributes('disabled')).toBeDefined();
    await input.setValue('2026-11-01T12:30:00');
    expect(save().attributes('disabled')).toBeUndefined();
    await save().trigger('click');
    await flushPromises();
    expect(setPrestigeStartedAtMock).toHaveBeenCalledWith('pvp', Date.parse('2026-11-01T12:30:00'));
    expect(wrapper.find('[data-testid="prestige-start-time"] input').exists()).toBe(false);
  });
  it('explains and blocks a start time skipped by a clock change', async () => {
    vi.stubEnv('TZ', 'Europe/London');
    try {
      // Guards against a runner that ignores the zone change.
      expect(new Date(2026, 2, 29, 1, 30).getHours()).toBe(2);
      const wrapper = createWrapper();
      await flushPromises();
      await findButtonByText(wrapper, 'settings.prestige.start_time_set_cta')!.trigger('click');
      const input = wrapper.find('[data-testid="prestige-start-time"] input');
      const save = () => findButtonByText(wrapper, 'settings.prestige.start_time_save_cta')!;
      await input.setValue('2026-03-29T01:30:00');
      expect(wrapper.text()).toContain('settings.prestige.start_time_invalid_error');
      expect(save().attributes('disabled')).toBeDefined();
      await input.setValue('2026-03-29T02:30:00');
      expect(wrapper.text()).not.toContain('settings.prestige.start_time_invalid_error');
      expect(save().attributes('disabled')).toBeUndefined();
      await input.setValue('');
      expect(wrapper.text()).not.toContain('settings.prestige.start_time_invalid_error');
      expect(setPrestigeStartedAtMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it('keeps the exact stored time when the editor is saved unchanged', async () => {
    const startedAt = Date.parse('2026-11-01T06:30:00.123Z');
    mockState.prestigeStartedAt = startedAt;
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.start_time_edit_cta')!.trigger('click');
    await findButtonByText(wrapper, 'settings.prestige.start_time_save_cta')!.trigger('click');
    await flushPromises();
    expect(setPrestigeStartedAtMock).toHaveBeenCalledWith('pvp', startedAt);
  });
  it('closes an open start time editor when the prestige level changes', async () => {
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.start_time_set_cta')!.trigger('click');
    expect(wrapper.find('[data-testid="prestige-start-time"] input').exists()).toBe(true);
    mockState.prestigeLevel = 5;
    await nextTick();
    await nextTick();
    expect(wrapper.find('[data-testid="prestige-start-time"] input').exists()).toBe(false);
    expect(setPrestigeStartedAtMock).not.toHaveBeenCalled();
  });
  it('keeps the editor open and reports a failed start time save', async () => {
    setPrestigeStartedAtMock.mockRejectedValueOnce(new Error('offline'));
    const wrapper = createWrapper();
    await flushPromises();
    await findButtonByText(wrapper, 'settings.prestige.start_time_set_cta')!.trigger('click');
    await wrapper.find('[data-testid="prestige-start-time"] input').setValue('2026-11-01T12:30:00');
    await findButtonByText(wrapper, 'settings.prestige.start_time_save_cta')!.trigger('click');
    await flushPromises();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'error', title: 'settings.prestige.start_time_save_error' })
    );
    expect(wrapper.find('[data-testid="prestige-start-time"] input').exists()).toBe(true);
  });
  it('uses the delete failure title when deleting history fails', async () => {
    fetchPrestigeRunsMock.mockResolvedValue([createPrestigeRun('run-1')]);
    deletePrestigeRunMock.mockRejectedValueOnce(new Error('delete failed'));
    const wrapper = createWrapper();
    await flushPromises();
    const openDeleteButton = findButtonByText(wrapper, 'settings.prestige.delete_history_cta');
    expect(openDeleteButton).toBeTruthy();
    await openDeleteButton!.trigger('click');
    const deleteButtons = wrapper
      .findAll('button')
      .filter((button) => button.text().includes('common.delete_archived_run'));
    await deleteButtons[deleteButtons.length - 1]!.trigger('click');
    await flushPromises();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        title: 'settings.prestige.delete_history_error_title',
      })
    );
  });
  describe('history loading', () => {
    const historySelect = (wrapper: ReturnType<typeof mount>) =>
      wrapper.findAllComponents(SelectMenuFixed)[1]!;
    const historyOptions = (wrapper: ReturnType<typeof mount>) =>
      (historySelect(wrapper).props('items') as { value: string }[]).map((item) => item.value);
    const archiveNow = async (wrapper: ReturnType<typeof mount>) => {
      await openArchiveDialog(wrapper);
      await archiveConfirmButton(wrapper).trigger('click');
      await flushPromises();
    };
    afterEach(() => {
      vi.restoreAllMocks();
    });
    it('ignores a history response that arrives after switching accounts', async () => {
      const first = Promise.withResolvers<PrestigeRunRecord[]>();
      fetchPrestigeRunsMock.mockImplementationOnce(() => first.promise);
      fetchPrestigeRunsMock.mockResolvedValueOnce([createPrestigeRun('user-2-run')]);
      const wrapper = createWrapper();
      await flushPromises();
      mockSupabaseUser.id = 'user-2';
      await nextTick();
      await flushPromises();
      first.resolve([createPrestigeRun('user-1-run')]);
      await flushPromises();
      expect(fetchPrestigeRunsMock).toHaveBeenCalledTimes(2);
      expect(historyOptions(wrapper)).toEqual(['user-2-run']);
      wrapper.unmount();
    });
    it('keeps showing the loading state until the latest request settles', async () => {
      const first = Promise.withResolvers<PrestigeRunRecord[]>();
      const second = Promise.withResolvers<PrestigeRunRecord[]>();
      fetchPrestigeRunsMock.mockImplementationOnce(() => first.promise);
      fetchPrestigeRunsMock.mockImplementationOnce(() => second.promise);
      const wrapper = createWrapper();
      await flushPromises();
      mockState.currentGameMode = 'pve';
      await nextTick();
      first.resolve([createPrestigeRun('pvp-run')]);
      await flushPromises();
      expect(wrapper.text()).toContain('settings.data_management.prestige_history_loading');
      second.resolve([{ ...createPrestigeRun('pve-run'), mode: 'pve' }]);
      await flushPromises();
      expect(wrapper.text()).not.toContain('settings.data_management.prestige_history_loading');
      expect(historyOptions(wrapper)).toEqual(['pve-run']);
      wrapper.unmount();
    });
    it('reports a failed load for the signed-in account', async () => {
      const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      const failure = new Error('offline');
      fetchPrestigeRunsMock.mockRejectedValueOnce(failure);
      const wrapper = createWrapper();
      await flushPromises();
      expect(wrapper.text()).toContain('settings.data_management.prestige_history_load_error');
      expect(wrapper.text()).not.toContain('settings.data_management.prestige_history_loading');
      expect(error).toHaveBeenCalledWith(
        '[PrestigeCard] Failed to load prestige history:',
        failure
      );
      wrapper.unmount();
    });
    it('drops a failed load that settles after signing out', async () => {
      const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      const first = Promise.withResolvers<PrestigeRunRecord[]>();
      fetchPrestigeRunsMock.mockImplementationOnce(() => first.promise);
      const wrapper = createWrapper();
      await flushPromises();
      mockSupabaseUser.loggedIn = false;
      await nextTick();
      first.reject(new Error('offline'));
      await flushPromises();
      expect(error).not.toHaveBeenCalled();
      expect(wrapper.text()).not.toContain('settings.data_management.prestige_history_load_error');
      expect(wrapper.text()).toContain('settings.prestige.login_required');
      wrapper.unmount();
    });
    it('keeps the selected run across a reload that still contains it', async () => {
      fetchPrestigeRunsMock.mockResolvedValueOnce([
        createPrestigeRun('run-2'),
        createPrestigeRun('run-1'),
      ]);
      const wrapper = createWrapper();
      await flushPromises();
      expect(historySelect(wrapper).props('modelValue')).toBe('run-2');
      historySelect(wrapper).vm.$emit('update:modelValue', 'run-1');
      await nextTick();
      fetchPrestigeRunsMock.mockResolvedValueOnce([
        createPrestigeRun('run-3'),
        createPrestigeRun('run-2'),
        createPrestigeRun('run-1'),
      ]);
      await archiveNow(wrapper);
      expect(historyOptions(wrapper)).toEqual(['run-3', 'run-2', 'run-1']);
      expect(historySelect(wrapper).props('modelValue')).toBe('run-1');
      wrapper.unmount();
    });
    it('selects the newest run when a reload drops the selected one, and clears it when empty', async () => {
      fetchPrestigeRunsMock.mockResolvedValueOnce([createPrestigeRun('run-1')]);
      const wrapper = createWrapper();
      await flushPromises();
      fetchPrestigeRunsMock.mockResolvedValueOnce([
        createPrestigeRun('run-3'),
        createPrestigeRun('run-2'),
      ]);
      await archiveNow(wrapper);
      expect(historySelect(wrapper).props('modelValue')).toBe('run-3');
      fetchPrestigeRunsMock.mockResolvedValueOnce([]);
      await archiveNow(wrapper);
      expect(wrapper.findAllComponents(SelectMenuFixed)).toHaveLength(1);
      expect(wrapper.text()).toContain('settings.data_management.prestige_history_empty');
      wrapper.unmount();
    });
    it('compares the selected run with the next older one', async () => {
      fetchPrestigeRunsMock.mockResolvedValueOnce([
        {
          ...createPrestigeRun('run-2'),
          summary: { ...createPrestigeRun('run-2').summary, completedTasks: 5, level: 10 },
        },
        createPrestigeRun('run-1'),
      ]);
      const wrapper = createWrapper();
      await flushPromises();
      expect(wrapper.text()).toContain('settings.data_management.prestige_history_compare_title');
      expect(wrapper.text()).toContain('+2');
      expect(wrapper.text()).toContain('-5');
      historySelect(wrapper).vm.$emit('update:modelValue', 'run-1');
      await nextTick();
      expect(wrapper.text()).not.toContain(
        'settings.data_management.prestige_history_compare_title'
      );
      wrapper.unmount();
    });
  });
});
