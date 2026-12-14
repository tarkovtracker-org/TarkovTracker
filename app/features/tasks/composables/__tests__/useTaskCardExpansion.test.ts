import { describe, expect, it } from 'vitest';
import { computed, createApp, nextTick, ref, type ComputedRef, type App } from 'vue';
import {
  mapTaskExpansionKey,
  useMapTaskExpansion,
} from '@/features/tasks/composables/useMapTaskExpansion';
import { useTaskCardExpansion } from '@/features/tasks/composables/useTaskCardExpansion';
type ExpansionHarness = {
  taskExpanded: ComputedRef<boolean>;
  rewardsVisible: ComputedRef<boolean>;
  toggleTaskVisibility: () => void;
  setCollapseDefault: (collapse: boolean) => void;
  setOnMapView: (onMapView: boolean) => void;
  setHideTaskRewards: (hide: boolean) => void;
  setRouteTaskId: (taskId: string | undefined) => void;
};
const createExpansionHarness = (options: {
  collapseDefault?: boolean;
  hideTaskRewards?: boolean;
  routeTaskId?: string;
  onMapView?: boolean;
  ownTaskId?: string;
  app?: App;
}): ExpansionHarness => {
  const collapseDefault = ref(options.collapseDefault ?? false);
  const hideTaskRewards = ref(options.hideTaskRewards ?? false);
  const routeTaskId = ref<string | undefined>(options.routeTaskId);
  const onMapView = ref(options.onMapView ?? false);
  const app = options.app ?? createApp({});
  const expansion = app.runWithContext(() =>
    useTaskCardExpansion({
      taskId: () => options.ownTaskId ?? 'task-1',
      onMapView,
      collapseByDefault: () => collapseDefault.value,
      hideTaskRewards: () => hideTaskRewards.value,
      routeTaskId: () => routeTaskId.value,
    })
  );
  const rewardsVisible = computed(
    () => expansion.taskExpanded.value && !expansion.rewardsHidden.value
  );
  return {
    taskExpanded: expansion.taskExpanded,
    rewardsVisible,
    toggleTaskVisibility: expansion.toggleTaskVisibility,
    setCollapseDefault: (value) => {
      collapseDefault.value = value;
    },
    setOnMapView: (value) => {
      onMapView.value = value;
    },
    setHideTaskRewards: (value) => {
      hideTaskRewards.value = value;
    },
    setRouteTaskId: (value) => {
      routeTaskId.value = value;
    },
  };
};
describe('useTaskCardExpansion', () => {
  it('starts expanded in compact mode when collapse-by-default is off', async () => {
    const state = createExpansionHarness({});
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('starts collapsed in compact mode when collapse-by-default is on', async () => {
    const state = createExpansionHarness({ collapseDefault: true });
    await nextTick();
    expect(state.taskExpanded.value).toBe(false);
    state.toggleTaskVisibility();
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('keeps deep-linked tasks expanded even when collapse-by-default is on', async () => {
    const state = createExpansionHarness({
      collapseDefault: true,
      routeTaskId: 'task-1',
    });
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('expands a collapsed task when it becomes deep-linked', async () => {
    const state = createExpansionHarness({ collapseDefault: true });
    await nextTick();
    expect(state.taskExpanded.value).toBe(false);
    state.setRouteTaskId('task-1');
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
    state.setRouteTaskId(undefined);
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('keeps a card collapsed when the deep link targets a different task', async () => {
    const state = createExpansionHarness({
      collapseDefault: true,
      ownTaskId: 'task-2',
      routeTaskId: 'task-1',
    });
    await nextTick();
    expect(state.taskExpanded.value).toBe(false);
    state.setRouteTaskId('task-3');
    await nextTick();
    expect(state.taskExpanded.value).toBe(false);
    state.setRouteTaskId('task-2');
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('collapses and expands cards when the preference changes', async () => {
    const state = createExpansionHarness({});
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
    state.setCollapseDefault(true);
    await nextTick();
    expect(state.taskExpanded.value).toBe(false);
    state.setCollapseDefault(false);
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('shares the bulk default while keeping card overrides independent across batches', () => {
    const app = createApp({});
    const scope = ref<string | null>('pvp:map-1');
    const tasks = ref([{ id: 'task-1' }, { id: 'task-2' }]);
    const expansion = useMapTaskExpansion(tasks, ref(null), ref(undefined), scope);
    app.provide(mapTaskExpansionKey, expansion.cards);
    const first = createExpansionHarness({ app, onMapView: true });
    expansion.toggleAll();
    const second = createExpansionHarness({ app, onMapView: true, ownTaskId: 'task-2' });
    expect(first.taskExpanded.value).toBe(false);
    expect(second.taskExpanded.value).toBe(false);
    first.toggleTaskVisibility();
    expect(first.taskExpanded.value).toBe(true);
    expect(second.taskExpanded.value).toBe(false);
    second.toggleTaskVisibility();
    expect(first.taskExpanded.value).toBe(true);
    expect(second.taskExpanded.value).toBe(true);
    expansion.toggleAll();
    expect(first.taskExpanded.value).toBe(false);
    expect(second.taskExpanded.value).toBe(false);
    scope.value = null;
    expect(first.taskExpanded.value).toBe(true);
  });
  it('stays expanded on map view regardless of the preference', async () => {
    const state = createExpansionHarness({
      collapseDefault: true,
      onMapView: true,
    });
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
  });
  it('hides rewards in compact mode when hide-rewards is on, even when expanded', async () => {
    const state = createExpansionHarness({ hideTaskRewards: true });
    await nextTick();
    expect(state.taskExpanded.value).toBe(true);
    expect(state.rewardsVisible.value).toBe(false);
  });
  it('hides rewards while collapsed and restores them on expand', async () => {
    const state = createExpansionHarness({ collapseDefault: true });
    await nextTick();
    expect(state.rewardsVisible.value).toBe(false);
    state.toggleTaskVisibility();
    await nextTick();
    expect(state.rewardsVisible.value).toBe(true);
  });
});
