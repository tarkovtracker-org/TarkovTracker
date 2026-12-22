// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, ref } from 'vue';
import TaskGraphView from '@/features/tasks/TaskGraphView.vue';
import type { TaskNodeData } from '@/features/tasks/composables/useTaskGraphData';
const isLgAndUp = ref(false);
const searchQuery = ref('');
const savedStatus = ref<string | null>('locked');
const horizontal = ref(false);
mockNuxtImport('useSharedBreakpoints', () => () => ({ lgAndUp: computed(() => isLgAndUp.value) }));
const push = vi.fn();
const setTaskPrimaryView = vi.fn();
mockNuxtImport('useRouter', () => () => ({ push }));
vi.mock('@/composables/useRouteSearchQuery', () => ({
  useRouteSearchQuery: () => ({ searchQuery: computed(() => searchQuery.value) }),
}));
vi.mock('@/features/tasks/composables/useTaskGraphData', async () => {
  const { ref } = await import('vue');
  const data: TaskNodeData = {
    taskId: 'available-task',
    taskName: 'Active task',
    traderName: 'Prapor',
    traderId: 'trader-1',
    traderImageLink: undefined,
    status: 'available',
    isCrossTrader: false,
    isFocused: false,
    isInFocusChain: true,
    isDimmed: false,
    isRoot: true,
    isLeaf: true,
    minPlayerLevel: 1,
    kappaRequired: false,
    lightkeeperRequired: false,
  };
  return {
    useTaskGraphData: () => ({
      nodes: ref([{ id: 'available-task', type: 'taskNode', position: { x: 0, y: 0 }, data }]),
      edges: ref([]),
      selectedTask: ref({ id: 'available-task' }),
    }),
  };
});
const flow = vi.hoisted(() => ({
  findNode: vi.fn(),
  updateNodeInternals: vi.fn(),
  fitView: vi.fn(async () => undefined),
  setCenter: vi.fn(async () => undefined),
  setViewport: vi.fn(async () => undefined),
}));
vi.mock('@vue-flow/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vue-flow/core')>();
  const { ref } = await import('vue');
  return {
    ...actual,
    useVueFlow: () => ({
      findNode: flow.findNode,
      updateNodeInternals: flow.updateNodeInternals,
      fitBounds: vi.fn(async () => undefined),
      fitView: flow.fitView,
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
      setCenter: flow.setCenter,
      setViewport: flow.setViewport,
      viewport: ref({ x: 0, y: 0, zoom: 1 }),
    }),
  };
});
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    get taskGraphHorizontal() {
      return horizontal.value;
    },
    set taskGraphHorizontal(value: boolean) {
      horizontal.value = value;
    },
    getTaskTraderView: '54cb57776803fa99248b456e',
    getTaskSecondaryView: 'all',
    get taskSecondaryView() {
      return savedStatus.value;
    },
    getTaskSortMode: 'alphabetical',
    getTaskSortDirection: 'asc',
    setTaskPrimaryView,
  }),
}));
vi.mock('pinia', async (importOriginal) => ({
  ...(await importOriginal<typeof import('pinia')>()),
  storeToRefs: (store: Record<string, unknown>) => ({
    getTaskTraderView: ref(store.getTaskTraderView),
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
const MiniMapProbe = defineComponent({
  props: { nodeColor: { type: Function, required: true } },
  setup(props) {
    return () =>
      h('div', {
        'data-testid': 'minimap-available-color',
        'data-color': props.nodeColor({ data: { status: 'available', isDimmed: false } }),
      });
  },
});
const mountGraph = (options: { attachTo?: HTMLElement } = {}) =>
  mount(TaskGraphView, {
    ...options,
    global: {
      stubs: {
        UIcon: true,
        UButton: {
          props: ['to'],
          template: '<a v-bind="$attrs" :data-to="JSON.stringify(to)"><slot /></a>',
        },
        VueFlow: { template: '<div><slot /><slot name="node-taskNode" :data="{}" /></div>' },
        TaskGraphNode: {
          name: 'TaskGraphNode',
          emits: ['focus', 'navigate'],
          template: `<button data-graph-task="available-task" @click="$emit('focus', 'available-task', $event.detail ? 'pointer' : 'keyboard')" />`,
        },
        MiniMap: MiniMapProbe,
        Controls: true,
      },
    },
  });
describe('TaskGraphView narrow screens', () => {
  beforeEach(() => {
    isLgAndUp.value = false;
    searchQuery.value = '';
    savedStatus.value = 'locked';
  });
  it('explains the width requirement under a labelled heading', () => {
    const wrapper = mountGraph();
    expect(wrapper.find('[data-testid="graph-orientation"]').exists()).toBe(false);
    const notice = wrapper.get('[data-testid="task-graph-narrow"]');
    const heading = notice.get('h2');
    expect(notice.attributes('aria-labelledby')).toBe(heading.attributes('id'));
    expect(heading.text()).toBe('page.tasks.graph.narrow_title');
    expect(notice.text()).toContain('page.tasks.graph.narrow_description:{"width":1024}');
  });
  it.each([
    ['', 'locked', 'locked'],
    ['mole', 'locked', 'locked'],
    ['', null, 'available'],
  ] as const)(
    'keeps search %j and saved status %j as %j in the Traders link',
    (search, status, expectedStatus) => {
      searchQuery.value = search;
      savedStatus.value = status;
      const link = mountGraph().get('[data-testid="task-graph-narrow-traders-link"]');
      expect(JSON.parse(link.attributes('data-to') ?? '')).toEqual({
        path: '/traders/tasks',
        query: {
          trader: '54cb57776803fa99248b456e',
          status: expectedStatus,
          sort: 'alphabetical',
          sortDir: 'asc',
          ...(search ? { q: search } : {}),
        },
      });
    }
  );
  it('replaces the notice once the window reaches the lg breakpoint', () => {
    isLgAndUp.value = true;
    expect(mountGraph().find('[data-testid="task-graph-narrow"]').exists()).toBe(false);
  });
});
describe('TaskGraphView available status', () => {
  it('shows Available in the legend and uses its color in the minimap', () => {
    isLgAndUp.value = true;
    const wrapper = mountGraph();
    expect(wrapper.text()).toContain('common.available');
    expect(wrapper.get('[data-testid="minimap-available-color"]').attributes('data-color')).toBe(
      'var(--color-info-500)'
    );
    wrapper.unmount();
  });
});
describe('TaskGraphView navigation', () => {
  it('opens the task without changing views before navigation succeeds', () => {
    isLgAndUp.value = true;
    const wrapper = mountGraph();
    wrapper.getComponent({ name: 'TaskGraphNode' }).vm.$emit('navigate', 'available-task');
    expect(push).toHaveBeenCalledWith({ path: '/tasks', query: { task: 'available-task' } });
    expect(setTaskPrimaryView).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
describe('TaskGraphView keyboard', () => {
  it('moves focus into the inspector and returns it to the stable node on Escape', async () => {
    isLgAndUp.value = true;
    const wrapper = mountGraph({ attachTo: document.body });
    try {
      const node = wrapper.get('[data-graph-task]');
      await node.trigger('click');
      await flushPromises();
      const inspector = wrapper.get('#graph-inspector');
      expect(document.activeElement).toBe(inspector.element);
      await inspector.trigger('keydown', { key: 'Escape' });
      await flushPromises();
      expect(wrapper.find('#graph-inspector').exists()).toBe(false);
      expect(document.activeElement).toBe(node.element);
    } finally {
      wrapper.unmount();
    }
  });
  it('pans with printed keys only, opposite to the held key, and resets the view with R', async () => {
    isLgAndUp.value = true;
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
      frames.push(callback)
    );
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const wrapper = mountGraph({ attachTo: document.body });
    const press = (type: 'keydown' | 'keyup', key: string, code: string) =>
      window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
    try {
      const node = wrapper.get('[data-graph-task]');
      await node.trigger('pointerdown');
      await node.trigger('click', { detail: 1 });
      await flushPromises();
      expect(wrapper.find('#graph-inspector').exists()).toBe(true);
      expect(document.activeElement?.contains(node.element)).toBe(true);
      press('keydown', 'd', 'KeyD');
      frames.shift()?.(1000);
      expect(flow.setViewport).toHaveBeenCalledWith({ x: -(1000 * (16 / 1000)), y: 0, zoom: 1 });
      press('keyup', 'd', 'KeyD');
      // A Cyrillic layout prints another letter on the D key; the graph reads printed keys only.
      press('keydown', 'в', 'KeyD');
      expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2);
      press('keydown', 'r', 'KeyR');
      await flushPromises();
      expect(flow.fitView).toHaveBeenCalledWith({
        duration: 320,
        interpolate: 'smooth',
        padding: 0.2,
      });
    } finally {
      wrapper.unmount();
    }
  });
});
describe('TaskGraphView focus framing', () => {
  const focusTask = async (wrapper: ReturnType<typeof mountGraph>) => {
    wrapper.getComponent({ name: 'TaskGraphNode' }).vm.$emit('focus', 'available-task');
    await flushPromises();
  };
  it('refreshes handles, retains selection and fits the current chain on rotation', async () => {
    isLgAndUp.value = true;
    flow.findNode.mockReturnValue(undefined);
    const wrapper = mountGraph();
    try {
      const toggle = wrapper.get('[data-testid="graph-orientation"]');
      expect(toggle.attributes('aria-pressed')).toBe('false');
      await focusTask(wrapper);
      flow.fitView.mockClear();
      await toggle.trigger('click');
      await flushPromises();
      expect(toggle.attributes('aria-pressed')).toBe('true');
      expect(wrapper.text()).toContain('page.tasks.graph.flow_horizontal');
      expect(wrapper.find('#graph-inspector').exists()).toBe(true);
      expect(flow.updateNodeInternals).toHaveBeenCalledWith(['available-task']);
      expect(flow.fitView).toHaveBeenLastCalledWith(
        expect.objectContaining({ nodes: ['available-task'] })
      );
      await wrapper.get('#graph-inspector').trigger('keydown', { key: 'Escape' });
      await flushPromises();
      flow.fitView.mockClear();
      await toggle.trigger('click');
      await flushPromises();
      expect(flow.fitView).toHaveBeenLastCalledWith(expect.objectContaining({ padding: 0.2 }));
    } finally {
      wrapper.unmount();
      horizontal.value = false;
    }
  });
  it('fits an unmeasured focus chain by node id, then the whole graph once focus clears', async () => {
    isLgAndUp.value = true;
    flow.findNode.mockReturnValue(undefined);
    const wrapper = mountGraph();
    try {
      await focusTask(wrapper);
      expect(flow.fitView).toHaveBeenLastCalledWith({
        duration: 380,
        interpolate: 'smooth',
        nodes: ['available-task'],
        padding: { bottom: '28px', left: '20px', right: '20px', top: '28px' },
      });
      const clear = wrapper.findAll('a').find((link) => link.text() === 'common.clear_focus');
      await clear!.trigger('click');
      await flushPromises();
      expect(flow.fitView).toHaveBeenLastCalledWith({
        duration: 300,
        interpolate: 'smooth',
        padding: 0.2,
      });
    } finally {
      wrapper.unmount();
    }
  });
  it('centers on the focused task when its chain spans most of the graph', async () => {
    isLgAndUp.value = true;
    flow.findNode.mockReturnValue({
      id: 'available-task',
      position: { x: 10, y: 20 },
      dimensions: { width: 180, height: 70 },
    });
    const wrapper = mountGraph();
    try {
      await focusTask(wrapper);
      expect(flow.setCenter).toHaveBeenCalledWith(10 + 180 / 2, 20 + 70 / 2, {
        duration: 320,
        interpolate: 'smooth',
        zoom: 1,
      });
    } finally {
      wrapper.unmount();
    }
  });
});
