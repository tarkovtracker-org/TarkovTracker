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
    derivation: { type: 'distinctTaskCompletions', taskIds: ['choice'] },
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
          counter: { ...pool.derivation, taskIds: ['choice'] },
          taskPool: { ...pool, derivation: { ...pool.derivation, taskIds: ['choice'] } },
        },
      ],
    },
    { id: 'catalog', name: 'Catalog task', trader, traderTaskGroup: 1, kappaRequired: true },
    { id: 'choice', name: 'Optional contributor', trader, traderTaskGroup: 1 },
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
  it('keeps verified thresholds and optional contributors separate from required completions', () => {
    const wrapper = mount(KappaPathView, {
      global: {
        stubs: {
          KappaCollectorGates: true,
          UIcon: true,
          NuxtLink: { template: '<a><slot /></a>' },
        },
      },
    });
    const pool = wrapper.get('[data-testid="kappa-pool"]');
    const group = wrapper.get('[data-testid="kappa-group-ll1"]');
    expect(pool.text()).toContain('task_count_at_least');
    expect(pool.text()).toContain('"trader":"Skier","level":1');
    expect(pool.text()).toContain('1/3');
    expect(pool.text()).toContain('Optional contributor');
    expect(group.text()).not.toContain('Optional contributor');
    expect(group.text()).toContain('kappa_prerequisite_count:{"completed":0,"total":1}');
    expect(group.text()).toContain('page.tasks.graph.kappa_catalog_tag');
    expect(wrapper.text()).not.toContain('Wrong faction');
  });
});
