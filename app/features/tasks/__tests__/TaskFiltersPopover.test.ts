import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import TaskFiltersPopover from '@/features/tasks/TaskFiltersPopover.vue';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@/features/tasks/TaskViewSettings.vue', () => ({
  __esModule: true,
  default: { props: ['section'], template: '<output>{{ section }}</output>' },
}));
const hasSavedFilters = ref(false);
const resetAll = vi.fn();
vi.mock('@/features/tasks/composables/useTaskContentFilters', () => ({
  useTaskContentFilters: () => ({
    activeCount: computed(() => 0),
    hasSavedFilters,
    hasTeammates: computed(() => false),
    hideCompletedMapObjectives: ref(false),
    isMapsView: computed(() => false),
    isTypeLocked: () => false,
    isTypeSelected: () => true,
    onlyTasksWithRequiredKeys: ref(false),
    resetAll,
    sharedByAllOnly: ref(false),
    showGlobalTasks: ref(true),
    toggleType: vi.fn(),
  }),
}));
const mountPopover = async (props: { traderOptions?: { id: string; name: string }[] } = {}) => {
  const wrapper = mount(TaskFiltersPopover, {
    props: {
      ...props,
      'onUpdate:traderIds': (traderIds: string[]) => wrapper.setProps({ traderIds }),
    },
    global: {
      stubs: {
        UButton: {
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot /></button>',
        },
        UIcon: true,
        USwitch: true,
        UPopover: {
          props: ['open'],
          emits: ['update:open'],
          template: `<div><div @click="$emit('update:open', !open)"><slot /></div><slot v-if="open" name="content" /></div>`,
        },
      },
    },
  });
  expect(wrapper.find('[data-testid="task-filters-panel"]').exists()).toBe(false);
  await wrapper.get('[data-testid="task-filters-button"]').trigger('click');
  return wrapper;
};
describe('TaskFiltersPopover', () => {
  beforeEach(() => {
    hasSavedFilters.value = false;
    resetAll.mockClear();
  });
  it('opens on Filters and shows only the selected settings section', async () => {
    const wrapper = await mountPopover();
    const panel = wrapper.get('[data-testid="task-filters-panel"]');
    const tabs = panel.findAll('[role="tab"]');
    expect(tabs.map((tab) => tab.text())).toEqual([
      'filter_menu.button',
      'page.tasks.settings.display',
      'common.preferences',
    ]);
    expect(panel.find('[data-testid="task-filters-reset"]').exists()).toBe(true);
    for (const [index, section] of [
      [1, 'display'],
      [2, 'preferences'],
    ] as const) {
      await tabs[index]!.trigger('mousedown', { button: 0 });
      await flushPromises();
      expect(panel.get('output').text()).toBe(section);
      expect(panel.find('[data-testid="task-filters-reset"]').exists()).toBe(false);
    }
  });
  it('resets a list selection even when its controls are hidden on another view', async () => {
    const wrapper = await mountPopover();
    await wrapper.setProps({ traderIds: ['one'] });
    await wrapper.get('[data-testid="task-filters-reset"]').trigger('click');
    expect(wrapper.emitted('update:traderIds')?.at(-1)).toEqual([[]]);
  });
  it('selects multiple traders and clears them with Reset', async () => {
    const wrapper = await mountPopover({
      traderOptions: [
        { id: 'one', name: 'One' },
        { id: 'two', name: 'Two' },
      ],
    });
    const one = wrapper.get<HTMLInputElement>('input[data-testid="task-trader-one"]');
    const two = wrapper.get<HTMLInputElement>('input[data-testid="task-trader-two"]');
    await one.setValue(true);
    await two.setValue(true);
    expect(wrapper.emitted('update:traderIds')).toEqual([[['one']], [['one', 'two']]]);
    await wrapper.get('[data-testid="task-filters-reset"]').trigger('click');
    expect(wrapper.emitted('update:traderIds')?.at(-1)).toEqual([[]]);
    expect(one.element.checked).toBe(false);
    expect(two.element.checked).toBe(false);
  });
  it('resets saved filters even when none is active in the current view', async () => {
    const wrapper = await mountPopover();
    const reset = () => wrapper.get('[data-testid="task-filters-reset"]');
    expect(reset().attributes('disabled')).toBeDefined();
    hasSavedFilters.value = true;
    await wrapper.vm.$nextTick();
    expect(reset().attributes('disabled')).toBeUndefined();
    await reset().trigger('click');
    expect(resetAll).toHaveBeenCalledTimes(1);
  });
});
