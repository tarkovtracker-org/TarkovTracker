import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import TaskCardObjectivesPanel from '@/features/tasks/TaskCardObjectivesPanel.vue';
import type { TaskObjective } from '@/types/tarkov';
const metadataStoreMock = reactive({
  fetchTaskObjectivesData: vi.fn(),
  mapsWithSvg: [{ id: 'customs', mergedIds: [] as string[] }],
  tasksObjectivesError: null as Error | null,
  tasksObjectivesHydrated: true,
  tasksObjectivesPending: false,
});
const preferencesStoreMock = reactive({ getTaskMapView: 'customs' });
const completedObjectiveIds = new Set<string>();
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => metadataStoreMock }));
vi.mock('@/stores/usePreferences', () => ({ usePreferencesStore: () => preferencesStoreMock }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    isTaskObjectiveComplete: (objectiveId: string) => completedObjectiveIds.has(objectiveId),
  }),
}));
const QuestObjectivesStub = {
  props: ['objectives', 'irrelevantCount', 'uncompletedIrrelevant'],
  template:
    '<div data-testid="objectives" :data-irrelevant="irrelevantCount" :data-uncompleted="uncompletedIrrelevant">{{ objectives.map((objective) => objective.id).join(",") }}</div>',
};
const PlaceholderStub = {
  props: ['loadFailed', 'objectives'],
  emits: ['retry'],
  template:
    '<button data-testid="placeholder" :data-failed="String(loadFailed)" @click="$emit(\'retry\')" />',
};
const objectives: TaskObjective[] = [
  { id: 'on-map', type: 'visit', maps: [{ id: 'customs' }] },
  { id: 'other-map', type: 'visit', maps: [{ id: 'woods' }] },
  { id: 'other-map-done', type: 'shoot', maps: [{ id: 'woods' }] },
  { id: 'anywhere', type: 'giveItem' },
];
const mountPanel = (props: {
  expanded?: boolean;
  isMapView?: boolean;
  objectives?: TaskObjective[];
}) =>
  mount(TaskCardObjectivesPanel, {
    props: { taskId: 'task-1', expanded: true, isMapView: true, objectives, ...props },
    global: {
      stubs: { QuestObjectives: QuestObjectivesStub, QuestObjectivesPlaceholder: PlaceholderStub },
    },
  });
describe('TaskCardObjectivesPanel', () => {
  beforeEach(() => {
    completedObjectiveIds.clear();
    metadataStoreMock.fetchTaskObjectivesData.mockClear();
    metadataStoreMock.tasksObjectivesError = null;
    metadataStoreMock.tasksObjectivesHydrated = true;
    metadataStoreMock.tasksObjectivesPending = false;
  });
  it('keeps only objectives for the selected map in the map view and counts the rest', () => {
    completedObjectiveIds.add('other-map-done');
    const list = mountPanel({}).get('[data-testid="objectives"]');
    expect(list.text()).toBe('on-map,anywhere');
    expect(list.attributes('data-irrelevant')).toBe('2');
    expect(list.attributes('data-uncompleted')).toBe('1');
  });
  it('shows every objective outside the map view', () => {
    const wrapper = mountPanel({ isMapView: false });
    const list = wrapper.get('#objectives-content-task-1 [data-testid="objectives"]');
    expect(list.text()).toBe('on-map,other-map,other-map-done,anywhere');
    expect(list.attributes('data-irrelevant')).toBe('0');
    expect(wrapper.get('#objectives-content-task-1').classes()).toEqual(['px-3', 'pb-1.5']);
  });
  it('renders nothing while the disclosure is collapsed', () => {
    expect(mountPanel({ expanded: false }).find('#objectives-content-task-1').exists()).toBe(false);
  });
  it('shows a retryable placeholder until the objectives load', async () => {
    metadataStoreMock.tasksObjectivesHydrated = false;
    metadataStoreMock.tasksObjectivesError = new Error('offline');
    const wrapper = mountPanel({ objectives: [] });
    const placeholder = wrapper.get('[data-testid="placeholder"]');
    expect(placeholder.attributes('data-failed')).toBe('true');
    await placeholder.trigger('click');
    expect(metadataStoreMock.fetchTaskObjectivesData).toHaveBeenCalledExactlyOnceWith();
    expect(mountPanel({}).find('[data-testid="placeholder"]').exists()).toBe(false);
  });
});
