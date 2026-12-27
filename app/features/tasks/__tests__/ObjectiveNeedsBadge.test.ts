// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ObjectiveNeedsBadge from '@/features/tasks/ObjectiveNeedsBadge.vue';
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params: { names: string }) => `${key}: ${params.names}`,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    getPinnedTaskIds: ['pinned-task'],
    getMapMarkerColors: {
      SELF_OBJECTIVE: '#111111',
      PINNED_OBJECTIVE: '#222222',
      TEAM_OBJECTIVE: '#333333',
    },
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({ getDisplayName: (id: string) => `Name ${id}` }),
}));
const mountBadge = (taskId: string, userIds: string[]) =>
  mount(ObjectiveNeedsBadge, {
    props: { taskId, userIds },
    global: {
      stubs: {
        AppTooltip: { template: '<div><slot /></div>' },
        UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
      },
    },
  });
describe('ObjectiveNeedsBadge', () => {
  it.each([
    ['your own objective', 'task', ['self'], '#111111'],
    ['one you share with a teammate', 'task', ['self', 'mate'], '#111111'],
    ['one only a teammate needs', 'task', ['mate'], '#333333'],
    ['a pinned task', 'pinned-task', ['mate'], '#222222'],
  ])('colors %s like its map marker', (_case, taskId, userIds, color) => {
    expect(mountBadge(taskId, userIds).get('i').attributes('style')).toContain(color);
  });
  it('keeps its clicks from reaching the row, which would change progress', async () => {
    const badge = mountBadge('task', ['mate']);
    const onRowClick = vi.fn();
    badge.element.addEventListener('click', onRowClick);
    await badge.get('[role="img"]').trigger('click');
    expect(onRowClick).not.toHaveBeenCalled();
  });
  it('names who needs it and counts only when several do', () => {
    const one = mountBadge('task', ['mate']);
    expect(one.get('[role="img"]').attributes('aria-label')).toBe(
      'page.tasks.questcard.needed_by: Name mate'
    );
    // The names are only in the tooltip, so the keyboard has to reach it.
    expect(one.get('[role="img"]').attributes('tabindex')).toBe('0');
    expect(one.text()).toBe('');
    expect(one.get('i').attributes('data-icon')).toBe('i-mdi-account');
    const both = mountBadge('task', ['self', 'mate']);
    expect(both.text()).toBe('2');
    expect(both.get('i').attributes('data-icon')).toBe('i-mdi-account-multiple');
  });
});
