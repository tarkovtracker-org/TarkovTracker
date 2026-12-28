import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import TaskLoadingState from '@/features/tasks/TaskLoadingState.vue';
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
describe('TaskLoadingState', () => {
  it('announces loading once and hides the placeholder skeletons', () => {
    const wrapper = mount(TaskLoadingState, {
      global: {
        stubs: {
          UIcon: true,
          USkeleton: { template: '<div role="alert" aria-label="loading" />' },
        },
      },
    });
    const skeletons = wrapper.findAll('[role="alert"]');
    expect(skeletons.length).toBeGreaterThan(0);
    expect(skeletons.every((skeleton) => skeleton.element.closest('[aria-hidden="true"]'))).toBe(
      true
    );
    const statuses = wrapper.findAll('[role="status"]');
    expect(statuses).toHaveLength(1);
    expect(statuses[0]!.element.closest('[aria-hidden="true"]')).toBeNull();
    expect(statuses[0]!.text()).toBe('page.tasks.loading');
  });
});
