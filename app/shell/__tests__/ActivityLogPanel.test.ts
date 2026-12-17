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
  it('badges API and manual entries and shows manual details only when present', () => {
    const manualEntries = [
      { id: 'manual-detail', timestamp: 3_000, source: 'manual', title: 'Done A', details: 'Why' },
      { id: 'manual-plain', timestamp: 4_000, source: 'manual', title: 'Done B' },
    ];
    entries.push(...(manualEntries as unknown as typeof entries));
    try {
      const wrapper = mount(ActivityLogPanel, {
        global: {
          stubs: {
            UButton: true,
            UIcon: true,
            UBadge: { props: ['color'], template: '<b :data-color="color"><slot /></b>' },
          },
        },
      });
      const badges = wrapper
        .findAll('b')
        .map((badge) => [badge.attributes('data-color'), badge.text()]);
      expect(badges).toEqual([
        ['info', 'activity_log.badge_api'],
        ['info', 'activity_log.badge_api'],
        ['primary', 'common.manual'],
        ['primary', 'common.manual'],
      ]);
      const manualTitles = wrapper.findAll('p.font-medium').map((title) => title.text());
      expect(manualTitles).toEqual(['Done A', 'Done B']);
      expect(wrapper.findAll('p.leading-snug').map((details) => details.text())).toEqual(['Why']);
    } finally {
      entries.splice(2);
    }
  });
});
