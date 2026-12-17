import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import TaskViewSettings from '@/features/tasks/TaskViewSettings.vue';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const failedTasksCount = ref(0);
const repaired = vi.fn();
const repairDecision = vi.fn();
// Keeps the composable's contract: repair only runs once the confirmation dialog says yes.
vi.mock('@/features/tasks/composables/useTaskRepair', () => ({
  useTaskRepair: ({ requestRepairConfirm }: { requestRepairConfirm: () => Promise<boolean> }) => ({
    failedTasksCount,
    repairFailedTasks: async () => {
      const confirmed = await requestRepairConfirm();
      repairDecision(confirmed);
      if (confirmed) repaired();
    },
  }),
}));
vi.mock('@/features/tasks/composables/useTaskDisplaySettings', () => ({
  useTaskDisplaySettings: () => ({
    groups: ref([
      { key: 'cards', title: 'Cards', settings: [] },
      { key: 'status_tabs', title: 'Status tabs', settings: [] },
      { key: 'behavior', title: 'Behavior', settings: [] },
    ]),
  }),
}));
const mountSettings = (section: 'display' | 'preferences' = 'preferences') =>
  mount(TaskViewSettings, {
    props: { section },
    global: {
      stubs: {
        UButton: {
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot /></button>',
        },
        UIcon: true,
        UModal: {
          name: 'RepairModalStub',
          props: ['open'],
          emits: ['update:open'],
          template: '<div v-if="open" data-testid="repair-confirm"><slot name="content" /></div>',
        },
      },
    },
  });
describe('TaskViewSettings', () => {
  beforeEach(() => {
    failedTasksCount.value = 0;
    repaired.mockClear();
    repairDecision.mockClear();
  });
  it('separates card display from status and behavior preferences', () => {
    const headings = (section: 'display' | 'preferences') =>
      mountSettings(section)
        .findAll('h3')
        .map((heading) => heading.text());
    expect(headings('display')).toEqual(['Cards']);
    expect(headings('preferences')).toEqual(['Status tabs', 'Behavior']);
  });
  it('offers failed-task repair under Behavior only when failed tasks exist', async () => {
    const wrapper = mountSettings();
    expect(wrapper.find('[data-testid="task-settings-repair"]').exists()).toBe(false);
    failedTasksCount.value = 2;
    await wrapper.vm.$nextTick();
    const repair = wrapper.get('[data-testid="task-setting-group-behavior"]');
    await repair.get('[data-testid="task-settings-repair"] button').trigger('click');
    expect(wrapper.find('[data-testid="repair-confirm"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="task-settings-repair"]')).toHaveLength(1);
  });
  it('resolves a dismissed Nuxt UI modal as cancellation and allows retrying', async () => {
    failedTasksCount.value = 2;
    const wrapper = mountSettings();
    const repairButton = wrapper.get('[data-testid="task-settings-repair"] button');
    await repairButton.trigger('click');
    wrapper.getComponent({ name: 'RepairModalStub' }).vm.$emit('update:open', false);
    await flushPromises();
    expect(repairDecision).toHaveBeenCalledExactlyOnceWith(false);
    expect(repaired).not.toHaveBeenCalled();
    await repairButton.trigger('click');
    expect(wrapper.find('[data-testid="repair-confirm"]').exists()).toBe(true);
    const buttons = wrapper.get('[data-testid="repair-confirm"]').findAll('button');
    await buttons[1]!.trigger('click');
    await flushPromises();
    expect(repaired).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it.each([
    ['repairs after confirming', 1, 1],
    ['leaves tasks alone after cancelling', 0, 0],
  ])('%s', async (_name, buttonIndex, expectedRepairs) => {
    failedTasksCount.value = 2;
    const wrapper = mountSettings();
    await wrapper.get('[data-testid="task-settings-repair"] button').trigger('click');
    const buttons = wrapper.get('[data-testid="repair-confirm"]').findAll('button');
    await buttons[buttonIndex]!.trigger('click');
    await flushPromises();
    expect(repaired).toHaveBeenCalledTimes(expectedRepairs);
    expect(wrapper.find('[data-testid="repair-confirm"]').exists()).toBe(false);
  });
});
