// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import KappaCollectorGates from '@/features/tasks/KappaCollectorGates.vue';
import TaskRequirementDetail from '@/features/tasks/TaskRequirementDetail.vue';
import type { TaskRequirementRow } from '@/features/tasks/composables/useTaskRequirements';
vi.mock('@/features/tasks/composables/useTaskRequirements', () => ({
  useTaskRequirements: () => ({
    summary: ref<TaskRequirementRow[]>([
      { kind: 'player_level', met: true, label: 'Player level 42', progress: 'You: 43' },
      {
        kind: 'task',
        met: false,
        label: 'Sew It Good – Part 2',
        to: '/tasks?task=sew',
        hint: 'Your recorded task status conflicts.',
        detail: 'Complete the quest; accepting it does not count.',
      },
      { kind: 'task_pool', met: false, label: 'Shown in unlock thresholds' },
    ]),
    groupTraderRows: (rows: TaskRequirementRow[]) => rows,
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
describe('Kappa Collector gates', () => {
  it('renders linked and plain gates with their status, progress, and explanations', async () => {
    const wrapper = mount(KappaCollectorGates, {
      props: { task: { id: 'collector', name: 'Collector' }, complete: false },
      global: {
        stubs: {
          NuxtLink: {
            props: ['to'],
            template: `<a :href="typeof to === 'string' ? to : to.path + '?task=' + to.query.task"><slot /></a>`,
          },
          UIcon: true,
          TaskRequirementDetail: true,
        },
      },
    });
    expect(wrapper.get('div a').attributes('href')).toBe('/tasks?task=collector');
    expect(wrapper.get('li:first-child .sr-only').text()).toBe('page.tasks.graph.kappa_gate_met:');
    expect(wrapper.get('li:first-child').text()).toContain('Player level 42· You: 43');
    const task = wrapper.get('li:nth-child(2)');
    expect(task.get('.sr-only').text()).toBe('page.tasks.graph.kappa_gate_not_met:');
    expect(task.get('a').attributes('href')).toBe('/tasks?task=sew');
    expect(task.text()).toContain('Your recorded task status conflicts.');
    expect(wrapper.getComponent(TaskRequirementDetail).props('text')).toBe(
      'Complete the quest; accepting it does not count.'
    );
    expect(wrapper.text()).not.toContain('Shown in unlock thresholds');
    expect(wrapper.text()).not.toContain('common.completed');
    await wrapper.setProps({ complete: true });
    expect(wrapper.text()).toContain('common.completed');
  });
});
