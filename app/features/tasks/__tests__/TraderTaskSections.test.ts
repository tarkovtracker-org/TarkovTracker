import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, type PropType } from 'vue';
import TraderTaskSections from '@/features/tasks/TraderTaskSections.vue';
import type { RenderedTraderTaskSectionGroup } from '@/features/tasks/traderTaskGroups';
import type { Task, TraderTaskGroup } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, arg?: number | Record<string, unknown>) =>
      typeof arg === 'number'
        ? `${key}:${arg}`
        : arg && 'level' in arg
          ? `${key}:${arg.level}`
          : key,
  }),
}));
const task = (id: string, traderTaskGroup?: TraderTaskGroup): Task =>
  traderTaskGroup === undefined ? ({ id } as Task) : ({ id, traderTaskGroup } as Task);
const TaskCardStub = defineComponent({
  name: 'TaskCard',
  props: { task: { type: Object as PropType<Task>, required: true } },
  emits: ['on-task-action'],
  template:
    '<button data-testid="task-card" :data-task="task.id" @click="$emit(\'on-task-action\', { taskId: task.id })">{{ task.id }}</button>',
});
const stubs = {
  TaskCard: TaskCardStub,
  UIcon: true,
  UBadge: { template: '<span data-testid="section-count"><slot /></span>' },
};
const mountComponent = (props: InstanceType<typeof TraderTaskSections>['$props']) =>
  mount(TraderTaskSections, { props, global: { stubs } });
describe('TraderTaskSections', () => {
  it('renders accessible disclosure headings only for loyalty tiers and keeps essential non-collapsible', async () => {
    const sections: RenderedTraderTaskSectionGroup[] = [
      { section: 'll1', tasks: [task('t1', 1)], totalCount: 1, collapsed: false },
      { section: 'll3', tasks: [], totalCount: 4, collapsed: true },
      { section: 'essential', tasks: [task('e1', 0)], totalCount: 1, collapsed: false },
      { section: 'other', tasks: [task('o1')], totalCount: 1, collapsed: false },
    ];
    const wrapper = mountComponent({
      tasks: [],
      grouped: true,
      sections,
      sectionGapClass: 'mb-4',
      cardGapClass: 'pb-2',
    });
    const ll1Toggle = wrapper.get('[data-testid="trader-section-toggle-ll1"]');
    const ll3Toggle = wrapper.get('[data-testid="trader-section-toggle-ll3"]');
    expect(ll1Toggle.element.tagName).toBe('BUTTON');
    expect(ll1Toggle.element.closest('h3')).not.toBeNull();
    expect(ll1Toggle.attributes('type')).toBe('button');
    expect(ll1Toggle.attributes('aria-expanded')).toBe('true');
    expect(ll3Toggle.attributes('aria-expanded')).toBe('false');
    const ll3PanelId = ll3Toggle.attributes('aria-controls');
    expect(ll3PanelId).toBeTruthy();
    const ll3Panel = wrapper.get(`#${ll3PanelId}`);
    expect(ll3Panel.attributes('hidden')).toBeDefined();
    expect(ll3Panel.findAll('[data-testid="task-card"]')).toHaveLength(0);
    expect(
      wrapper.get('[data-testid="trader-task-section-ll3"] [data-testid="section-count"]').text()
    ).toBe('4');
    expect(wrapper.find('[data-testid="trader-section-toggle-essential"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="trader-section-toggle-other"]').exists()).toBe(false);
    expect(
      wrapper.findAll('[data-testid="task-card"]').map((c) => c.attributes('data-task'))
    ).toEqual(['t1', 'e1', 'o1']);
    await ll3Toggle.trigger('click');
    await ll1Toggle.trigger('click');
    expect(wrapper.emitted('toggle-section')).toEqual([['ll3'], ['ll1']]);
  });
  it('anchors a focused lower toggle when another batch inserts cards above it', async () => {
    const sections: [RenderedTraderTaskSectionGroup, RenderedTraderTaskSectionGroup] = [
      { section: 'll1', tasks: [task('a', 1)], totalCount: 2, collapsed: false },
      { section: 'll4', tasks: [], totalCount: 3, collapsed: true },
    ];
    const wrapper = mount(TraderTaskSections, {
      attachTo: document.body,
      props: { tasks: [], grouped: true, sections },
      global: { stubs },
    });
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    try {
      const button = wrapper.get<HTMLButtonElement>(
        '[data-testid="trader-section-toggle-ll4"]'
      ).element;
      button.focus();
      vi.spyOn(button, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(0, wrapper.findAll('[data-testid="task-card"]').length * 200, 100, 40)
      );
      await wrapper.setProps({
        sections: [{ ...sections[0], tasks: [task('a', 1), task('b', 1)] }, sections[1]],
      });
      await nextTick();
      expect(document.activeElement).toBe(button);
      expect(scroll).toHaveBeenCalledWith({ top: 200, behavior: 'instant' });
    } finally {
      scroll.mockRestore();
      wrapper.unmount();
    }
  });
  it('renders a flat list without section headers when grouped is false', async () => {
    const wrapper = mountComponent({
      tasks: [task('t1', 1), task('t2', 3)],
      grouped: false,
      cardGapClass: 'pb-2',
    });
    expect(wrapper.find('[data-testid^="trader-task-section-"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid^="trader-section-toggle-"]').exists()).toBe(false);
    expect(
      wrapper.findAll('[data-testid="task-card"]').map((c) => c.attributes('data-task'))
    ).toEqual(['t1', 't2']);
    await wrapper.get('[data-task="t1"]').trigger('click');
    expect(wrapper.emitted('on-task-action')).toEqual([[{ taskId: 't1' }]]);
  });
});
