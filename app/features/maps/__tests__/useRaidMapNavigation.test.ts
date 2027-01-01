import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, shallowRef, type EffectScope } from 'vue';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { useRaidMapNavigation } from '@/features/maps/composables/useRaidMapNavigation';
import { queueQueryWrite } from '@/utils/routeHelpers';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { RaidMapFollowMode } from '@/features/maps/utils/raidMapFollow';
import type { EftLiveRaid } from '@/utils/eft-logs/raid';
const raid = { location: 'factory4_day', raidId: 'ABC123', startedAt: 100 };
const point = { x: 1, y: 2, z: 3, heading: 0, capturedAt: 110 };
describe('shell raid map navigation', () => {
  let router: Router;
  let scope: EffectScope;
  function begin(
    mode: RaidMapFollowMode = 'screenshot',
    prepareMapEntry?: Parameters<typeof useRaidMapNavigation>[3]
  ) {
    const activeRaid = shallowRef<EftLiveRaid | null>(raid);
    const session = {
      autoSwitchMode: ref(mode),
      confirmedMapId: ref<string | undefined>('factory'),
      position: shallowRef<RaidPositionSession['position']['value']>(null),
      consumeMapTrigger: vi.fn(() => true),
    };
    scope.run(() => useRaidMapNavigation(router, session, () => activeRaid.value, prepareMapEntry));
    return { activeRaid, session };
  }
  async function settleNavigation() {
    await nextTick();
    await queueQueryWrite(() => undefined);
    await flushPromises();
  }
  beforeEach(() => {
    const component = { template: '<div />' };
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        '/',
        '/tasks',
        '/tasks/maps',
        '/tasks/graph',
        '/settings',
        '/hideout',
        '/storyline',
      ].map((path) => ({
        path,
        component,
      })),
    });
    scope = effectScope();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    localStorage.setItem(STORAGE_KEYS.tasksMapPanelExpanded, 'false');
  });
  afterEach(() => {
    scope.stop();
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.tasksMapPanelExpanded);
  });
  it('opens the raid map from Dashboard and keeps the screenshot for the marker', async () => {
    await router.push('/');
    const { session } = begin();
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.fullPath).toBe('/tasks/maps?map=factory');
    expect(session.position.value).toBe(point);
    expect(localStorage.getItem(STORAGE_KEYS.tasksMapPanelExpanded)).toBe('true');
  });
  it('replaces a wrong Maps selection without losing the active filters or capture', async () => {
    await router.push('/tasks/maps?map=woods&status=completed#map');
    const { session } = begin();
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.fullPath).toBe('/tasks/maps?map=factory&status=completed#map');
    expect(session.position.value).toBe(point);
  });
  it.each(['/tasks', '/tasks/graph', '/settings', '/hideout', '/storyline'])(
    'opens the raid map from %s on a fresh screenshot',
    async (path) => {
      await router.push(path);
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      const { session } = begin();
      await settleNavigation();
      expect(router.currentRoute.value.path).toBe(path);
      session.position.value = point;
      await settleNavigation();
      expect(router.currentRoute.value.fullPath).toBe('/tasks/maps?map=factory');
      expect(session.position.value).toBe(point);
    }
  );
  it('keeps the screenshot handoff if entering Maps requires a new document', async () => {
    await router.push('/tasks');
    router.beforeEach((to) => (to.path === '/tasks/maps' ? false : undefined));
    const clearHandoff = vi.fn();
    const prepareMapEntry = vi.fn(async () => clearHandoff);
    const { session } = begin('screenshot', prepareMapEntry);
    session.position.value = point;
    await settleNavigation();
    expect(prepareMapEntry).toHaveBeenCalledExactlyOnceWith('factory');
    expect(clearHandoff).not.toHaveBeenCalled();
  });
  it('only opens a collapsed panel when already on the raid map', async () => {
    await router.push('/tasks/maps?map=factory');
    const replace = vi.spyOn(router, 'replace');
    const { session } = begin();
    session.position.value = point;
    await settleNavigation();
    expect(replace).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEYS.tasksMapPanelExpanded)).toBe('true');
  });
  it('does not navigate a hidden Tracker tab', async () => {
    await router.push('/tasks/maps?map=woods');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const { session } = begin();
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('woods');
    expect(session.consumeMapTrigger).not.toHaveBeenCalled();
  });
  it('opens the raid map once visible after a screenshot was read behind the game', async () => {
    await router.push('/tasks/maps?map=woods');
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { session } = begin();
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('woods');
    hidden.mockReturnValue(false);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('factory');
  });
  it('does not retry the raid-start switch when the tab becomes visible', async () => {
    await router.push('/settings');
    const { session } = begin('raid_start');
    await router.push('/');
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    expect(session.consumeMapTrigger).not.toHaveBeenCalled();
  });
  it('waits when the tab becomes hidden during the handoff and resumes once seen', async () => {
    await router.push('/');
    const clearHandoff = vi.fn();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const setHidden = (isHidden: boolean) => {
      hidden.mockReturnValue(isHidden);
      state.mockReturnValue(isHidden ? 'hidden' : 'visible');
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const prepareMapEntry = vi.fn(async () => {
      if (prepareMapEntry.mock.calls.length === 1) setHidden(true);
      return clearHandoff;
    });
    const { session } = begin('screenshot', prepareMapEntry);
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    expect(clearHandoff).toHaveBeenCalledOnce();
    // Other tabs saw the first claim, so a second one would be refused.
    session.consumeMapTrigger.mockReturnValue(false);
    setHidden(false);
    await settleNavigation();
    expect(router.currentRoute.value.fullPath).toBe('/tasks/maps?map=factory');
  });
  it.each([
    ['screenshot', '/storyline'],
    ['raid_start', '/tasks/maps?map=woods'],
  ] as const)('holds a %s event for a covered tab until it is seen again', async (mode, path) => {
    await router.push(path);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { activeRaid, session } = begin(mode);
    activeRaid.value = { ...raid, startedAt: 105 };
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.fullPath).toBe(path);
    hidden.mockReturnValue(false);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settleNavigation();
    expect(router.currentRoute.value.fullPath).toBe('/tasks/maps?map=factory');
    expect(session.consumeMapTrigger).toHaveBeenCalledOnce();
  });
  it('drops an event held for a covered tab once the raid ends', async () => {
    await router.push('/storyline');
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { activeRaid, session } = begin();
    session.position.value = point;
    await settleNavigation();
    activeRaid.value = null;
    await settleNavigation();
    hidden.mockReturnValue(false);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/storyline');
  });
  it('never navigates when the option is off', async () => {
    await router.push('/');
    const { activeRaid, session } = begin('off');
    activeRaid.value = { ...raid, startedAt: 105 };
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    expect(session.consumeMapTrigger).not.toHaveBeenCalled();
  });
  it.each(['/settings', '/storyline', '/tasks'])(
    'keeps the raid-start mode scoped to Dashboard or Maps, not %s',
    async (page) => {
      await router.push(page);
      const { activeRaid } = begin('raid_start');
      activeRaid.value = { ...raid, startedAt: 105 };
      await settleNavigation();
      expect(router.currentRoute.value.path).toBe(page);
    }
  );
  it('waits for an active matched raid and ignores a screenshot older than the raid', async () => {
    await router.push('/');
    const { activeRaid, session } = begin();
    activeRaid.value = null;
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    session.position.value = { ...point, capturedAt: 99 };
    session.confirmedMapId.value = undefined;
    activeRaid.value = raid;
    await settleNavigation();
    session.confirmedMapId.value = 'factory';
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    session.position.value = point;
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('factory');
  });
  it('does not replay an existing marker when screenshot mode is enabled', async () => {
    await router.push('/');
    const { session } = begin('off');
    session.position.value = point;
    await settleNavigation();
    session.autoSwitchMode.value = 'screenshot';
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/');
    session.position.value = { ...point, capturedAt: 120 };
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('factory');
  });
  it('still opens the confirmed map on raid start without requiring a screenshot', async () => {
    await router.push('/');
    const { activeRaid } = begin('raid_start');
    activeRaid.value = { ...raid, startedAt: 105 };
    await settleNavigation();
    expect(router.currentRoute.value.query.map).toBe('factory');
  });
  it('cancels a queued jump after the raid ends or the user leaves the originating page', async () => {
    await router.push('/');
    const { activeRaid, session } = begin();
    const delayed = Promise.withResolvers<undefined>();
    const queued = queueQueryWrite(() => delayed.promise);
    session.position.value = point;
    await nextTick();
    await router.push('/settings');
    activeRaid.value = null;
    delayed.resolve(undefined);
    await queued;
    await settleNavigation();
    expect(router.currentRoute.value.path).toBe('/settings');
    expect(localStorage.getItem(STORAGE_KEYS.tasksMapPanelExpanded)).toBe('false');
  });
});
