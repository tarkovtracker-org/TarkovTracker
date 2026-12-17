import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TaskCardHeader from '@/features/tasks/TaskCardHeader.vue';
import type { Task } from '@/types/tarkov';
const routeState = { path: '/tasks' };
mockNuxtImport('useRoute', () => () => routeState);
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, _values?: unknown, fallback?: string) => fallback ?? key,
  }),
}));
vi.mock('@/composables/useWikiLink', () => ({
  useWikiLink: () => ({
    toWikiUrl: (url: string | null | undefined) => (url?.startsWith('https://') ? url : undefined),
  }),
}));
const titleTooltip = (task: Task) => {
  const wrapper = mount(TaskCardHeader, {
    props: { task },
    global: {
      stubs: {
        AppTooltip: {
          props: ['text'],
          template: '<div data-testid="tooltip" :data-text="text"><slot /></div>',
        },
        NuxtImg: true,
        RouterLink: { template: '<a><slot /></a>' },
        UIcon: true,
      },
    },
  });
  const text = wrapper.findAll('[data-testid="tooltip"]')[0]?.attributes('data-text');
  wrapper.unmount();
  return text;
};
const wikiTask = { id: 'task-1', name: 'Debut', wikiLink: 'https://wiki.example/Debut' };
describe('TaskCardHeader title tooltip', () => {
  afterEach(() => {
    routeState.path = '/tasks';
  });
  it('offers the wiki page on task routes when the task has a wiki link', () => {
    expect(titleTooltip(wikiTask)).toBe('View Debut on Wiki');
  });
  it('shows the plain task name away from the task routes', () => {
    routeState.path = '/neededitems';
    expect(titleTooltip(wikiTask)).toBe('Debut');
  });
  it('shows the plain task name when the wiki link is untrusted', () => {
    expect(titleTooltip({ ...wikiTask, wikiLink: 'javascript:alert(1)' })).toBe('Debut');
  });
  it('falls back to an empty name in both variants', () => {
    expect(titleTooltip({ id: 'task-1', wikiLink: wikiTask.wikiLink })).toBe('View  on Wiki');
    routeState.path = '/neededitems';
    expect(titleTooltip({ id: 'task-1' })).toBe('');
  });
});
