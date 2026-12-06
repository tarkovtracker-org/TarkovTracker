import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ActivityLogPanel from '@/shell/ActivityLogPanel.vue';
const entries = [
  {
    id: 'partial',
    timestamp: 1_000,
    source: 'api',
    type: 'system',
    action: 'sync',
    title: 'activity_log.api_synced',
    metadata: {
      id: 'partial',
      at: 1_000,
      source: 'api',
      taskCount: 30,
      tasks: [{ id: 'task-a', state: 'completed' }],
    },
  },
  {
    id: 'full',
    timestamp: 2_000,
    source: 'api',
    type: 'system',
    action: 'sync',
    title: 'activity_log.api_synced',
    metadata: {
      id: 'full',
      at: 2_000,
      source: 'api',
      tasks: ['task-b', 'task-c', 'task-d', 'task-e'].map((id) => ({ id, state: 'completed' })),
    },
  },
];
vi.mock('@/stores/useActivityLogStore', () => ({
  useActivityLogStore: () => ({ allEntries: entries, hasUnread: false }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ getTaskById: () => undefined }),
}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown> | string) =>
    typeof params === 'object' ? `${key}:${JSON.stringify(params)}` : key,
  locale: { value: 'en' },
}));
describe('ActivityLogPanel', () => {
  it('does not offer a Clear control that leaves API history visible', () => {
    const wrapper = mount(ActivityLogPanel, {
      global: {
        stubs: {
          UButton: { template: '<button><slot /></button>' },
          UIcon: true,
          UBadge: true,
        },
      },
    });
    expect(wrapper.text()).toContain('activity_log.api_synced');
    expect(wrapper.findAll('button').map((button) => button.text())).not.toContain(
      'activity_log.clear'
    );
  });
  it('reports missing details separately from tasks that can be expanded', () => {
    const wrapper = mount(ActivityLogPanel, {
      global: { stubs: { UButton: true, UIcon: true, UBadge: true } },
    });
    expect(wrapper.text()).toContain('activity_log.details_unavailable:{"count":29}');
    expect(wrapper.findAll('button[aria-expanded]')).toHaveLength(1);
  });
  it('expands and collapses the remaining recorded tasks', async () => {
    const wrapper = mount(ActivityLogPanel, {
      global: { stubs: { UButton: true, UIcon: true, UBadge: true } },
    });
    const toggle = wrapper.get('button[aria-expanded="false"]');
    expect(toggle.text()).toBe('activity_log.more_count:{"count":1}');
    expect(wrapper.text()).not.toContain('task-e');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(toggle.text()).toBe('activity_log.show_less');
    expect(wrapper.text()).toContain('task-e');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.text()).not.toContain('task-e');
  });
});
