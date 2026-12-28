import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, type EffectScope, effectScope } from 'vue';
import { useMapResize } from '@/composables/useMapResize';
import TaskMapDisplayCard from '@/features/tasks/TaskMapDisplayCard.vue';
import TaskMapFullscreenModal from '@/features/tasks/TaskMapFullscreenModal.vue';
import type { TaskMapView } from '@/features/tasks/taskMapView';
import type { TarkovMap } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
const getViewState = vi.hoisted(() => vi.fn(() => null));
vi.mock('@/features/maps/LeafletMap.vue', () => ({
  __esModule: true,
  default: defineComponent({
    props: {
      map: { type: Object, required: true },
      canCleanupScreenshots: Boolean,
      isFullscreen: Boolean,
      height: Number,
    },
    emits: ['toggle-fullscreen', 'objective-hover'],
    setup(_, { expose }) {
      expose({ getViewState });
    },
    template: `<div data-testid="leaflet-map" :data-cleanup="String(canCleanupScreenshots)" :data-fullscreen="String(isFullscreen)" :data-height="height">
      <button data-testid="leaflet-fullscreen" @click="$emit('toggle-fullscreen')" />
      <button data-testid="leaflet-hover" @click="$emit('objective-hover', 'task-1')" />
    </div>`,
  }),
}));
const view = (overrides: Partial<TaskMapView> = {}): TaskMapView => ({
  map: { id: 'map-1', name: 'Customs' } as TarkovMap,
  marks: [],
  raidPosition: undefined,
  taskVisibilityActions: { hideTask: vi.fn(), showOnlyTask: vi.fn() },
  showExtracts: true,
  clockEntries: [{ icon: 'i-day', period: 'day', label: 'Day', value: '12:00:00' }],
  planTasks: [],
  hiddenTaskIds: new Set(),
  taskColors: new Map(),
  reputationOptions: [],
  highlightedTaskId: null,
  lockedTaskId: null,
  ...overrides,
});
const stubs = {
  AppTooltip: { props: ['text'], template: '<div :data-tooltip="text"><slot /></div>' },
  UIcon: true,
  UAlert: { props: ['title'], template: '<div data-testid="no-map-alert">{{ title }}</div>' },
  UButton: {
    props: ['icon'],
    emits: ['click'],
    template: '<button v-bind="$attrs" :data-icon="icon" @click="$emit(\'click\')" />',
  },
  MapTaskVisibilityPanel: {
    emits: ['highlight', 'toggle-highlight-lock', 'update:minimumReputation'],
    template: `<div data-testid="visibility-panel">
      <button data-testid="panel-highlight" @click="$emit('highlight', 'task-2')" />
      <button data-testid="panel-reputation" @click="$emit('update:minimumReputation', 3)" />
    </div>`,
  },
  MapRequiredItemsSummary: {
    props: ['mapId'],
    template: '<div data-testid="required-items" :data-map="mapId" />',
  },
};
// The page owns the resize state; give it a scope so its listeners are released per test.
let resizeScope: EffectScope | undefined;
afterEach(() => resizeScope?.stop());
const mountCard = (overrides: Partial<TaskMapView> = {}, expanded = true) => {
  resizeScope = effectScope();
  return mount(TaskMapDisplayCard, {
    props: {
      view: view(overrides),
      expanded,
      canCleanupScreenshots: true,
      resize: resizeScope.run(() =>
        useMapResize({ storageKey: 'task_map_card_test_height', defaultHeight: 480 })
      )!,
      objectiveVisibility: new Map(),
      summaryTasks: [],
      minimumReputation: null,
    },
    global: { stubs },
  });
};
describe('TaskMapDisplayCard', () => {
  it('pairs both disclosure controls with the panel and emits toggle', async () => {
    const wrapper = mountCard();
    await flushPromises();
    const title = wrapper.get('[data-testid="map-panel-toggle"]');
    const collapse = wrapper.get('[data-testid="map-collapse-toggle"]');
    expect(title.text()).toContain('Customs');
    expect(collapse.attributes('aria-label')).toBe('page.tasks.map.hide_map');
    expect(collapse.attributes('data-icon')).toBe('i-mdi-chevron-up');
    await title.trigger('click');
    await collapse.trigger('click');
    expect(wrapper.emitted('toggle')).toHaveLength(2);
    expect(wrapper.get('[data-testid="map-raid-clock"]').text()).toContain('12:00:00');
    expect(wrapper.get('[data-testid="leaflet-map"]').attributes('data-height')).toBe('480');
    expect(wrapper.get('[data-testid="required-items"]').attributes('data-map')).toBe('map-1');
  });
  it('puts the resize bar below the required items and keeps it resizing the map', async () => {
    const wrapper = mountCard();
    await flushPromises();
    const bar = wrapper.get('[role="separator"]');
    const order = wrapper
      .findAll('[data-testid="leaflet-map"], [data-testid="required-items"], [role="separator"]')
      .map((part) => part.attributes('data-testid') ?? part.attributes('role'));
    expect(order).toEqual(['leaflet-map', 'required-items', 'separator']);
    await bar.trigger('keydown', { key: 'ArrowDown' });
    const height = wrapper.get('[data-testid="leaflet-map"]').attributes('data-height');
    expect(Number(height)).toBeGreaterThan(480);
  });
  it('shows the collapsed hint and show-map control while collapsed', async () => {
    const wrapper = mountCard({}, false);
    await flushPromises();
    const collapse = wrapper.get('[data-testid="map-collapse-toggle"]');
    expect(collapse.attributes('aria-label')).toBe('page.tasks.map.show_map');
    expect(collapse.attributes('data-icon')).toBe('i-mdi-chevron-down');
    expect(wrapper.text()).toContain('page.tasks.map.map_hidden_hint');
    expect(wrapper.get('#tasks-map-panel-content').attributes('style')).toContain('display: none');
  });
  it('falls back to the no-map alert without the map or item summary', async () => {
    const wrapper = mountCard({ map: null });
    await flushPromises();
    expect(wrapper.get('[data-testid="map-panel-toggle"]').text()).toContain('tasks.view.map');
    expect(wrapper.find('[data-testid="no-map-alert"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="leaflet-map"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="required-items"]').exists()).toBe(false);
  });
  it('relays map events and exposes the rendered map', async () => {
    const wrapper = mountCard();
    await flushPromises();
    await wrapper.get('[data-testid="leaflet-fullscreen"]').trigger('click');
    await wrapper.get('[data-testid="leaflet-hover"]').trigger('click');
    await wrapper.get('[data-testid="panel-highlight"]').trigger('click');
    await wrapper.get('[data-testid="panel-reputation"]').trigger('click');
    expect(wrapper.emitted('open-fullscreen')).toHaveLength(1);
    expect(wrapper.emitted('objective-hover')).toEqual([['task-1']]);
    expect(wrapper.emitted('highlight')).toEqual([['task-2']]);
    expect(wrapper.emitted('update:minimumReputation')).toEqual([[3]]);
    const exposed = wrapper.vm as unknown as { leafletMap: { getViewState: () => null } | null };
    expect(exposed.leafletMap?.getViewState).toBe(getViewState);
  });
});
describe('TaskMapFullscreenModal', () => {
  const mountModal = (overrides: Partial<TaskMapView> = {}) =>
    mount(TaskMapFullscreenModal, {
      props: { view: view(overrides), minimumReputation: null },
      global: { stubs },
    });
  it('closes from the exit button and the in-map control', async () => {
    const wrapper = mountModal();
    await flushPromises();
    expect(wrapper.get('[data-testid="map-fullscreen-overlay"]').attributes('aria-label')).toBe(
      'page.tasks.map.fullscreen_label'
    );
    const map = wrapper.get('[data-testid="leaflet-map"]');
    expect(map.attributes('data-fullscreen')).toBe('true');
    expect(map.attributes('data-cleanup')).toBe('true');
    await wrapper.get('[data-testid="map-fullscreen-exit"]').trigger('click');
    await wrapper.get('[data-testid="leaflet-fullscreen"]').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(2);
  });
  it('keeps the header but no map controls without map data', async () => {
    const wrapper = mountModal({ map: null });
    await flushPromises();
    expect(wrapper.text()).toContain('tasks.view.map');
    expect(wrapper.find('[data-testid="visibility-panel"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="leaflet-map"]').exists()).toBe(false);
  });
});
