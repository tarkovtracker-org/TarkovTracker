import { mount } from '@vue/test-utils';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, nextTick, ref } from 'vue';
import type { LeafletMapRef, UseMapObjectivePopupReturn } from '@/composables/useMapObjectivePopup';
import type { ObjectiveGPSInfo } from '@/types/tarkov';
const POINT = { x: 1, y: 0, z: 1 };
const warn = vi.hoisted(() => vi.fn());
vi.mock('@/utils/logger', () => ({
  logger: { warn, error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
const createMetadataStore = (
  objectives: Array<{
    id: string;
    taskId?: string;
    zones?: Array<{ map?: { id?: string }; position?: typeof POINT }>;
    possibleLocations?: Array<{ map?: { id?: string }; positions?: (typeof POINT)[] }>;
  }> = [],
  objectiveMaps: Record<string, Array<{ objectiveID: string; mapID: string }>> = {},
  objectiveGPS: Record<string, ObjectiveGPSInfo[]> = {}
) => ({
  mapsWithSvg: [{ id: 'factory', mergedIds: ['factory', 'night-factory'] }],
  objectives,
  objectiveMaps,
  objectiveGPS,
});
const createPreferencesStore = (mapView = 'customs') => {
  const normalizeMapView = (value: unknown): string => {
    const candidate =
      typeof value === 'string'
        ? value
        : value && typeof value === 'object' && 'value' in value
          ? (value as { value?: unknown }).value
          : null;
    return typeof candidate === 'string' && candidate.length > 0 ? candidate : 'all';
  };
  let taskMapView = normalizeMapView(mapView);
  return {
    get getTaskMapView() {
      return normalizeMapView(taskMapView);
    },
    setTaskMapView: vi.fn((nextMapView: string) => {
      taskMapView = normalizeMapView(nextMapView);
    }),
  };
};
const mockSetup = (options?: {
  objectives?: Parameters<typeof createMetadataStore>[0];
  objectiveMaps?: Parameters<typeof createMetadataStore>[1];
  objectiveGPS?: Parameters<typeof createMetadataStore>[2];
  mapView?: string;
  activateResult?: boolean | (() => boolean);
}) => {
  const metadataStore = createMetadataStore(
    options?.objectives ?? [],
    options?.objectiveMaps ?? {},
    options?.objectiveGPS ?? {}
  );
  const preferencesStore = createPreferencesStore(options?.mapView ?? 'customs');
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => metadataStore,
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  const rawResult = options?.activateResult;
  const activateResultFn: (id: string) => boolean =
    typeof rawResult === 'function' ? rawResult : () => rawResult ?? false;
  const activateObjectivePopup =
    vi.fn<(id: string, options?: { zoom?: boolean }) => boolean>(activateResultFn);
  const closeActivePopup = vi.fn();
  const leafletMapRef = ref<LeafletMapRef | null>({
    activateObjectivePopup,
    closeActivePopup,
  });
  const mapContainerRef = ref<HTMLElement | null>(document.createElement('div'));
  return { leafletMapRef, mapContainerRef, activateObjectivePopup, preferencesStore };
};
const setupComposable = async (
  mocks: ReturnType<typeof mockSetup>
): Promise<{ result: UseMapObjectivePopupReturn; wrapper: ReturnType<typeof mount> }> => {
  const { useMapObjectivePopup } = await import('@/composables/useMapObjectivePopup');
  let result: UseMapObjectivePopupReturn | null = null;
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useMapObjectivePopup({
          leafletMapRef: mocks.leafletMapRef,
          mapContainerRef: mocks.mapContainerRef,
        });
        return () => null;
      },
    })
  );
  await nextTick();
  if (!result) {
    throw new Error('useMapObjectivePopup failed to initialize');
  }
  return { result, wrapper };
};
describe('useMapObjectivePopup', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  describe('activateObjectivePopupWithRetry (via jumpToMapObjective)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    it.each([
      { shows: 'the objective', mapView: 'lab-dark', maps: ['lab', 'lab-dark'], switches: [] },
      { shows: 'a merged variant', mapView: 'factory', maps: ['night-factory'], switches: [] },
      { shows: 'nothing of it', mapView: 'customs', maps: ['lab', 'lab-dark'], switches: ['lab'] },
      { shows: 'all maps', mapView: 'all', maps: ['lab', 'lab-dark'], switches: ['lab'] },
    ])('switches maps only when needed: open map shows $shows', async (scenario) => {
      const mocks = mockSetup({
        objectives: [
          {
            id: 'drive',
            taskId: 'employee',
            possibleLocations: scenario.maps.map((id) => ({ map: { id }, positions: [POINT] })),
          },
        ],
        mapView: scenario.mapView,
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      const jump = result.jumpToMapObjective('drive');
      await vi.runAllTimersAsync();
      await jump;
      expect(mocks.preferencesStore.setTaskMapView.mock.calls.flat()).toEqual(scenario.switches);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledWith('drive', { zoom: true });
      wrapper.unmount();
    });
    it('stops retrying on first success', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 1, y: 2 }] },
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      result.jumpToMapObjective('obj-1');
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledWith('obj-1', { zoom: true });
      await vi.advanceTimersByTimeAsync(1000);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      result.cleanup();
      wrapper.unmount();
    });
    it('stops retrying after max attempts and warns', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 1, y: 2 }] },
        activateResult: false,
      });
      const { result, wrapper } = await setupComposable(mocks);
      result.jumpToMapObjective('obj-1');
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(150);
      }
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(6);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to activate popup for objective obj-1 after 6 attempts')
      );
      result.cleanup();
      wrapper.unmount();
    });
    it('retries until success within max attempts', async () => {
      let callCount = 0;
      const mocks = mockSetup({
        objectives: [{ id: 'obj-2', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-2', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-2', x: 1, y: 2 }] },
        activateResult: () => {
          callCount++;
          return callCount >= 3;
        },
      });
      const { result, wrapper } = await setupComposable(mocks);
      result.jumpToMapObjective('obj-2');
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(500);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(3);
      result.cleanup();
      wrapper.unmount();
    });
    it('clears all pending timers on cleanup', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 1, y: 2 }] },
        activateResult: false,
      });
      const { result, wrapper } = await setupComposable(mocks);
      result.jumpToMapObjective('obj-1');
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      result.cleanup();
      await vi.advanceTimersByTimeAsync(1500);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
  });
  describe('jumpToMapObjective map resolution', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    it('skips a listed map without a complete GPS point', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'woods' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 10 }] },
      });
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('obj-1');
      expect(mocks.preferencesStore.setTaskMapView).not.toHaveBeenCalled();
      expect(mocks.activateObjectivePopup).not.toHaveBeenCalled();
      wrapper.unmount();
    });
    it('switches map when objective is on a different map', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'woods' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 0, y: 0 }] },
        mapView: 'customs',
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('obj-1');
      expect(mocks.preferencesStore.setTaskMapView).toHaveBeenCalledWith('woods');
      result.cleanup();
      wrapper.unmount();
    });
    it('does not switch map when objective is on the current map', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 1, y: 2 }] },
        mapView: 'customs',
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('obj-1');
      expect(mocks.preferencesStore.setTaskMapView).not.toHaveBeenCalled();
      result.cleanup();
      wrapper.unmount();
    });
    it('ignores stale delayed jumps when a newer objective is selected', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const mocks = mockSetup({
        objectives: [
          { id: 'obj-a', taskId: 'task-1' },
          { id: 'obj-b', taskId: 'task-1' },
        ],
        objectiveGPS: {
          'task-1': [
            { objectiveID: 'obj-a', x: 1, y: 2 },
            { objectiveID: 'obj-b', x: 3, y: 4 },
          ],
        },
        objectiveMaps: {
          'task-1': [
            { objectiveID: 'obj-a', mapID: 'woods' },
            { objectiveID: 'obj-b', mapID: 'woods' },
          ],
        },
        mapView: 'customs',
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      const firstJump = result.jumpToMapObjective('obj-a');
      const secondJump = result.jumpToMapObjective('obj-b');
      await secondJump;
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledWith('obj-b', { zoom: true });
      await vi.advanceTimersByTimeAsync(100);
      await firstJump;
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      result.cleanup();
      wrapper.unmount();
    });
    it('uses zone map ID when available', async () => {
      const mocks = mockSetup({
        objectives: [
          { id: 'obj-z', taskId: 'task-1', zones: [{ map: { id: 'factory' }, position: POINT }] },
        ],
        mapView: 'customs',
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('obj-z');
      expect(mocks.preferencesStore.setTaskMapView).toHaveBeenCalledWith('factory');
      result.cleanup();
      wrapper.unmount();
    });
    it('uses possibleLocations map ID as fallback', async () => {
      const mocks = mockSetup({
        objectives: [
          {
            id: 'obj-p',
            taskId: 'task-1',
            zones: [],
            possibleLocations: [{ map: { id: 'interchange' }, positions: [POINT] }],
          },
        ],
        mapView: 'customs',
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('obj-p');
      expect(mocks.preferencesStore.setTaskMapView).toHaveBeenCalledWith('interchange');
      result.cleanup();
      wrapper.unmount();
    });
  });
  describe('jumpToMapObjective scrolling', () => {
    const scrollPageTo = (scrollY: number) => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY });
    };
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
    });
    afterEach(() => {
      vi.useRealTimers();
      scrollPageTo(0);
    });
    it.each(['scroll', 'map switch'])('cancels the old retry before a new %s', async (delay) => {
      const mocks = mockSetup({
        objectives: [
          { id: 'second', taskId: 'task', zones: [{ map: { id: 'woods' }, position: POINT }] },
        ],
        mapView: delay === 'scroll' ? 'woods' : 'customs',
        activateResult: true,
      });
      mocks.activateObjectivePopup.mockReturnValueOnce(false);
      const { result, wrapper } = await setupComposable(mocks);
      await result.jumpToMapObjective('first');
      // The first retry is due in 50 ms, before the second jump can open its popup.
      await vi.advanceTimersByTimeAsync(100);
      if (delay === 'scroll') scrollPageTo(500);
      const second = result.jumpToMapObjective('second');
      await vi.runAllTimersAsync();
      await second;
      expect(mocks.activateObjectivePopup.mock.calls.map(([id]) => id)).toEqual([
        'first',
        'second',
      ]);
      wrapper.unmount();
    });
    it('scrolls to the map before opening the popup when the page is scrolled down', async () => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        objectiveMaps: { 'task-1': [{ objectiveID: 'obj-1', mapID: 'customs' }] },
        objectiveGPS: { 'task-1': [{ objectiveID: 'obj-1', x: 1, y: 2 }] },
        activateResult: true,
      });
      const scrollIntoView = vi.fn();
      mocks.mapContainerRef.value!.scrollIntoView = scrollIntoView;
      const { result, wrapper } = await setupComposable(mocks);
      scrollPageTo(500);
      await result.jumpToMapObjective('obj-1');
      expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        behavior: 'smooth',
        block: 'start',
      });
      expect(mocks.activateObjectivePopup).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledExactlyOnceWith('obj-1', { zoom: true });
      result.cleanup();
      wrapper.unmount();
    });
    it.each([0, 500])('moves only as far as the map needs from scroll %i', async (scrollY) => {
      const mocks = mockSetup({
        objectives: [{ id: 'obj-1', taskId: 'task-1' }],
        activateResult: true,
      });
      const map = document.createElement('div');
      map.className = 'leaflet-container';
      map.scrollIntoView = vi.fn();
      const scrollCard = vi.fn();
      mocks.mapContainerRef.value!.scrollIntoView = scrollCard;
      mocks.mapContainerRef.value!.append(map);
      const { result, wrapper } = await setupComposable(mocks);
      scrollPageTo(scrollY);
      await result.jumpToMapObjective('obj-1');
      expect(map.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        behavior: 'smooth',
        block: 'nearest',
      });
      expect(scrollCard).not.toHaveBeenCalled();
      result.cleanup();
      wrapper.unmount();
    });
    it('drops a delayed popup once a newer jump starts or the map unmounts', async () => {
      const mocks = mockSetup({
        objectives: [
          { id: 'obj-a', taskId: 'task-1' },
          { id: 'obj-b', taskId: 'task-1' },
        ],
        activateResult: true,
      });
      const { result, wrapper } = await setupComposable(mocks);
      scrollPageTo(500);
      await result.jumpToMapObjective('obj-a');
      await result.jumpToMapObjective('obj-b');
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledExactlyOnceWith('obj-b', { zoom: true });
      await result.jumpToMapObjective('obj-a');
      result.cleanup();
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.activateObjectivePopup).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
  });
});
