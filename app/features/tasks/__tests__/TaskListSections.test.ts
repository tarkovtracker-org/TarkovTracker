import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, type PropType } from 'vue';
import TaskListSections from '@/features/tasks/TaskListSections.vue';
import type { Task } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
const task = (id: string) => ({ id }) as Task;
const TaskCardStub = defineComponent({
  name: 'TaskCard',
  props: { accentVariant: String, task: { type: Object as PropType<Task>, required: true } },
  emits: ['on-task-action'],
  template:
    '<button data-testid="task-card" :data-task="task.id" :data-accent="accentVariant" @click="$emit(\'on-task-action\', { taskId: task.id })" />',
});
const stubs = {
  TaskCard: TaskCardStub,
  MapHiddenTasksSection: {
    props: { variant: { type: String, default: 'map' }, count: Number },
    emits: ['show-all'],
    template:
      '<section :data-testid="`${variant}-hidden-section`"><button :data-testid="`${variant}-show-all`" @click="$emit(\'show-all\')" /><slot /></section>',
  },
  MapTaskVisibilityNotice: {
    props: { count: Number, isHiding: Boolean },
    emits: ['toggle'],
    template:
      '<button data-testid="visibility-notice" :data-count="count" @click="$emit(\'toggle\')" />',
  },
  TraderTaskSections: {
    components: { TaskCard: TaskCardStub },
    props: {
      tasks: Array,
      grouped: Boolean,
      sections: Array,
      sectionGapClass: String,
      cardGapClass: String,
    },
    emits: ['on-task-action', 'toggle-section'],
    template:
      '<div data-testid="trader-task-sections" :data-grouped="String(grouped)" :data-sections-count="sections ? String(sections.length) : \'\'" :data-section-gap="sectionGapClass" :data-card-gap="cardGapClass"><button data-testid="stub-toggle-ll3" @click="$emit(\'toggle-section\', \'ll3\')" /><TaskCard v-for="entry in tasks" :key="entry.id" :task="entry" @on-task-action="$emit(\'on-task-action\', $event)" /></div>',
  },
  UIcon: true,
  UButton: {
    emits: ['click'],
    template: '<button data-testid="clear-focus" @click="$emit(\'click\')"><slot /></button>',
  },
};
type SectionProps = InstanceType<typeof TaskListSections>['$props'];
const mountSections = (props: Partial<SectionProps> = {}) =>
  mount(TaskListSections, {
    props: {
      userHiddenTasks: [],
      hiddenTasks: [],
      focusedTasks: [],
      pinnedTasks: [],
      mapSpecificTasks: [],
      globalTasks: [],
      groupTraderTasks: false,
      groupGlobalTasks: false,
      isGlobalTask: (entry: Task) => entry.id.startsWith('global'),
      showVisibilityNotice: false,
      completedOnMapCount: 0,
      hidingCompletedOnMap: false,
      hasMore: false,
      ...props,
    },
    global: { stubs },
  });
const cardOrder = (wrapper: ReturnType<typeof mountSections>) =>
  wrapper.findAll('[data-testid="task-card"]').map((card) => card.attributes('data-task'));
const accentOf = (wrapper: ReturnType<typeof mountSections>, id: string) =>
  wrapper.get(`[data-task="${id}"]`).attributes('data-accent');
describe('TaskListSections', () => {
  it('renders the sections in page order with cards in their own gap wrappers', () => {
    const wrapper = mountSections({
      userHiddenTasks: [task('user-hidden')],
      hiddenTasks: [task('map-hidden')],
      focusedTasks: [task('focused')],
      pinnedTasks: [task('pinned')],
      mapSpecificTasks: [task('map')],
      globalTasks: [task('global')],
      groupGlobalTasks: true,
    });
    expect(cardOrder(wrapper)).toEqual([
      'user-hidden',
      'map-hidden',
      'focused',
      'pinned',
      'map',
      'global',
    ]);
    expect(wrapper.find('[data-testid="list-hidden-section"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="map-hidden-section"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="focused-task-section"]').classes()).toContain('mb-4');
    expect(wrapper.get('[data-task="pinned"]').element.parentElement?.className).toBe('pb-2');
    const globalSection = wrapper.get('[data-task="global"]').element.closest('.mt-2');
    expect(globalSection?.className).toBe('mt-2 mb-4');
    const trader = wrapper.get('[data-testid="trader-task-sections"]');
    expect(trader.find('[data-task="map"]').exists()).toBe(true);
    expect(trader.attributes('data-section-gap')).toBe('mb-4');
    expect(trader.attributes('data-card-gap')).toBe('pb-2');
  });
  it('passes the trader grouping flag, pre-sliced sections, and section toggle events', async () => {
    const wrapper = mountSections({ mapSpecificTasks: [task('map')] });
    const trader = () => wrapper.get('[data-testid="trader-task-sections"]');
    expect(trader().attributes('data-grouped')).toBe('false');
    await wrapper.setProps({
      groupTraderTasks: true,
      traderSections: [{ section: 'll3', tasks: [], totalCount: 2, collapsed: true }],
    });
    expect(trader().attributes('data-grouped')).toBe('true');
    expect(trader().attributes('data-sections-count')).toBe('1');
    await wrapper.get('[data-testid="stub-toggle-ll3"]').trigger('click');
    expect(wrapper.emitted('toggle-trader-section')).toEqual([['ll3']]);
  });
  it('omits empty sections', () => {
    const wrapper = mountSections();
    expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="focused-task-section"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="list-hidden-section"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="map-hidden-section"]').exists()).toBe(false);
  });
  it('gives global quests the global accent only while global quests are grouped', async () => {
    const wrapper = mountSections({
      hiddenTasks: [task('global-hidden')],
      focusedTasks: [task('global-focused')],
      pinnedTasks: [task('global-pinned'), task('pinned')],
      globalTasks: [task('global-listed')],
      groupGlobalTasks: true,
    });
    expect(accentOf(wrapper, 'global-focused')).toBe('global');
    expect(accentOf(wrapper, 'global-pinned')).toBe('global');
    expect(accentOf(wrapper, 'pinned')).toBe('default');
    expect(accentOf(wrapper, 'global-listed')).toBe('global');
    expect(accentOf(wrapper, 'global-hidden')).toBeUndefined();
    await wrapper.setProps({ groupGlobalTasks: false });
    expect(accentOf(wrapper, 'global-focused')).toBe('default');
    expect(accentOf(wrapper, 'global-pinned')).toBe('default');
    expect(accentOf(wrapper, 'global-listed')).toBe('global');
  });
  it.each([
    { map: 1, global: 0, after: false },
    { map: 1, global: 1, after: false },
    { map: 0, global: 0, after: false },
    { map: 0, global: 1, after: true },
  ])(
    'places the visibility notice after global quests only when they lead ($map map, $global global)',
    ({ map, global, after }) => {
      const wrapper = mountSections({
        mapSpecificTasks: Array.from({ length: map }, (_, index) => task(`map-${index}`)),
        globalTasks: Array.from({ length: global }, (_, index) => task(`global-${index}`)),
        groupGlobalTasks: true,
        showVisibilityNotice: true,
        completedOnMapCount: 3,
      });
      const notices = wrapper.findAll('[data-testid="visibility-notice"]');
      expect(notices).toHaveLength(1);
      // Anchor on the last rendered task group: the global quests when present, else the map quests.
      const anchor =
        global > 0
          ? wrapper.get('[data-task="global-0"]').element
          : wrapper.get('[data-testid="trader-task-sections"]').element;
      const followsAnchor = Boolean(
        anchor.compareDocumentPosition(notices[0]!.element) & Node.DOCUMENT_POSITION_FOLLOWING
      );
      expect(followsAnchor).toBe(after);
      expect(notices[0]!.attributes('data-count')).toBe('3');
    }
  );
  it('hides the visibility notice when it is not requested', () => {
    const wrapper = mountSections({ mapSpecificTasks: [task('map')] });
    expect(wrapper.find('[data-testid="visibility-notice"]').exists()).toBe(false);
  });
  it('re-emits task actions and section events', async () => {
    const wrapper = mountSections({
      userHiddenTasks: [task('user-hidden')],
      hiddenTasks: [task('map-hidden')],
      focusedTasks: [task('focused')],
      mapSpecificTasks: [task('map')],
      showVisibilityNotice: true,
    });
    await wrapper.get('[data-task="focused"]').trigger('click');
    await wrapper.get('[data-task="user-hidden"]').trigger('click');
    await wrapper.get('[data-task="map"]').trigger('click');
    await wrapper.get('[data-testid="list-show-all"]').trigger('click');
    await wrapper.get('[data-testid="map-show-all"]').trigger('click');
    await wrapper.get('[data-testid="clear-focus"]').trigger('click');
    await wrapper.get('[data-testid="visibility-notice"]').trigger('click');
    expect(wrapper.emitted('on-task-action')).toEqual([
      [{ taskId: 'focused' }],
      [{ taskId: 'user-hidden' }],
      [{ taskId: 'map' }],
    ]);
    expect(wrapper.emitted('show-user-hidden')).toHaveLength(1);
    expect(wrapper.emitted('show-hidden')).toHaveLength(1);
    expect(wrapper.emitted('clear-focus')).toHaveLength(1);
    expect(wrapper.emitted('toggle-visibility-notice')).toHaveLength(1);
  });
  it('renders and exposes the load-more sentinel only while more cards remain', async () => {
    const wrapper = mountSections({ mapSpecificTasks: [task('map')], hasMore: true });
    const vm = wrapper.vm as unknown as { sentinel: HTMLElement | null };
    expect(vm.sentinel).toBeInstanceOf(HTMLElement);
    expect(vm.sentinel?.className).toBe('flex items-center justify-center py-4');
    await wrapper.setProps({ hasMore: false });
    expect(vm.sentinel).toBeNull();
  });
});
