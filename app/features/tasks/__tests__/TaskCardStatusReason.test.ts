import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import TaskCardStatusReason from '@/features/tasks/TaskCardStatusReason.vue';
import type { Task } from '@/types/tarkov';
const { successfulTaskIds } = vi.hoisted(() => ({ successfulTaskIds: new Set<string>() }));
const metadataStoreMock = reactive({
  alternativeTaskSources: {} as Record<string, string[]>,
  tasks: [] as Task[],
  getTaskById: (taskId: string) => metadataStoreMock.tasks.find((task) => task.id === taskId),
});
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => metadataStoreMock }));
vi.mock('@/composables/useTaskState', () => ({
  isTaskSuccessful: (taskId: string) => successfulTaskIds.has(taskId),
}));
// Echo every argument so the assertions pin the key, the params, and the English fallback.
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, ...args: unknown[]) =>
      args.length
        ? `${key}(${args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join('|')})`
        : key,
  }),
}));
const mountReason = (props: { isFailed: boolean; isInvalid: boolean }, task: Partial<Task> = {}) =>
  mount(TaskCardStatusReason, {
    props: { task: { id: 'task-1', ...task }, ...props },
    global: {
      stubs: {
        AppTooltip: {
          props: ['text'],
          template: '<span data-testid="tooltip" :data-text="text"><slot /></span>',
        },
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  });
const COMPLETED = 'common.status_completed';
describe('TaskCardStatusReason', () => {
  beforeEach(() => {
    successfulTaskIds.clear();
    metadataStoreMock.alternativeTaskSources = {};
    metadataStoreMock.tasks = [];
  });
  it('renders nothing for a task that is neither failed nor blocked', () => {
    successfulTaskIds.add('a');
    const wrapper = mountReason(
      { isFailed: false, isInvalid: false },
      {
        failConditions: [{ id: 'fail', task: { id: 'a', name: 'Task A' }, status: ['complete'] }],
      }
    );
    expect(wrapper.find('div').exists()).toBe(false);
    wrapper.unmount();
  });
  it('links the tasks that failed this task with the failed tone', () => {
    successfulTaskIds.add('a');
    const wrapper = mountReason(
      { isFailed: true, isInvalid: true },
      {
        failConditions: [{ id: 'fail', task: { id: 'a', name: 'Task A' }, status: ['complete'] }],
      }
    );
    expect(wrapper.get('div').attributes('class')).toBe('text-xs text-error-300');
    const [label, sources] = wrapper.findAll('div > span');
    expect(label!.attributes('class')).toBe('text-error-200/70');
    expect(label!.element.textContent).toBe('page.tasks.questcard.failed_because: ');
    expect(sources!.attributes('class')).toBe(
      'ml-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1'
    );
    const tooltip = wrapper.get('[data-testid="tooltip"]');
    expect(tooltip.attributes('data-text')).toBe(
      `page.tasks.questcard.failed_because_status_tooltip({"name":"Task A","status":"${COMPLETED}"}|Auto-failed when "Task A" was ${COMPLETED})`
    );
    const link = tooltip.get('a');
    expect(link.attributes('href')).toBe('/tasks?task=a');
    expect(link.attributes('class')).toBe(
      'text-error-200 decoration-error-400/40 hover:decoration-error-400/70 text-[11px] underline underline-offset-2'
    );
    expect(link.element.textContent).toBe('Task A');
    const status = tooltip.get('a + span');
    expect(status.attributes('class')).toBe('text-error-300 text-[11px]');
    expect(status.element.textContent).toBe(
      `common.was_status({"status":"${COMPLETED}"}|was ${COMPLETED})`
    );
    wrapper.unmount();
  });
  it('links the tasks that permanently blocked this task with the blocked tone', () => {
    successfulTaskIds.add('a');
    successfulTaskIds.add('alt');
    metadataStoreMock.tasks = [{ id: 'alt', name: 'Alternative' }];
    metadataStoreMock.alternativeTaskSources = { 'task-1': ['alt'] };
    const wrapper = mountReason(
      { isFailed: false, isInvalid: true },
      {
        taskRequirements: [{ task: { id: 'a' }, status: ['failed'] }],
      }
    );
    expect(wrapper.get('div').attributes('class')).toBe('text-xs text-surface-300');
    const label = wrapper.get('div > span');
    expect(label.attributes('class')).toBe('text-surface-500');
    expect(label.element.textContent).toBe(
      'page.tasks.questcard.blocked_because(Blocked because): '
    );
    const tooltips = wrapper.findAll('[data-testid="tooltip"]');
    expect(tooltips.map((tooltip) => tooltip.get('a').text())).toEqual(['a', 'Alternative']);
    expect(tooltips[1]!.attributes('data-text')).toBe(
      `page.tasks.questcard.blocked_because_status_tooltip({"name":"Alternative","status":"${COMPLETED}"}|Permanently blocked — "Alternative" was ${COMPLETED})`
    );
    expect(tooltips[1]!.get('a').attributes('class')).toBe(
      'text-surface-200 decoration-white/30 hover:decoration-white/60 text-[11px] underline underline-offset-2'
    );
    expect(tooltips[1]!.get('a + span').attributes('class')).toBe('text-surface-400 text-[11px]');
    wrapper.unmount();
  });
  it.each([
    [true, 'ml-2 text-error-200/80', 'page.tasks.questcard.failed_because_unknown'],
    [
      false,
      'ml-2 text-surface-400',
      'page.tasks.questcard.blocked_because_unknown(Blocked by prerequisites)',
    ],
  ])('explains an unknown cause (failed: %s)', (isFailed, classes, text) => {
    const wrapper = mountReason({ isFailed, isInvalid: true });
    expect(wrapper.find('[data-testid="tooltip"]').exists()).toBe(false);
    const unknown = wrapper.findAll('div > span')[1]!;
    expect(unknown.attributes('class')).toBe(classes);
    expect(unknown.element.textContent).toBe(text);
    wrapper.unmount();
  });
});
