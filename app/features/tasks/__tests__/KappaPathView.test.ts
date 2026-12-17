// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import KappaPathView from '@/features/tasks/KappaPathView.vue';
import type { Task } from '@/types/tarkov';
const { tasks } = vi.hoisted(() => {
  const trader = { id: 'skier', name: 'Skier' };
  const pool = {
    traderId: trader.id,
    loyaltyLevel: 1,
    verification: 'verified',
    coverage: 'complete',
    derivation: {
      type: 'distinctTaskCompletions',
      taskIds: ['choice', 'locked-choice', 'ready-choice', 'hidden-choice'],
    },
  } as const;
  const tasks: Task[] = [
    {
      id: '5c51aac186f77432ea65c552',
      name: 'Collector',
      taskRequirements: [{ task: { id: 'needed' }, status: ['complete'] }],
    },
    {
      id: 'needed',
      name: 'Chemical Part 1',
      trader,
      traderTaskGroup: 1,
      otherRequirements: [
        {
          id: 'progress',
          type: 'globalVariable',
          variableId: 'skier_counter',
          compareMethod: '>=',
          value: 3,
          counter: { ...pool.derivation, taskIds: [...pool.derivation.taskIds] },
          taskPool: {
            ...pool,
            derivation: { ...pool.derivation, taskIds: [...pool.derivation.taskIds] },
          },
        },
        {
          id: 'unverified',
          type: 'globalVariable',
          variableId: 'skier_unverified_counter',
          compareMethod: '>=',
          value: 2,
          counter: { ...pool.derivation, taskIds: ['unverified-choice'] },
          taskPool: {
            ...pool,
            verification: 'unresolved',
            coverage: 'partial',
            derivation: { ...pool.derivation, taskIds: ['unverified-choice'] },
          },
        },
      ],
    },
    { id: 'catalog', name: 'Catalog task', trader, traderTaskGroup: 1, kappaRequired: true },
    { id: 'choice', name: 'Optional contributor', trader, traderTaskGroup: 1 },
    { id: 'locked-choice', name: 'Locked contributor' },
    { id: 'ready-choice', name: 'Available contributor' },
    { id: 'hidden-choice', name: 'Unavailable contributor' },
    { id: 'unverified-choice', name: 'Unverified contributor' },
    { id: 'unassigned', name: 'Unassigned task', traderTaskGroup: 1, kappaRequired: true },
    { id: 'other-faction', name: 'Wrong faction', factionName: 'BEAR', kappaRequired: true },
  ];
  return { tasks };
});
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    tasks,
    traders: [{ id: 'skier', name: 'Skier' }],
    editions: [],
    prestigeTaskMap: new Map(),
    getTaskById: (id: string) => tasks.find((task) => task.id === id),
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    taskEvaluations: { 'ready-choice': { self: { available: true } } },
    invalidTasks: { 'hidden-choice': { self: true } },
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getGameEdition: () => undefined,
    getPrestigeLevel: () => 0,
    getCurrentProgressData: () => ({
      pmcFaction: 'USEC',
      taskCompletions: { choice: { complete: true } },
    }),
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}:${JSON.stringify(values)}` : key,
  }),
}));
describe('Kappa Path', () => {
  const mountPath = () =>
    mount(KappaPathView, {
      global: {
        stubs: {
          KappaCollectorGates: true,
          UIcon: true,
          NuxtLink: { template: '<a><slot /></a>' },
        },
      },
    });
  const verifiedPool = (wrapper: ReturnType<typeof mountPath>) =>
    wrapper.findAll('[data-testid="kappa-pool"]').find((gate) => gate.text().includes('1/3'))!;
  it('keeps verified thresholds and optional contributors separate from required completions', () => {
    const wrapper = mountPath();
    const pool = verifiedPool(wrapper);
    const group = wrapper.get('[data-testid="kappa-group-ll1"]');
    expect(pool.text()).toContain('task_count_at_least');
    expect(pool.text()).toContain('"trader":"Skier","level":1');
    expect(pool.text()).toContain('1/3');
    expect(pool.text()).toContain('Optional contributor');
    expect(group.text()).not.toContain('Optional contributor');
    expect(group.text()).toContain('kappa_prerequisite_count:{"completed":0,"total":1}');
    expect(group.text()).toContain('page.tasks.graph.kappa_catalog_tag');
    expect(group.text()).toContain('page.tasks.graph.kappa_unknown_trader');
    expect(wrapper.text()).not.toContain('Wrong faction');
  });
  it('orders contributors by real availability and shows completed status visually and to assistive tech', () => {
    const contributors = verifiedPool(mountPath()).findAll(
      '[data-testid="kappa-pool-contributors"] a'
    );
    expect(contributors.map((link) => link.text().split(' (')[0])).toEqual([
      'Available contributor',
      'Locked contributor',
      'Optional contributor',
      'Unavailable contributor',
    ]);
    const complete = contributors[2]!;
    expect(complete.get('.sr-only').text()).toBe('(common.completed)');
    expect(complete.get('u-icon-stub').attributes('name')).toBe('i-mdi-check-circle-outline');
    expect(complete.get('u-icon-stub').attributes('aria-hidden')).toBe('true');
    expect(contributors[0]!.find('u-icon-stub').exists()).toBe(false);
  });
  it('shows an unverified gate without inventing contributors or a tracked count', () => {
    const pool = mountPath()
      .findAll('[data-testid="kappa-pool"]')
      .find((gate) => gate.text().includes('page.tasks.graph.kappa_pool_unverified'))!;
    expect(pool.text()).toContain('page.tasks.requirements.pool_unverified');
    expect(pool.text()).not.toContain('Unverified contributor');
    expect(pool.text()).not.toContain('page.tasks.requirements.pool_tracked');
  });
});
