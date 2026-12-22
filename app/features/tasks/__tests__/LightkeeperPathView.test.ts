// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import LightkeeperPathView from '@/features/tasks/LightkeeperPathView.vue';
import { TASK_ID_REGISTRY } from '@/utils/constants';
const goal = TASK_ID_REGISTRY.GETTING_ACQUAINTED;
const mode = ref('pvp');
const complete = ref(false);
const hydrated = ref(false);
const trader = { id: 'lk', normalizedName: 'lightkeeper' };
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/composables/useTaskBlockerText', () => ({
  useTaskBlockerText: () => () => 'Talk to Mechanic',
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    tasksCoreGameMode: 'pvp',
    get tasksRewardsHydrated() {
      return hydrated.value;
    },
    traders: [trader],
    editions: [],
    tasks: [
      { id: goal, name: 'Getting Acquainted', taskRequirements: [{ task: { id: 'missing' } }] },
      { id: 'reward', name: 'Reward route', finishRewards: { traderUnlock: trader } },
    ],
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    taskEvaluations: { [goal]: { self: { available: false, blockers: [{ type: 'dialogue' }] } } },
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => mode.value,
    getPMCFaction: () => 'USEC',
    getGameEdition: () => 1,
    getPrestigeLevel: () => 0,
    getCurrentProgressData: () => ({ taskCompletions: { [goal]: { complete: complete.value } } }),
  }),
}));
it('shows known personal blockers, preserves uncertainty after completion and drops stale mode data', async () => {
  const wrapper = mount(LightkeeperPathView, {
    global: {
      stubs: { NuxtLink: { props: ['to'], template: '<a :href="to.query.task"><slot /></a>' } },
    },
  });
  expect(wrapper.get('a').attributes('href')).toBe(goal);
  expect(wrapper.text()).toContain('Talk to Mechanic');
  expect(wrapper.findAll('a')).toHaveLength(1);
  hydrated.value = true;
  await nextTick();
  expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual([goal, 'reward']);
  expect(wrapper.text()).toContain('page.tasks.graph.lightkeeper_reward');
  complete.value = true;
  await nextTick();
  expect(wrapper.text()).toContain('common.completed');
  expect(wrapper.text()).toContain('page.tasks.graph.kappa_incomplete_data');
  expect(wrapper.text()).toContain('page.tasks.graph.lightkeeper_configured');
  mode.value = 'pve';
  await nextTick();
  expect(wrapper.find('a').exists()).toBe(false);
  expect(wrapper.text()).toContain('page.tasks.graph.lightkeeper_missing');
});
