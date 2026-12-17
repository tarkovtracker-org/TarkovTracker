import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TaskCardBadges from '@/features/tasks/TaskCardBadges.vue';
const routeState = { path: '/tasks' };
mockNuxtImport('useRoute', () => () => routeState);
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}:${JSON.stringify(values)}` : key,
  }),
}));
const mountBadges = (props: Partial<InstanceType<typeof TaskCardBadges>['$props']> = {}) =>
  mount(TaskCardBadges, {
    props: {
      task: { id: 'task-1', name: 'Test task' },
      isPinned: false,
      isHidden: false,
      locationTooltip: 'Any map',
      isFailed: false,
      isInvalid: false,
      showRequiredLabels: false,
      progressCompleted: 0,
      progressTotal: 0,
      showProgress: true,
      ...props,
    },
    global: {
      stubs: {
        AppTooltip: { template: '<div><slot /></div>' },
        UBadge: { template: '<span><slot /></span>' },
        UButton: {
          inheritAttrs: false,
          emits: ['click'],
          template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>',
        },
        UIcon: true,
        NuxtLink: {
          props: ['to'],
          template: '<a v-bind="$attrs" :data-to="JSON.stringify(to)"><slot /></a>',
        },
        TaskMapVisibilityToggles: true,
      },
    },
  });
describe('TaskCardBadges', () => {
  it('renders failed and blocked labels from the common namespace', () => {
    expect(mountBadges({ isFailed: true }).text()).toContain('common.failed');
    expect(mountBadges({ isInvalid: true }).text()).toContain('common.blocked');
  });
  it('exposes hide and copy link as inline buttons with no overflow menu', async () => {
    const wrapper = mountBadges();
    const hide = wrapper.get('[data-testid="task-card-hide"]');
    expect(hide.attributes('aria-label')).toBe('page.tasks.questcard.hide_task');
    expect(hide.attributes('aria-pressed')).toBeUndefined();
    expect(hide.attributes('icon')).toBe('i-mdi-eye-outline');
    await hide.trigger('click');
    await wrapper.get('[data-testid="task-card-copy-link"]').trigger('click');
    expect(wrapper.emitted('toggleHide')).toHaveLength(1);
    expect(wrapper.emitted('copyLink')).toHaveLength(1);
    expect(wrapper.find('[aria-label^="common.more"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('labels the hide button as unhide when the task is hidden', () => {
    const hide = mountBadges({ isHidden: true }).get('[data-testid="task-card-hide"]');
    expect(hide.attributes('aria-label')).toBe('page.tasks.questcard.unhide_task');
    expect(hide.attributes('aria-pressed')).toBeUndefined();
    expect(hide.attributes('icon')).toBe('i-mdi-eye-off-outline');
  });
  it('shows header progress only when asked to', () => {
    expect(
      mountBadges({ progressTotal: 3 }).find('[data-testid="task-card-progress"]').exists()
    ).toBe(true);
    expect(
      mountBadges({ progressTotal: 3, showProgress: false })
        .find('[data-testid="task-card-progress"]')
        .exists()
    ).toBe(false);
  });
  it('switches the pin button between pin and unpin', () => {
    const pinButton = (isPinned: boolean) =>
      mountBadges({ isPinned }).get('[data-testid="task-card-icon-actions"] button');
    expect(pinButton(false).attributes()).toMatchObject({
      'aria-label': 'page.tasks.questcard.pin_task',
      color: 'neutral',
      icon: 'i-mdi-pin-outline',
    });
    expect(pinButton(true).attributes()).toMatchObject({
      'aria-label': 'page.tasks.questcard.unpin_task',
      color: 'primary',
      icon: 'i-mdi-pin',
    });
  });
  it('shows kappa, lightkeeper, and edition labels only when required labels are enabled', () => {
    const task = {
      id: 'task-1',
      name: 'Test task',
      kappaRequired: true,
      lightkeeperRequired: true,
    };
    const labels = (showRequiredLabels: boolean) => {
      const wrapper = mountBadges({ task, showRequiredLabels, exclusiveEditionBadge: 'EOD' });
      return {
        icons: wrapper.findAll('u-icon-stub').map((icon) => icon.attributes('name')),
        text: wrapper.text(),
      };
    };
    expect(labels(true).icons).toEqual(
      expect.arrayContaining(['i-mdi-trophy', 'i-mdi-lighthouse'])
    );
    expect(labels(true).text).toContain('EOD');
    expect(labels(false).icons).not.toEqual(expect.arrayContaining(['i-mdi-trophy']));
    expect(labels(false).icons).not.toEqual(expect.arrayContaining(['i-mdi-lighthouse']));
    expect(labels(false).text).not.toContain('EOD');
    const plain = mountBadges({ showRequiredLabels: true });
    expect(plain.findAll('u-icon-stub').map((icon) => icon.attributes('name'))).not.toEqual(
      expect.arrayContaining(['i-mdi-trophy'])
    );
  });
});
it('leaves trader requirements to the requirements surface', () => {
  const wrapper = mountBadges({
    task: {
      id: 'task-1',
      name: 'Test task',
      normalizedTraderRequirements: [
        {
          id: 'prapor-requirement',
          trader: { id: 'prapor', name: 'Prapor' },
          requirementType: 'level',
          compareMethod: '>=',
          value: 2,
        },
      ],
    },
  });
  expect(wrapper.text()).not.toContain('Prapor');
  wrapper.unmount();
});
describe('TaskCardBadges map link', () => {
  const mapTask = { id: 'task-1', name: 'Test task', map: { id: 'customs', name: 'Customs' } };
  afterEach(() => {
    routeState.path = '/tasks';
  });
  it('links the map badge to the Maps view with the quest focused', () => {
    const wrapper = mountBadges({ task: mapTask });
    const link = wrapper.get('[data-testid="task-card-map-link"]');
    expect(JSON.parse(link.attributes('data-to') ?? '')).toEqual({
      path: '/tasks/maps',
      query: { map: 'customs', task: 'task-1', focus: 'map' },
    });
    expect(link.attributes('aria-label')).toBe(
      'page.tasks.questcard.open_map_tooltip:{"map":"Customs"}'
    );
    expect(link.text()).toContain('Customs');
    wrapper.unmount();
  });
  it('keeps a plain badge for any-map quests and on the Maps view', () => {
    expect(mountBadges().find('[data-testid="task-card-map-link"]').exists()).toBe(false);
    routeState.path = '/tasks/maps';
    const wrapper = mountBadges({ task: mapTask });
    expect(wrapper.find('[data-testid="task-card-map-link"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Customs');
    wrapper.unmount();
  });
});
