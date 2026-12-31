import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
const UButtonStub = {
  inheritAttrs: false,
  props: ['icon'],
  emits: ['click'],
  template: '<button v-bind="$attrs" :data-icon="icon" @click="$emit(\'click\')"><slot /></button>',
};
const USelectMenuStub = {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<select @change="$emit(\'update:modelValue\', $event.target.value)"></select>',
};
type SetupOptions = {
  preferencesStore?: Partial<{
    getTaskPrimaryView: string;
    getTaskSecondaryView: string;
    getTaskUserView: string;
    getTaskMapView: string;
    getTaskTraderView: string;
    getShowAllFilter: boolean;
    getShowAvailableFilter: boolean;
    getShowLockedFilter: boolean;
    getShowCompletedFilter: boolean;
    getShowFailedFilter: boolean;
    getHideCompletedMapObjectives: boolean;
  }>;
  sortedTraders?: Array<{ id: string; name: string; imageLink?: string }>;
  maps?: Array<{ id: string; name: string }>;
  traderCounts?: Record<string, number>;
  mapTaskTotals?: Record<string, number>;
  mapTaskTotalsHideCompleted?: Record<string, number>;
  mapMembers?: Array<{ id: string; count: number }>;
  mapStatusCounts?: Record<'all' | 'available' | 'locked' | 'completed' | 'failed', number>;
  statusCounts?: Partial<Record<'all' | 'available' | 'locked' | 'completed' | 'failed', number>>;
};
const setup = async (options: SetupOptions = {}) => {
  const preferencesStore = {
    getTaskPrimaryView: 'all',
    getTaskSecondaryView: 'available',
    getTaskUserView: 'self',
    getTaskMapView: 'all',
    getTaskTraderView: 'all',
    getTaskSortMode: 'none',
    getTaskSortDirection: 'asc',
    getShowAllFilter: true,
    getShowAvailableFilter: true,
    getShowLockedFilter: true,
    getShowCompletedFilter: true,
    getShowFailedFilter: true,
    getHideGlobalTasks: false,
    getHideCompletedMapObjectives: false,
    getHideNonKappaTasks: false,
    getShowNonSpecialTasks: true,
    getShowLightkeeperTasks: true,
    getTaskSharedByAllOnly: false,
    setTaskPrimaryView: vi.fn(),
    setTaskSecondaryView: vi.fn(),
    setTaskMapView: vi.fn(),
    setTaskTraderView: vi.fn(),
    setTaskSortMode: vi.fn(),
    setTaskSortDirection: vi.fn(),
  };
  Object.assign(preferencesStore, options.preferencesStore ?? {});
  const sortedTraders = (options.sortedTraders ?? [{ id: 'trader-1', name: 'Trader One' }]).map(
    (trader) => ({ imageLink: `/img/${trader.id}.webp`, ...trader })
  );
  const traderCounts = options.traderCounts ?? { 'trader-1': 2 };
  const mapTaskTotals = options.mapTaskTotals ?? { 'map-1': 2 };
  const mapTaskTotalsHideCompleted = options.mapTaskTotalsHideCompleted ?? { 'map-1': 1 };
  const statusCounts = {
    all: 2,
    available: 1,
    locked: 0,
    completed: 1,
    failed: 0,
    ...(options.statusCounts ?? {}),
  };
  const calculateStatusCounts = vi.fn(() => statusCounts);
  const calculateTraderCounts = vi.fn(() => traderCounts);
  const calculateMapTaskCounts = vi.fn(
    (_mergedMaps: unknown, _tasks: unknown, { hideCompleted }: { hideCompleted?: boolean }) =>
      Object.fromEntries(
        Object.entries(hideCompleted ? mapTaskTotalsHideCompleted : mapTaskTotals).map(
          ([id, total]) => [id, { total, anyMap: 0, members: options.mapMembers ?? [] }]
        )
      )
  );
  vi.resetModules();
  vi.doMock('@/composables/useTaskFiltering', () => ({
    useTaskFiltering: () => ({
      calculateMapTaskCounts,
      calculateMapStatusCounts: () => options.mapStatusCounts ?? statusCounts,
      calculateStatusCounts,
      calculateTraderCounts,
    }),
  }));
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => ({
      tasks: sortedTraders.map((trader, index) => ({ id: 'task-' + (index + 1), trader })),
      mapsWithSvg: options.maps ?? [{ id: 'map-1', name: 'Map One' }],
      sortedTraders,
    }),
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  vi.doMock('@/stores/useProgress', () => ({
    useProgressStore: () => ({ getDisplayName: (id: string) => (id === 'mate' ? 'Dana' : '') }),
  }));
  vi.doMock('vue-i18n', async () => ({
    ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
    useI18n: () => ({
      t: (key: string, fallback?: unknown) =>
        typeof fallback === 'string' ? fallback : (key.split('.').pop() ?? key),
    }),
  }));
  const { default: TaskFilterBar } = await import('@/features/tasks/TaskFilterBar.vue');
  return {
    TaskFilterBar,
    calculateMapTaskCounts,
    calculateStatusCounts,
    calculateTraderCounts,
    preferencesStore,
  };
};
const mountTaskFilterBar = (
  TaskFilterBar: typeof import('@/features/tasks/TaskFilterBar.vue').default,
  isSearchActive = false,
  extraProps: Record<string, unknown> = {}
) => {
  return mount(TaskFilterBar, {
    props: { isSearchActive, ...extraProps },
    global: {
      stubs: {
        AppTooltip: { template: '<span><slot /></span>' },
        TaskTeamFilter: true,
        UPopover: { template: '<div><slot /></div>' },
        UBadge: true,
        UButton: UButtonStub,
        UIcon: true,
        USelectMenu: USelectMenuStub,
      },
    },
  });
};
type FilterBarWrapper = ReturnType<typeof mountTaskFilterBar>;
const findTraderButton = (wrapper: FilterBarWrapper, name: string) =>
  wrapper.findAll('button').find((button) => button.find(`img[alt="${name}"]`).exists());
const traderButtonNames = (wrapper: FilterBarWrapper) =>
  wrapper.findAll('button img').map((image) => image.attributes('alt'));
describe('TaskFilterBar', () => {
  it('only exposes Invalid when given the admin-only count, and never persists it as a status', async () => {
    const { TaskFilterBar, preferencesStore } = await setup();
    const ordinary = mountTaskFilterBar(TaskFilterBar);
    expect(ordinary.findAll('button').some((button) => button.text().includes('tab'))).toBe(false);
    ordinary.unmount();
    const emit = vi.fn();
    const admin = mountTaskFilterBar(TaskFilterBar, false, {
      invalidCount: 3,
      onSelectInvalid: emit,
    });
    const invalid = admin.findAll('button').find((button) => button.text().includes('tab3'))!;
    expect(invalid.exists()).toBe(true);
    await invalid.trigger('click');
    expect(emit).toHaveBeenCalledWith(true);
    expect(preferencesStore.setTaskSecondaryView).not.toHaveBeenCalledWith('invalid');
    await admin.setProps({ invalidCount: undefined });
    expect(admin.findAll('button').some((button) => button.text().includes('tab3'))).toBe(false);
    admin.unmount();
  });
  it('lands the maps route on the first map when none is picked', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: { getTaskPrimaryView: 'maps' },
    });
    mountTaskFilterBar(TaskFilterBar);
    expect(preferencesStore.setTaskMapView).toHaveBeenCalledWith('map-1');
  });
  it('clears every selected trader before v-model props refresh', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: { getTaskPrimaryView: 'all' },
      sortedTraders: [
        { id: 'one', name: 'One' },
        { id: 'two', name: 'Two' },
      ],
    });
    const update = vi.fn();
    const wrapper = mountTaskFilterBar(TaskFilterBar, false, {
      traderIds: ['one', 'two'],
      'onUpdate:traderIds': update,
    });
    await wrapper.get('[data-testid="task-active-filters-clear"]').trigger('click');
    expect(update).toHaveBeenLastCalledWith([]);
  });
  it('shows no trader strip on List, Maps or the trader hub', async () => {
    for (const view of ['all', 'maps', 'traders']) {
      const { TaskFilterBar } = await setup({ preferencesStore: { getTaskPrimaryView: view } });
      const wrapper = mountTaskFilterBar(TaskFilterBar);
      expect(traderButtonNames(wrapper)).toEqual([]);
    }
  });
  it.each(['graph', 'traders'])(
    'shows the %s picker with traders and their counts',
    async (view) => {
      const { TaskFilterBar } = await setup({
        preferencesStore: { getTaskPrimaryView: view, getTaskTraderView: 'trader-1' },
        sortedTraders: [
          { id: 'trader-1', name: 'Trader One' },
          { id: 'trader-2', name: 'Trader Two' },
          { id: 'trader-3', name: 'Trader Three' },
        ],
        traderCounts: { 'trader-1': 2, 'trader-2': 0, 'trader-3': 5 },
      });
      const wrapper = mountTaskFilterBar(TaskFilterBar, false, {
        compactTraderView: view === 'traders',
      });
      expect(traderButtonNames(wrapper)).toEqual(['Trader One', 'Trader Three']);
      const selected = findTraderButton(wrapper, 'Trader One')!;
      expect(selected.attributes('aria-pressed')).toBe('true');
      expect(selected.text()).toContain('2');
      expect(findTraderButton(wrapper, 'Trader Three')!.text()).toContain('5');
    }
  );
  it('counts status badges for the selected trader on the compact page', async () => {
    const { TaskFilterBar, calculateStatusCounts } = await setup({
      preferencesStore: { getTaskPrimaryView: 'traders', getTaskTraderView: 'trader-1' },
    });
    mountTaskFilterBar(TaskFilterBar, false, { compactTraderView: true });
    expect(calculateStatusCounts).toHaveBeenCalledWith('self', ['trader-1']);
  });
  it('switches the shown trader from the strip', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: { getTaskPrimaryView: 'graph', getTaskTraderView: 'trader-1' },
      sortedTraders: [
        { id: 'trader-1', name: 'Trader One' },
        { id: 'trader-2', name: 'Trader Two' },
      ],
      traderCounts: { 'trader-1': 2, 'trader-2': 1 },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    await findTraderButton(wrapper, 'Trader Two')!.trigger('click');
    expect(preferencesStore.setTaskTraderView).toHaveBeenCalledWith('trader-2');
    expect(preferencesStore.setTaskPrimaryView).not.toHaveBeenCalled();
  });
  it.each(['graph', 'traders'])(
    'moves %s to the first trader when the selection has no tasks',
    async (view) => {
      const { TaskFilterBar, preferencesStore } = await setup({
        preferencesStore: { getTaskPrimaryView: view, getTaskTraderView: 'trader-2' },
        sortedTraders: [
          { id: 'trader-1', name: 'Trader One' },
          { id: 'trader-2', name: 'Trader Two' },
        ],
        traderCounts: { 'trader-1': 3, 'trader-2': 0 },
      });
      const wrapper = mountTaskFilterBar(TaskFilterBar, false, {
        compactTraderView: view === 'traders',
      });
      expect(preferencesStore.setTaskTraderView).toHaveBeenCalledWith('trader-1');
      expect(traderButtonNames(wrapper)).toEqual(['Trader One']);
    }
  );
  it('toggles sort direction', async () => {
    const { TaskFilterBar, preferencesStore } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    await wrapper.find('button[data-icon="i-mdi-sort-ascending"]').trigger('click');
    expect(preferencesStore.setTaskSortDirection).toHaveBeenCalledWith('desc');
  });
  it('marks the selected map clearly and wraps every map on wider screens', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: { getTaskPrimaryView: 'maps', getTaskMapView: 'map-2' },
      maps: [
        { id: 'map-1', name: 'Map One' },
        { id: 'map-2', name: 'Map Two' },
        { id: 'map-3', name: 'Map Three' },
      ],
      mapTaskTotals: { 'map-1': 2, 'map-2': 0, 'map-3': 5 },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const picker = wrapper.get('[data-testid="task-map-picker"]');
    const row = picker.get('div');
    expect(row.classes()).toContain('sm:flex-wrap');
    const buttons = row.findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['Map One2', 'Map Two0', 'Map Three5']);
    const selected = buttons.filter((button) => button.attributes('aria-pressed') === 'true');
    expect(selected.map((button) => button.text())).toEqual(['Map Two0']);
    expect(selected[0]!.classes()).toEqual(
      expect.arrayContaining(['bg-primary-500/20', 'border-primary-400/80'])
    );
    for (const button of [buttons[0]!, buttons[2]!]) {
      expect(button.attributes('aria-pressed')).toBe('false');
      expect(button.classes()).not.toContain('bg-primary-500/20');
    }
  });
  it('shows each member’s share beside the distinct total and spells it out', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: {
        getTaskPrimaryView: 'maps',
        getTaskMapView: 'map-1',
        getTaskUserView: 'all',
      },
      mapTaskTotals: { 'map-1': 3 },
      mapMembers: [
        { id: 'self', count: 2 },
        { id: 'mate', count: 1 },
      ],
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const button = wrapper.get('[data-testid="task-map-picker"] button');
    expect(button.get('[data-testid="map-member-counts"]').text().replace(/\s+/g, ' ')).toBe(
      'Y 2D 1'
    );
    expect(button.attributes('aria-label')).toBe('map_label');
    expect(button.attributes('aria-description')).toContain('shared_once');
    expect(wrapper.get('[data-testid="task-map-count-summary"]').classes()).not.toContain(
      'sm:hidden'
    );
  });
  it('counts statuses across the maps on Maps and keeps the broader totals elsewhere', async () => {
    const mapStatusCounts = { all: 1, available: 1, locked: 0, completed: 0, failed: 0 };
    const available = async (view: string, props = {}, isSearchActive = false) => {
      const { TaskFilterBar } = await setup({
        preferencesStore: { getTaskPrimaryView: view, getTaskMapView: 'map-1' },
        statusCounts: { available: 17 },
        mapStatusCounts,
      });
      const wrapper = mountTaskFilterBar(TaskFilterBar, isSearchActive, props);
      const tab = wrapper
        .findAll('button')
        .find((button) => button.text().startsWith('available'))!;
      return [tab.text(), tab.attributes('aria-description')];
    };
    expect(await available('maps')).toEqual([
      'available1',
      'status_label status_maps_hint status_unmapped',
    ]);
    expect(await available('all')).toEqual(['available17', undefined]);
    const searchStatusCounts = { all: 4, available: 4, locked: 0, completed: 0, failed: 0 };
    expect(await available('maps', { searchStatusCounts }, true)).toEqual([
      'available4',
      undefined,
    ]);
  });
  it('re-centers the selected map when the scrolling picker is resized', async () => {
    const observers: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      }
    );
    try {
      const { TaskFilterBar } = await setup({
        preferencesStore: { getTaskPrimaryView: 'maps', getTaskMapView: 'map-2' },
        maps: [
          { id: 'map-1', name: 'Map One' },
          { id: 'map-2', name: 'Map Two' },
        ],
      });
      const wrapper = mountTaskFilterBar(TaskFilterBar);
      const picker = wrapper.get('[data-testid="task-map-picker"]').element as HTMLElement;
      const selected = picker.querySelector<HTMLElement>('[aria-pressed="true"]')!;
      const size = (element: HTMLElement, values: Record<string, number>) => {
        for (const [key, value] of Object.entries(values)) {
          Object.defineProperty(element, key, { configurable: true, value });
        }
      };
      size(picker, { scrollWidth: 1000, clientWidth: 300 });
      size(selected, { offsetLeft: 600, offsetWidth: 100 });
      const scrollTo = vi.fn();
      picker.scrollTo = scrollTo as unknown as HTMLElement['scrollTo'];
      expect(observers.length).toBeGreaterThan(0);
      observers.at(-1)!();
      expect(scrollTo).toHaveBeenCalledWith({ left: 500 });
      // A wrapped picker does not overflow, so a resize leaves it alone.
      scrollTo.mockClear();
      size(picker, { scrollWidth: 300, clientWidth: 300 });
      observers.at(-1)!();
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('hides completed map objectives from map counts when the preference is enabled', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: {
        getTaskPrimaryView: 'maps',
        getHideCompletedMapObjectives: true,
      },
      mapTaskTotals: {
        'map-1': 4,
      },
      mapTaskTotalsHideCompleted: {
        'map-1': 1,
      },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const mapButton = wrapper.findAll('button').find((button) => button.text().includes('Map One'));
    expect(mapButton).toBeTruthy();
    expect(mapButton!.text()).toContain('1');
    expect(mapButton!.text()).not.toContain('4');
  });
  it('shows per-status search counts and highlights the effective status while searching', async () => {
    const { TaskFilterBar } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar, true, {
      activeStatusView: 'all',
      searchStatusCounts: { all: 1, available: 0, completed: 0, failed: 0, locked: 1 },
    });
    const findStatusButton = (label: string) =>
      wrapper.findAll('button').find((button) => button.text().startsWith(label));
    expect(findStatusButton('available')!.text()).toBe('available0');
    expect(findStatusButton('locked')!.text()).toBe('locked1');
    expect(findStatusButton('all')!.attributes('aria-pressed')).toBe('true');
    expect(findStatusButton('available')!.attributes('aria-pressed')).toBe('false');
  });
  it('pins a status picked during search without saving it', async () => {
    const { TaskFilterBar, preferencesStore } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar, true, {
      activeStatusView: 'all',
      searchStatusCounts: { all: 1, available: 0, completed: 0, failed: 0, locked: 1 },
    });
    const lockedButton = wrapper
      .findAll('button')
      .find((button) => button.text().startsWith('locked'));
    await lockedButton!.trigger('click');
    expect(wrapper.emitted('pin-status')).toEqual([['locked']]);
    expect(preferencesStore.setTaskSecondaryView).not.toHaveBeenCalled();
  });
  it('saves a status picked with no search active', async () => {
    const { TaskFilterBar, preferencesStore } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar, false, { activeStatusView: 'available' });
    const lockedButton = wrapper
      .findAll('button')
      .find((button) => button.text().startsWith('locked'));
    await lockedButton!.trigger('click');
    expect(wrapper.emitted('pin-status')).toEqual([['locked']]);
    expect(preferencesStore.setTaskSecondaryView).toHaveBeenCalledWith('locked');
  });
  it('keeps All clickable during an all-status search', async () => {
    const { TaskFilterBar, preferencesStore } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar, true, {
      activeStatusView: 'all',
      searchStatusCounts: { all: 1, available: 0, completed: 0, failed: 0, locked: 1 },
    });
    const allButton = wrapper.findAll('button').find((button) => button.text().startsWith('all'));
    expect(allButton!.attributes('disabled')).toBeUndefined();
    await allButton!.trigger('click');
    expect(wrapper.emitted('pin-status')).toEqual([['all']]);
    expect(preferencesStore.setTaskSecondaryView).not.toHaveBeenCalled();
  });
  it('keeps the current tab clickable while the typed query is still debouncing', async () => {
    const { TaskFilterBar } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar, true, { activeStatusView: 'available' });
    const availableButton = wrapper
      .findAll('button')
      .find((button) => button.text().startsWith('available'));
    expect(availableButton!.attributes('disabled')).toBeUndefined();
    await availableButton!.trigger('click');
    expect(wrapper.emitted('pin-status')).toEqual([['available']]);
  });
  it('keeps the selected map focusable so keyboard focus is not lost on select', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: { getTaskPrimaryView: 'maps', getTaskMapView: 'customs' },
      maps: [
        { id: 'customs', name: 'Customs' },
        { id: 'woods', name: 'Woods' },
      ],
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const selected = wrapper.findAll('button').find((button) => button.text().includes('Customs'));
    expect(selected!.attributes('aria-pressed')).toBe('true');
    expect(selected!.attributes('disabled')).toBeUndefined();
    await selected!.trigger('click');
    expect(preferencesStore.setTaskMapView).not.toHaveBeenCalled();
  });
  it('keeps the selected trader focusable so keyboard focus is not lost on select', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: { getTaskPrimaryView: 'graph', getTaskTraderView: 'trader-1' },
      sortedTraders: [
        { id: 'trader-1', name: 'Trader One' },
        { id: 'trader-2', name: 'Trader Two' },
      ],
      traderCounts: { 'trader-1': 2, 'trader-2': 1 },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const selected = findTraderButton(wrapper, 'Trader One');
    expect(selected!.attributes('aria-pressed')).toBe('true');
    expect(selected!.attributes('disabled')).toBeUndefined();
    await selected!.trigger('click');
    expect(preferencesStore.setTaskTraderView).not.toHaveBeenCalled();
  });
  it('counts traders for the status the graph is showing', async () => {
    const { TaskFilterBar, calculateTraderCounts } = await setup({
      preferencesStore: { getTaskPrimaryView: 'graph' },
    });
    mountTaskFilterBar(TaskFilterBar, true, { activeStatusView: 'all' });
    expect(calculateTraderCounts).toHaveBeenLastCalledWith('self', 'all');
  });
  it('counts maps for the status a search is showing', async () => {
    const { TaskFilterBar, calculateMapTaskCounts } = await setup({
      preferencesStore: { getTaskPrimaryView: 'maps', getTaskSecondaryView: 'available' },
    });
    mountTaskFilterBar(TaskFilterBar, true, { activeStatusView: 'completed' });
    expect(calculateMapTaskCounts).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ secondaryView: 'completed' })
    );
  });
  it('applies stronger selected styling to the active status view', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: {
        getTaskPrimaryView: 'all',
        getTaskSecondaryView: 'all',
      },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const allStatusButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('all2'));
    const availableButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('available'));
    // All is neutral grey, so it never borrows a status color.
    expect(allStatusButton?.classes()).toContain('border-white/15');
    expect(allStatusButton?.classes()).toContain('ring-white/10');
    expect(allStatusButton?.classes()).not.toContain('border-primary-500/45');
    expect(availableButton?.classes()).not.toContain('border-info-500/45');
    expect(availableButton?.classes()).toContain('border-white/10');
  });
  it('keeps completed and failed filters mounted when enabled, even with zero counts', async () => {
    const { TaskFilterBar } = await setup({
      statusCounts: {
        completed: 0,
        failed: 0,
      },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const buttonTexts = wrapper.findAll('button').map((button) => button.text());
    expect(buttonTexts.some((text) => text.includes('completed0'))).toBe(true);
    expect(buttonTexts.some((text) => text.includes('failed0'))).toBe(true);
  });
  it.each(['completed', 'failed'] as const)(
    'shows the trader %s tab only when populated or selected',
    async (status) => {
      const counts = { all: 0, available: 0, locked: 0, completed: 0, failed: 0 };
      const { TaskFilterBar, preferencesStore } = await setup({
        preferencesStore: { getTaskPrimaryView: 'traders' },
        statusCounts: counts,
      });
      const wrapper = mountTaskFilterBar(TaskFilterBar);
      const tab = (key: string) =>
        wrapper.findAll('button').find((button) => button.text().includes(key));
      expect(tab(status)).toBeUndefined();
      expect(tab('available')).toBeDefined();
      expect(tab('locked')).toBeDefined();
      await wrapper.setProps({
        isSearchActive: true,
        searchStatusCounts: { ...counts, all: 1, [status]: 1 },
      });
      expect(tab(status)?.text()).toContain(status + '1');
      await wrapper.setProps({ activeStatusView: status, searchStatusCounts: counts });
      expect(tab(status)?.attributes('aria-pressed')).toBe('true');
      await wrapper.setProps({ activeStatusView: 'all' });
      expect(tab(status)).toBeUndefined();
      expect(preferencesStore.setTaskSecondaryView).not.toHaveBeenCalled();
    }
  );
  it('forces graph view to show only the all status filter', async () => {
    const { TaskFilterBar } = await setup({
      preferencesStore: {
        getTaskPrimaryView: 'graph',
        getTaskSecondaryView: 'available',
        getShowAllFilter: false,
      },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const buttonTexts = wrapper.findAll('button').map((button) => button.text());
    expect(buttonTexts.some((text) => text.includes('available'))).toBe(false);
    expect(buttonTexts.some((text) => text.includes('locked'))).toBe(false);
    expect(buttonTexts.some((text) => text.includes('completed'))).toBe(false);
    expect(buttonTexts.some((text) => text.includes('failed'))).toBe(false);
    expect(buttonTexts.some((text) => text.includes('all2'))).toBe(true);
  });
  it('drops the list-only sort control from the graph view', async () => {
    const sortDirection = '[data-icon="i-mdi-sort-ascending"]';
    for (const [view, hasSort] of [
      ['traders', true],
      ['maps', true],
      ['graph', false],
    ] as const) {
      const { TaskFilterBar } = await setup({ preferencesStore: { getTaskPrimaryView: view } });
      const wrapper = mountTaskFilterBar(TaskFilterBar);
      expect(wrapper.find(sortDirection).exists()).toBe(hasSort);
    }
  });
  it('moves off a hidden Available filter', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: {
        getTaskSecondaryView: 'available',
        getShowAvailableFilter: false,
      },
    });
    mountTaskFilterBar(TaskFilterBar);
    expect(preferencesStore.setTaskSecondaryView).toHaveBeenCalledWith('all');
  });
  it('uses the first visible status filter when all is hidden too', async () => {
    const { TaskFilterBar, preferencesStore } = await setup({
      preferencesStore: {
        getTaskSecondaryView: 'available',
        getShowAllFilter: false,
        getShowAvailableFilter: false,
      },
    });
    mountTaskFilterBar(TaskFilterBar);
    expect(preferencesStore.setTaskSecondaryView).toHaveBeenCalledWith('locked');
  });
  it('uses one toolbar control for filters and display', async () => {
    const { TaskFilterBar } = await setup();
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    expect(wrapper.find('[data-testid="task-settings-button"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="task-filters-button"]').text()).toContain(
      'filters_and_display'
    );
  });
  it('renders neutral badge class when available count is zero', async () => {
    const { TaskFilterBar } = await setup({
      statusCounts: { available: 0 },
    });
    const wrapper = mountTaskFilterBar(TaskFilterBar);
    const availableButton = wrapper
      .findAll('button')
      .find((button) => button.text().includes('available'));
    expect(availableButton).toBeTruthy();
    const badge = availableButton!.find('.rounded-full');
    expect(badge.exists()).toBe(true);
    expect(badge.classes()).toContain('bg-surface-600');
    expect(badge.classes()).toContain('light:text-surface-50');
  });
});
