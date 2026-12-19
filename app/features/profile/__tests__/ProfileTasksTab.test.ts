import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ProfileTaskRow from '@/features/profile/ProfileTaskRow.vue';
import ProfileTasksTab from '@/features/profile/ProfileTasksTab.vue';
import type { Task } from '@/types/tarkov';
const messages: Record<string, string> = {
  'common.available': 'Available',
  'common.completed': 'Completed',
  'common.locked': 'Locked',
};
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => messages[key] ?? key }),
}));
const tasks: Task[] = [
  { id: 'available', name: 'Alpha' },
  { id: 'locked', name: 'Beta' },
  { id: 'completed', name: 'Gamma' },
];
const stubs = {
  UAlert: { props: ['title'], template: '<u-alert-stub>{{ title }}</u-alert-stub>' },
  UBadge: { template: '<span><slot /></span>' },
  UButton: { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  UIcon: true,
  UInput: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
};
describe('ProfileTasksTab', () => {
  it('renders title-cased common section labels', () => {
    const wrapper = mount(ProfileTasksTab, {
      props: {
        countedTasks: tasks,
        isTaskSuccessful: (id: string) => id === 'completed',
        isTaskFailed: () => false,
        isTaskLocked: (id: string) => id === 'locked',
        objectiveCompletions: {},
      },
      global: {
        stubs: {
          UAlert: true,
          UBadge: { template: '<span><slot /></span>' },
          UIcon: true,
        },
      },
    });
    expect(wrapper.text()).toContain('Available');
    expect(wrapper.text()).toContain('Locked');
    expect(wrapper.text()).toContain('Completed');
    expect(wrapper.text()).not.toContain('common.completed');
  });
  it('groups failed with completed tasks and gives each row its status', () => {
    const wrapper = mount(ProfileTasksTab, {
      props: {
        countedTasks: [
          ...tasks,
          { id: 'failed', name: 'Delta' },
          { id: 'conflicted', name: 'Epsilon' },
        ],
        isTaskSuccessful: (id: string) => ['completed', 'conflicted'].includes(id),
        isTaskFailed: (id: string) => ['failed', 'conflicted'].includes(id),
        isTaskLocked: (id: string) => id === 'locked',
        objectiveCompletions: {},
      },
      global: { stubs },
    });
    const rows = wrapper.findAllComponents(ProfileTaskRow).map((row) => ({
      id: row.props('task').id,
      icon: row.props('status').icon,
      dimmed: row.props('dimmed'),
      last: row.props('last'),
    }));
    expect(rows).toEqual([
      { id: 'available', icon: 'i-mdi-circle-outline', dimmed: false, last: true },
      { id: 'locked', icon: 'i-mdi-lock', dimmed: false, last: true },
      { id: 'completed', icon: 'i-mdi-check-circle', dimmed: true, last: false },
      { id: 'failed', icon: 'i-mdi-close-circle', dimmed: false, last: false },
      { id: 'conflicted', icon: 'i-mdi-close-circle', dimmed: true, last: true },
    ]);
    expect(wrapper.findAll('button.mb-2').map((header) => header.text())).toEqual([
      'Available1',
      'Locked1',
      'Completed3',
    ]);
  });
  it('collapses a section and expands a task row', async () => {
    const wrapper = mount(ProfileTasksTab, {
      props: {
        countedTasks: tasks,
        isTaskSuccessful: () => false,
        isTaskFailed: () => false,
        isTaskLocked: () => false,
        objectiveCompletions: { objective: { complete: true } },
      },
      global: { stubs },
    });
    const header = wrapper.get('button.mb-2');
    const chevron = () => header.get('u-icon-stub[name="i-mdi-chevron-down"]');
    await header.trigger('click');
    expect(wrapper.findAllComponents(ProfileTaskRow)).toHaveLength(0);
    expect(chevron().classes()).toContain('-rotate-90');
    await header.trigger('click');
    expect(chevron().classes()).not.toContain('-rotate-90');
    const row = wrapper.findAllComponents(ProfileTaskRow)[1]!;
    expect(row.props('objectiveCompletions')).toEqual({ objective: { complete: true } });
    row.vm.$emit('toggle', 'locked');
    await wrapper.vm.$nextTick();
    expect(wrapper.findAllComponents(ProfileTaskRow).map((item) => item.props('expanded'))).toEqual(
      [false, true, false]
    );
  });
  it('renders no header for an empty section and an alert without tasks', async () => {
    const wrapper = mount(ProfileTasksTab, {
      props: {
        countedTasks: tasks,
        isTaskSuccessful: () => false,
        isTaskFailed: () => false,
        isTaskLocked: () => false,
        objectiveCompletions: {},
      },
      global: { stubs },
    });
    expect(wrapper.findAll('button.mb-2').map((header) => header.text())).toEqual(['Available3']);
    expect(wrapper.find('u-alert-stub').exists()).toBe(false);
    await wrapper.setProps({ countedTasks: [] });
    expect(wrapper.find('u-alert-stub').exists()).toBe(true);
    expect(wrapper.find('button').exists()).toBe(false);
  });
  it('updates aria-expanded on section toggle and shows empty-filter alert when no tasks match', async () => {
    const wrapper = mount(ProfileTasksTab, {
      props: {
        countedTasks: tasks,
        isTaskSuccessful: (id: string) => id === 'completed',
        isTaskFailed: () => false,
        isTaskLocked: (id: string) => id === 'locked',
        objectiveCompletions: {},
      },
      global: { stubs },
    });
    const header = wrapper.get('button.mb-2');
    expect(header.attributes('aria-expanded')).toBe('true');
    await header.trigger('click');
    expect(header.attributes('aria-expanded')).toBe('false');
    await wrapper.get('input').setValue('zzzz-no-match');
    expect(wrapper.find('u-alert-stub').text()).toBe('page.profile.tasks_filter_empty');
  });
});
