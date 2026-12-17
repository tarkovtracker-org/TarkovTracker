import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ProfileTaskRow from '@/features/profile/ProfileTaskRow.vue';
import type { Task } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
const task: Task = {
  id: 'debut',
  name: 'Debut',
  trader: { id: 'prapor', name: 'Prapor' },
  minPlayerLevel: 15,
  kappaRequired: true,
  lightkeeperRequired: true,
  objectives: [
    { id: 'kill', description: 'Kill Scavs', count: 5 },
    { id: 'single', count: 1 },
    { id: 'find', description: 'Find items', count: 2 },
    { id: 'untracked', description: 'Hand over', count: 4 },
  ],
};
const mountRow = (props: Partial<InstanceType<typeof ProfileTaskRow>['$props']> = {}) =>
  mount(ProfileTaskRow, {
    props: {
      task,
      status: { icon: 'i-mdi-lock', color: 'text-locked-400' },
      dimmed: false,
      last: false,
      expanded: false,
      objectiveCompletions: {},
      ...props,
    },
    global: {
      stubs: {
        UBadge: { template: '<span class="badge"><slot /></span>' },
        UIcon: true,
      },
    },
  });
describe('ProfileTaskRow', () => {
  it('summarizes the task with its status and requirement markers', () => {
    const wrapper = mountRow();
    const [statusIcon] = wrapper.findAll('u-icon-stub');
    expect(statusIcon?.attributes()).toMatchObject({
      name: 'i-mdi-lock',
      class: expect.stringContaining('text-locked-400'),
    });
    expect(wrapper.text()).toContain('Debut');
    expect(wrapper.text()).toContain('Prapor');
    expect(wrapper.get('.badge').text()).toBe('page.profile.level_prefix15');
    expect(wrapper.find('u-icon-stub[name="i-mdi-trophy"]').exists()).toBe(true);
    expect(wrapper.find('u-icon-stub[name="i-mdi-lighthouse"]').exists()).toBe(true);
  });
  it('falls back for an unnamed task and hides absent markers', () => {
    const wrapper = mountRow({
      task: { id: 'plain', name: '', trader: { id: 'x', name: '' }, minPlayerLevel: 1 },
    });
    expect(wrapper.get('span.truncate').text()).toBe('Task');
    expect(wrapper.find('span.sm\\:inline').exists()).toBe(false);
    expect(wrapper.find('.badge').exists()).toBe(false);
    expect(wrapper.find('u-icon-stub[name="i-mdi-trophy"]').exists()).toBe(false);
    expect(wrapper.find('u-icon-stub[name="i-mdi-lighthouse"]').exists()).toBe(false);
  });
  it('borders collapsed rows above the last one and dims completed tasks', () => {
    expect(mountRow().get('button').classes()).toEqual(
      expect.arrayContaining(['border-line-subtle', 'border-b'])
    );
    expect(mountRow({ last: true }).get('button').classes()).not.toContain('border-b');
    const expanded = mountRow({ expanded: true, dimmed: true });
    expect(expanded.get('button').classes()).not.toContain('border-b');
    expect(expanded.get('button').classes()).toContain('opacity-50');
    expect(expanded.get('u-icon-stub[name="i-mdi-chevron-down"]').classes()).toContain(
      'rotate-180'
    );
    expect(mountRow().get('u-icon-stub[name="i-mdi-chevron-down"]').classes()).not.toContain(
      'rotate-180'
    );
  });
  it('asks the tab to toggle the row', async () => {
    const wrapper = mountRow();
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('toggle')).toEqual([['debut']]);
  });
  it('lists objectives with completion state and multi-count progress when expanded', () => {
    expect(mountRow().find('.space-y-1').exists()).toBe(false);
    const wrapper = mountRow({
      expanded: true,
      objectiveCompletions: {
        kill: { count: 3 },
        find: { complete: true, count: 2 },
      },
    });
    const rows = wrapper.findAll('.space-y-1 > div');
    expect(rows.map((row) => row.text())).toEqual([
      'Kill Scavs3/5',
      'Objective',
      'Find items2/2',
      'Hand over0/4',
    ]);
    expect(rows.map((row) => row.get('u-icon-stub').attributes('name'))).toEqual([
      'i-mdi-circle-outline',
      'i-mdi-circle-outline',
      'i-mdi-check-circle',
      'i-mdi-circle-outline',
    ]);
    expect(rows[2]!.get('u-icon-stub').classes()).toContain('text-success-400');
    expect(rows[0]!.get('u-icon-stub').classes()).toContain('text-surface-500');
    expect(wrapper.get('.pb-3').classes()).not.toContain('border-b-0');
  });
  it('explains a task without objectives and drops the last border', () => {
    const wrapper = mountRow({
      expanded: true,
      last: true,
      task: { id: 'empty', name: 'Empty', objectives: [] },
    });
    expect(wrapper.get('.pb-3').classes()).toContain('border-b-0');
    expect(wrapper.get('.pb-3').text()).toBe('page.profile.no_objectives');
  });
});
