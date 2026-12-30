import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapTaskVisibilityPanel from '@/features/maps/MapTaskVisibilityPanel.vue';
import type { Task } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    n: (value: number) => value.toFixed(2),
    t: (key: string, params?: unknown) =>
      params === undefined ? key : `${key} ${JSON.stringify(params)}`,
  }),
}));
const mockPreferencesStore = {
  getMapTaskColors: {} as Record<string, string>,
  setMapTaskColor: vi.fn(),
  clearMapTaskColors: vi.fn(),
  clearMapTaskVisibility: vi.fn(),
  showOnlyMapTask: vi.fn(),
  toggleMapHiddenTask: vi.fn(),
};
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => mockPreferencesStore,
}));
const tasks = [
  { id: 'task-a', name: 'Task A' },
  { id: 'task-b', name: 'Task B' },
] as Task[];
const mountPanel = (hidden: string[], props: Record<string, unknown> = {}) =>
  mount(MapTaskVisibilityPanel, {
    props: {
      tasks,
      hiddenTaskIds: new Set(hidden),
      reputationLevels: [],
      reputationReady: true,
      hasMapQuests: true,
      ...props,
    },
    global: {
      stubs: {
        UIcon: true,
        UPopover: { template: '<div><slot /><slot name="content" /></div>' },
        UButton: {
          inheritAttrs: false,
          props: ['ariaLabel'],
          emits: ['click'],
          template:
            '<button :data-testid="$attrs[\'data-testid\']" :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
describe('MapTaskVisibilityPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPreferencesStore.getMapTaskColors = {};
  });
  const RAID_PLAN = 'page.tasks.map.raid_plan';
  const summary = (wrapper: ReturnType<typeof mountPanel>) =>
    wrapper.get('[data-testid="map-raid-plan-summary"]').text();
  it.each([
    { name: 'many quests', props: {}, text: `${RAID_PLAN}.quests_on_map 2` },
    { name: 'one quest', props: { tasks: [tasks[0]] }, text: `${RAID_PLAN}.quests_on_map 1` },
    {
      name: 'filters that match nothing',
      props: { tasks: [] },
      text: `${RAID_PLAN}.no_quests_match`,
    },
    {
      name: 'a map without quests',
      props: { tasks: [], hasMapQuests: false },
      text: `${RAID_PLAN}.no_quests`,
    },
  ])('summarizes $name without a Show all button', ({ props, text }) => {
    const wrapper = mountPanel([], props);
    expect(summary(wrapper)).toBe(text);
    expect(wrapper.find('[data-testid="map-raid-plan-show-all"]').exists()).toBe(false);
  });
  it('shows the hidden summary and clears only the listed map tasks from Show all', async () => {
    const wrapper = mountPanel(['task-a']);
    expect(summary(wrapper)).toBe(`${RAID_PLAN}.summary_hidden {"hidden":1,"total":2}`);
    await wrapper.find('[data-testid="map-raid-plan-show-all"]').trigger('click');
    expect(mockPreferencesStore.clearMapTaskVisibility).toHaveBeenCalledWith(['task-a', 'task-b']);
  });
  it('toggles a row and shows only one quest', async () => {
    const wrapper = mountPanel(['task-b']);
    const toggles = wrapper.findAll('[data-testid="map-raid-plan-row-toggle"]');
    expect(toggles[1]!.attributes('aria-checked')).toBe('false');
    await toggles[1]!.trigger('click');
    expect(mockPreferencesStore.toggleMapHiddenTask).toHaveBeenCalledWith('task-b');
    await wrapper.findAll('[data-testid="map-raid-plan-row-only"]')[0]!.trigger('click');
    expect(mockPreferencesStore.showOnlyMapTask).toHaveBeenCalledWith('task-a', [
      'task-a',
      'task-b',
    ]);
  });
  it('keeps the count and Show all in one row when every quest is hidden', () => {
    const wrapper = mountPanel(['task-a', 'task-b']);
    expect(summary(wrapper)).toBe(`${RAID_PLAN}.summary_hidden {"hidden":2,"total":2}`);
    const row = wrapper.get('[data-testid="map-raid-plan-summary"]').element.parentElement!;
    expect(row.querySelector('[data-testid="map-raid-plan-show-all"]')).not.toBeNull();
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1);
  });
  it('offers all quests, any reputation, then only larger minimums', async () => {
    const wrapper = mountPanel([], { reputationLevels: [0.1, 0.2, 0.25] });
    const filter = wrapper.get('select');
    expect(filter.findAll('option').map((option) => option.text())).toEqual([
      `${RAID_PLAN}.all_quests`,
      `${RAID_PLAN}.grants_reputation`,
      `${RAID_PLAN}.minimum_reputation {"amount":"0.20"}`,
      `${RAID_PLAN}.minimum_reputation {"amount":"0.25"}`,
    ]);
    await filter.setValue('0.25');
    await wrapper.setProps({ minimumReputation: 0.25 });
    filter.element.selectedIndex = 0;
    await filter.trigger('change');
    expect(wrapper.emitted('update:minimumReputation')).toEqual([[0.25], [null]]);
  });
  it('disables the filter without reputation rewards, and only says so once rewards load', async () => {
    const wrapper = mountPanel([], { reputationReady: false });
    const filter = wrapper.get('select');
    expect(filter.attributes('disabled')).toBeDefined();
    expect(filter.text()).toBe(`${RAID_PLAN}.all_quests`);
    await wrapper.setProps({ reputationReady: true });
    expect(filter.text()).toBe(`${RAID_PLAN}.no_reputation_rewards`);
    await wrapper.setProps({ reputationLevels: [0.02] });
    expect(filter.attributes('disabled')).toBeUndefined();
    expect(filter.findAll('option')).toHaveLength(2);
  });
  describe('quest colors (#920)', () => {
    const taskColors = new Map([
      ['task-a', '#e69f00'],
      ['task-b', '#0072b2'],
    ]);
    it('shows no highlight buttons or color pickers outside the quest color mode', () => {
      const wrapper = mountPanel([]);
      expect(wrapper.find('[data-testid="map-quest-highlight"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="map-raid-plan-row-color"]').exists()).toBe(false);
    });
    it('shows each quest color, and offers highlighting only for quests on the map', () => {
      const wrapper = mountPanel(['task-b'], { taskColors });
      const rows = wrapper.findAll('[data-testid="map-raid-plan-row"]');
      const canHighlight = rows.map((row) =>
        row.find('[data-testid="map-quest-highlight"]').exists()
      );
      expect(canHighlight).toEqual([true, false]);
      // The hidden quest keeps its picker, so its color is ready when it is shown again.
      const pickers = wrapper.findAll('[data-testid="map-raid-plan-row-color"]');
      expect(pickers.map((picker) => (picker.element as HTMLInputElement).value)).toEqual([
        '#e69f00',
        '#0072b2',
      ]);
    });
    it('reports row hover, focus and clicks for the map highlight', async () => {
      const wrapper = mountPanel([], {
        taskColors,
        highlightedTaskId: 'task-b',
        lockedTaskId: 'task-b',
      });
      const rows = wrapper.findAll('[data-testid="map-raid-plan-row"]');
      const buttons = wrapper.findAll('[data-testid="map-quest-highlight"]');
      expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true']);
      expect(rows[1]!.classes()).toContain('bg-state-pressed');
      await rows[0]!.trigger('mouseenter');
      await rows[0]!.trigger('mouseleave');
      await buttons[1]!.trigger('focus');
      await buttons[1]!.trigger('blur');
      await buttons[0]!.trigger('click');
      expect(wrapper.emitted('highlight')).toEqual([['task-a'], [null], ['task-b'], [null]]);
      expect(wrapper.emitted('toggle-highlight-lock')).toEqual([['task-a']]);
    });
    it('saves a picked color and resets one or every picked quest', async () => {
      mockPreferencesStore.getMapTaskColors = { 'task-b': '#0072b2', 'other-map-task': '#111111' };
      const wrapper = mountPanel([], { taskColors });
      const picker = wrapper.findAll('[data-testid="map-raid-plan-row-color"]')[0]!;
      // setValue dispatches input and change; only change saves, so the pick commits once.
      await picker.setValue('#123456');
      expect(mockPreferencesStore.setMapTaskColor).toHaveBeenCalledTimes(1);
      expect(mockPreferencesStore.setMapTaskColor).toHaveBeenCalledWith('task-a', '#123456');
      const resets = wrapper.findAll('[data-testid="map-raid-plan-row-color-reset"]');
      expect(resets).toHaveLength(1);
      await resets[0]!.trigger('click');
      expect(mockPreferencesStore.clearMapTaskColors).toHaveBeenCalledWith(['task-b']);
      await wrapper.find('[data-testid="map-raid-plan-reset-colors"]').trigger('click');
      expect(mockPreferencesStore.clearMapTaskColors).toHaveBeenLastCalledWith(['task-b']);
    });
  });
});
