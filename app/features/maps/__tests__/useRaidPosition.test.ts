import { webcrypto } from 'node:crypto';
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive, ref, shallowRef } from 'vue';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import {
  provideAppRaidPosition,
  useAppRaidPosition,
} from '@/features/maps/composables/useAppRaidPosition';
import { useRaidPosition } from '@/features/maps/composables/useRaidPosition';
import { createRaidScreenshotProof } from '@/features/maps/utils/raidScreenshotHandoff';
import { parseRaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
import { queueQueryWrite } from '@/utils/routeHelpers';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { ScreenshotDirectory } from '@/features/maps/composables/useRememberedRaidFolder';
import type { TarkovMap } from '@/types/tarkov';
import type { EftLiveRaid } from '@/utils/eft-logs/raid';
let testRouter: Router | undefined;
mockNuxtImport('useRouter', () => () => testRouter ?? useNuxtApp().$router);
const liveLogs = reactive({ currentRaid: null as EftLiveRaid | null });
const customs = { id: 'customs', nameId: 'bigmap', name: 'Customs' } as TarkovMap;
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({
  useEftLogLiveSyncStore: () => liveLogs,
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ maps: [customs], mapsWithSvg: [customs], currentGameMode: 'pvp' }),
}));
const stored = vi.hoisted(() => ({
  folder: null as ScreenshotDirectory | null,
  watchEnabled: false,
}));
vi.mock('@/features/maps/composables/useRememberedRaidFolder', () => ({
  useRememberedRaidFolder() {
    const directory = shallowRef<ScreenshotDirectory | null>(null);
    const watchEnabled = ref(stored.watchEnabled);
    const load = async () => {
      directory.value = stored.folder;
      return directory.value;
    };
    const setWatchEnabled = (enabled: boolean) => {
      stored.watchEnabled = enabled;
      watchEnabled.value = enabled;
    };
    return {
      directory,
      watchEnabled,
      load,
      busy: ref(false),
      error: ref(null),
      setWatchEnabled,
      remember: async (folder: ScreenshotDirectory) => {
        stored.folder = folder;
        await load();
      },
      forget: async () => {
        stored.folder = null;
        setWatchEnabled(false);
        await load();
      },
    };
  },
}));
const firstName =
  '2026-12-03[14-32]_-31.94, -1.16, 30.08_0.00000, 0.70711, 0.00000, 0.70711_13.12 (0).png';
const secondName =
  '2026-12-03[14-32]_51.30, 4.25, -7.90_0.00000, 0.00000, 0.00000, 1.00000 (10).png';
const plainName = '2026-12-03[14-32] (0).png';
describe('EFT screenshot filenames', () => {
  it('accepts a screenshot with an extra camera field and reads its heading', () => {
    const position = parseRaidScreenshotPosition(firstName);
    expect(position).toMatchObject({ x: -31.94, y: -1.16, z: 30.08 });
    expect(position?.heading).toBeCloseTo(Math.PI / 2);
  });
  it('preserves horizontal heading when the camera pitches', () => {
    const name = '2026-12-03[14-32]_10.00, 0.00, 20.00_0.46194, 0.33141, -0.19134, 0.80010 (0).png';
    expect(parseRaidScreenshotPosition(name)?.heading).toBeCloseTo(Math.PI / 4, 4);
  });
  it('accepts the format without the extra field and skips unrelated filenames', () => {
    expect(parseRaidScreenshotPosition(secondName)).toEqual({
      x: 51.3,
      y: 4.25,
      z: -7.9,
      heading: 0,
    });
    expect(parseRaidScreenshotPosition(plainName)).toBeNull();
    expect(parseRaidScreenshotPosition(`copy of ${firstName}`)).toBeNull();
    expect(parseRaidScreenshotPosition(secondName.replace('1.00000', '0.00000'))).toBeNull();
  });
});
describe('read-only raid position session', () => {
  let session: ReturnType<typeof useRaidPosition>;
  let wrapper: VueWrapper;
  let entries: ReturnType<typeof fakeFile>[];
  const values = vi.fn(async function* () {
    yield* entries;
  });
  const queryPermission = vi.fn<NonNullable<ScreenshotDirectory['queryPermission']>>();
  const requestPermission = vi.fn<ScreenshotDirectory['requestPermission']>();
  const removeEntry = vi.fn(async (_name: string) => undefined);
  const getFileHandle = vi.fn(async (name: string) => entries.find((file) => file.name === name));
  const screenshots = {
    values,
    removeEntry,
    getFileHandle,
    queryPermission,
    requestPermission,
    isSameEntry: vi.fn(async () => true),
    name: 'Screenshots',
    kind: 'directory',
  } as unknown as ScreenshotDirectory;
  const picker = vi.fn(async () => screenshots);
  function fakeFile(name: string, lastModified = Date.now()) {
    const completePngTail = Uint8Array.of(0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130);
    return {
      kind: 'file',
      name,
      isSameEntry: vi.fn(async () => true),
      getFile: vi.fn(async () => ({
        lastModified,
        size: 200,
        slice: () => ({ arrayBuffer: async () => completePngTail.buffer }),
      })),
    };
  }
  function mountSession() {
    return mount(
      defineComponent({
        setup() {
          session = useRaidPosition();
          return () => h('div');
        },
      })
    );
  }
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 14, 31, 59, 950));
    localStorage.removeItem(STORAGE_KEYS.raidPositionFollow);
    localStorage.removeItem(STORAGE_KEYS.raidMapLastTrigger);
    entries = [];
    stored.folder = null;
    stored.watchEnabled = false;
    picker.mockClear();
    values.mockClear();
    removeEntry.mockClear();
    getFileHandle.mockClear();
    queryPermission.mockReset().mockResolvedValue('prompt');
    requestPermission.mockReset().mockResolvedValue('granted');
    vi.stubGlobal('showDirectoryPicker', picker);
    vi.stubGlobal('crypto', webcrypto);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    wrapper = mountSession();
    await nextTick();
    session.setScreenshotCleanupMapVisible(true);
  });
  afterEach(() => {
    wrapper.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  async function plotLatest() {
    const point = session.position.value;
    expect(point).not.toBeNull();
    session.onScreenshotPlotted(point!, () => true);
    await flushPromises();
  }
  it('keeps captures read-only until separately opted in, and removes only the fresh plotted file', async () => {
    await session.start();
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ mode: 'read' }));
    await vi.advanceTimersByTimeAsync(500);
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(500);
    await plotLatest();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(removeEntry).not.toHaveBeenCalled();
    await session.enableScreenshotCleanup();
    expect(requestPermission).toHaveBeenCalledExactlyOnceWith({ mode: 'readwrite' });
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_100);
    const freshName = secondName.replace('[14-32]', '[14-33]');
    entries.push(fakeFile(plainName), fakeFile(freshName));
    await vi.advanceTimersByTimeAsync(500);
    expect(removeEntry).not.toHaveBeenCalled();
    await plotLatest();
    await plotLatest();
    expect(removeEntry).toHaveBeenCalledExactlyOnceWith(freshName);
    expect(session.position.value?.x).toBe(51.3);
  });
  it('keeps captures made while the map was collapsed even when reopened before the next scan', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    session.setScreenshotCleanupMapVisible(false);
    await vi.advanceTimersByTimeAsync(100);
    entries.push(fakeFile(firstName));
    session.setScreenshotCleanupMapVisible(true);
    await vi.advanceTimersByTimeAsync(400);
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    const visibleFilename = secondName.replace('[14-32]', '[14-33]');
    entries.push(fakeFile(visibleFilename));
    await vi.advanceTimersByTimeAsync(500);
    await plotLatest();
    expect(removeEntry).toHaveBeenCalledExactlyOnceWith(visibleFilename);
  });
  it('keeps a screenshot captured before opt-in even if it was resaved just now', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    const olderName = firstName.replace('[14-32]', '[14-30]');
    await vi.advanceTimersByTimeAsync(100);
    entries.push(fakeFile(olderName));
    await vi.advanceTimersByTimeAsync(400);
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    expect(session.screenshotCleanupStatus.value).toBe('active');
  });
  it('keeps a capture from a minute that overlaps the opt-in', async () => {
    await session.start();
    await vi.advanceTimersByTimeAsync(100);
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(300);
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
  });
  it('keeps a file that changed after capture and an unfinished PNG', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    const changed = fakeFile(firstName);
    const incomplete = fakeFile(secondName);
    entries.push(changed);
    await vi.advanceTimersByTimeAsync(400);
    changed.getFile.mockResolvedValue({ ...(await changed.getFile()), size: 101 });
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    incomplete.getFile.mockResolvedValue({
      ...(await incomplete.getFile()),
      slice: () => ({ arrayBuffer: async () => new Uint8Array(12).buffer }),
    });
    entries.push(incomplete);
    await vi.advanceTimersByTimeAsync(500);
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
  });
  it('keeps tracking when write permission is refused and ignores a late grant after stop', async () => {
    await session.start();
    requestPermission.mockResolvedValueOnce('denied');
    await session.enableScreenshotCleanup();
    expect(session.screenshotCleanupStatus.value).toBe('error');
    expect(session.status.value).toBe('watching');
    let grant: (value: PermissionState) => void = () => {};
    requestPermission.mockReturnValueOnce(new Promise((resolve) => (grant = resolve)));
    const enabling = session.enableScreenshotCleanup();
    expect(session.screenshotCleanupStatus.value).toBe('authorizing');
    session.stop();
    grant('granted');
    await enabling;
    expect(session.screenshotCleanupStatus.value).toBe('off');
    expect(removeEntry).not.toHaveBeenCalled();
  });
  it('cancels a queued removal when cleanup is turned off during file validation', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    const capture = fakeFile(firstName);
    entries.push(capture);
    await vi.advanceTimersByTimeAsync(400);
    const check = Promise.withResolvers<Awaited<ReturnType<typeof capture.getFile>>>();
    capture.getFile.mockReturnValueOnce(check.promise);
    session.onScreenshotPlotted(session.position.value!, () => true);
    session.disableScreenshotCleanup();
    check.resolve(await capture.getFile());
    await flushPromises();
    expect(removeEntry).not.toHaveBeenCalled();
    expect(session.status.value).toBe('watching');
  });
  it('keeps the file when the map hides before validation finishes', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    const capture = fakeFile(firstName);
    entries.push(capture);
    await vi.advanceTimersByTimeAsync(400);
    const check = Promise.withResolvers<Awaited<ReturnType<typeof capture.getFile>>>();
    capture.getFile.mockReturnValueOnce(check.promise);
    let mapVisible = true;
    session.onScreenshotPlotted(session.position.value!, () => mapVisible);
    mapVisible = false;
    check.resolve(await capture.getFile());
    await flushPromises();
    expect(removeEntry).not.toHaveBeenCalled();
    expect(session.screenshotCleanupStatus.value).toBe('active');
  });
  it('retains a transiently unreadable capture without disarming cleanup for later files', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    const capture = fakeFile(firstName);
    entries.push(capture);
    await vi.advanceTimersByTimeAsync(400);
    capture.getFile.mockRejectedValueOnce(new DOMException('File busy', 'NotReadableError'));
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    expect(session.screenshotCleanupStatus.value).toBe('active');
    entries.push(fakeFile(secondName));
    await vi.advanceTimersByTimeAsync(500);
    await plotLatest();
    expect(removeEntry).toHaveBeenCalledExactlyOnceWith(secondName);
  });
  it('turns off only cleanup if removal is no longer allowed', async () => {
    await session.start();
    await session.enableScreenshotCleanup();
    await vi.advanceTimersByTimeAsync(100);
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(400);
    removeEntry.mockRejectedValueOnce(new DOMException('Revoked', 'NotAllowedError'));
    await plotLatest();
    expect(session.screenshotCleanupStatus.value).toBe('error');
    expect(session.status.value).toBe('watching');
    expect(session.position.value?.x).toBe(-31.94);
  });
  it('restores only a unique matching file after document navigation and keeps it across scans', async () => {
    const mtime = Date.now() - 500;
    entries.push(fakeFile(firstName, mtime), fakeFile(secondName, mtime + 1));
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value).toBeNull();
    const proof = await createRaidScreenshotProof({
      name: firstName,
      capturedAt: mtime,
      size: 200,
    });
    await session.enableScreenshotCleanup();
    await session.restoreScreenshotAt({ capturedAt: mtime, proof }, () => true);
    expect(session.position.value).toMatchObject({ x: -31.94, capturedAt: mtime });
    await plotLatest();
    expect(removeEntry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value).toMatchObject({ x: -31.94, capturedAt: mtime });
  });
  it('keeps the map clear when another screenshot replaced the original at the same timestamp', async () => {
    const mtime = Date.now() - 500;
    const original = fakeFile(firstName, mtime);
    entries.push(fakeFile(secondName, mtime));
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    const proof = await createRaidScreenshotProof({
      name: firstName,
      capturedAt: mtime,
      size: 200,
    });
    await session.restoreScreenshotAt({ capturedAt: mtime, proof }, () => true);
    expect(session.position.value).toBeNull();
    entries = [original];
    await session.restoreScreenshotAt({ capturedAt: mtime, proof }, () => false);
    expect(session.position.value).toBeNull();
  });
  it.each(['/tasks/maps?map=woods', '/settings'])(
    'opens Customs from %s after detecting a fresh EFT capture',
    async (path) => {
      wrapper.unmount();
      const component = { template: '<div />' };
      const router = createRouter({
        history: createMemoryHistory(),
        routes: ['/tasks/maps', '/settings'].map((path) => ({ path, component })),
      });
      await router.push(path);
      testRouter = router;
      wrapper = mount(
        defineComponent({
          setup() {
            session = provideAppRaidPosition();
            return () => h('div');
          },
        }),
        { global: { plugins: [router] } }
      );
      try {
        session.setAutoSwitchMode('screenshot');
        await session.start();
        liveLogs.currentRaid = { location: 'bigmap', raidId: 'ABC123', startedAt: Date.now() };
        await vi.advanceTimersByTimeAsync(500);
        expect(router.currentRoute.value.fullPath).toBe(path);
        entries.push(fakeFile(firstName));
        await vi.advanceTimersByTimeAsync(500);
        await nextTick();
        // Entering Maps from Settings can await the screenshot handoff in this queue.
        await queueQueryWrite(() => undefined);
        expect(router.currentRoute.value.query.map).toBe('customs');
        expect(session.position.value).toMatchObject({ x: -31.94, y: -1.16, z: 30.08 });
      } finally {
        testRouter = undefined;
        liveLogs.currentRaid = null;
        session.setAutoSwitchMode('off');
      }
    }
  );
  it('keeps one connected session across map-page remounts and clears a different map', async () => {
    wrapper.unmount();
    const mapMounted = ref(true);
    const currentMap = ref('map-a');
    const sessions: RaidPositionSession[] = [];
    const MapPage = defineComponent({
      setup() {
        const view = useAppRaidPosition();
        view.scopeToMap(currentMap.value);
        sessions.push(view);
        return () => h('div');
      },
    });
    wrapper = mount(
      defineComponent({
        setup() {
          session = provideAppRaidPosition();
          return () => (mapMounted.value ? h(MapPage) : h('span'));
        },
      })
    );
    await session.start();
    session.setFollow(true);
    await vi.advanceTimersByTimeAsync(0);
    mapMounted.value = false;
    await nextTick();
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(-31.94);
    mapMounted.value = true;
    await nextTick();
    expect(sessions[0]).toBe(sessions[1]);
    expect(picker).toHaveBeenCalledTimes(1);
    expect(session.status.value).toBe('watching');
    expect(session.follow.value).toBe(true);
    expect(session.position.value?.x).toBe(-31.94);
    mapMounted.value = false;
    currentMap.value = 'map-b';
    await nextTick();
    mapMounted.value = true;
    await nextTick();
    expect(session.position.value).toBeNull();
    expect(session.status.value).toBe('watching');
  });
  it('keeps the raid screenshot during an automatic map change and ignores a repeated trigger', async () => {
    session.scopeToMap('manual-map');
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(-31.94);
    expect(session.consumeMapTrigger('screenshot:raid:100')).toBe(true);
    session.scopeToMap('detected-map', true);
    session.scopeToMap('detected-map');
    expect(session.position.value?.x).toBe(-31.94);
    expect(session.consumeMapTrigger('screenshot:raid:100')).toBe(false);
    session.startRaidAt(Date.now() + 1);
    expect(session.position.value).toBeNull();
    expect(session.status.value).toBe('watching');
  });
  it('lets only one Tracker tab answer a raid event', () => {
    const firstTab = session;
    const secondTab = mountSession();
    expect(session).not.toBe(firstTab);
    expect(firstTab.consumeMapTrigger('raid:one:100')).toBe(true);
    expect(session.consumeMapTrigger('raid:one:100')).toBe(false);
    expect(session.consumeMapTrigger('raid:two:200')).toBe(true);
    secondTab.unmount();
  });
  it('does not reopen the map for a screenshot another tab answered before a newer one', () => {
    const firstTab = session;
    const secondTab = mountSession();
    expect(firstTab.consumeMapTrigger('screenshot:one:100')).toBe(true);
    expect(firstTab.consumeMapTrigger('screenshot:one:200')).toBe(true);
    expect(session.consumeMapTrigger('screenshot:one:100')).toBe(false);
    expect(session.consumeMapTrigger('screenshot:one:300')).toBe(true);
    expect(session.consumeMapTrigger('screenshot:two:50')).toBe(true);
    secondTab.unmount();
  });
  it('requests read access, ignores old and unrelated files, and shows the newest capture', async () => {
    const old = fakeFile(firstName, Date.now() - 1);
    entries.push(old);
    await session.start();
    expect(picker).toHaveBeenCalledExactlyOnceWith({
      mode: 'read',
      startIn: 'documents',
      id: 'tarkov-screenshots',
    });
    expect(stored.folder).toBeNull();
    expect(session.status.value).toBe('watching');
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value).toBeNull();
    expect(old.getFile).toHaveBeenCalledTimes(1);
    const unrelated = fakeFile(plainName);
    const start = Date.now();
    const newer = fakeFile(secondName, start + 20);
    const older = fakeFile(firstName.replace('(0)', '(1)'), start + 10);
    entries.push(newer, unrelated, older);
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value).toMatchObject({ x: 51.3, capturedAt: start + 20 });
    expect(unrelated.getFile).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(newer.getFile).toHaveBeenCalledTimes(1);
    expect(old.getFile).toHaveBeenCalledTimes(1);
    session.stop();
    expect(session.position.value).toBeNull();
    const scanCount = values.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(values).toHaveBeenCalledTimes(scanCount);
  });
  it('publishes a capture that appears while the first listing is in flight', async () => {
    const pendingListing = Promise.withResolvers<undefined>();
    values.mockImplementationOnce(async function* () {
      await pendingListing.promise;
      yield* entries;
    });
    await session.start();
    await vi.advanceTimersByTimeAsync(10);
    entries.push(fakeFile(firstName));
    pendingListing.resolve(undefined);
    await vi.advanceTimersByTimeAsync(1);
    expect(session.position.value?.x).toBe(-31.94);
  });
  it('clears the previous map position and accepts only new captures in the same session', async () => {
    await session.start();
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value?.x).toBe(-31.94);
    const pendingListing = Promise.withResolvers<undefined>();
    const previousMapCapture = fakeFile(secondName, Date.now() + 100);
    values.mockImplementationOnce(async function* () {
      yield previousMapCapture;
      await pendingListing.promise;
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(previousMapCapture.getFile).toHaveBeenCalledOnce();
    session.resetPosition();
    expect(session.position.value).toBeNull();
    pendingListing.resolve(undefined);
    await vi.advanceTimersByTimeAsync(1);
    expect(session.position.value).toBeNull();
    entries.push(fakeFile(secondName.replace('(10)', '(11)')));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.status.value).toBe('watching');
    expect(session.position.value?.x).toBe(51.3);
    expect(picker).toHaveBeenCalledOnce();
  });
  it('skips an unreadable capture and keeps watching for later positions', async () => {
    const unreadable = fakeFile(firstName);
    unreadable.getFile.mockRejectedValueOnce(new DOMException('File locked', 'NotReadableError'));
    entries.push(unreadable);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.status.value).toBe('watching');
    expect(session.position.value).toBeNull();
    entries.push(fakeFile(secondName));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(51.3);
  });
  it('retries the only capture after a temporary metadata read error', async () => {
    const capture = fakeFile(firstName);
    capture.getFile.mockRejectedValueOnce(new DOMException('Still writing', 'NotReadableError'));
    entries.push(capture);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(-31.94);
    await vi.advanceTimersByTimeAsync(500);
    expect(capture.getFile).toHaveBeenCalledTimes(2);
  });
  it('backs off for a large folder and restores the short interval when it shrinks', async () => {
    entries = Array.from({ length: 1000 }, (_, i) => fakeFile(`ordinary-${i}.png`));
    await session.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(values).toHaveBeenCalledTimes(1);
    entries = [fakeFile(firstName)];
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.position.value?.x).toBe(-31.94);
    await vi.advanceTimersByTimeAsync(500);
    expect(values).toHaveBeenCalledTimes(3);
  });
  it('reports lost directory access without losing the Follow preference', async () => {
    values.mockImplementationOnce(async function* () {
      yield await Promise.reject(new DOMException('Folder access revoked', 'NotAllowedError'));
    });
    await session.start();
    session.setFollow(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(session.status.value).toBe('error');
    expect(session.position.value).toBeNull();
    await session.start();
    expect(session.status.value).toBe('watching');
    expect(session.follow.value).toBe(true);
  });
  it('persists both Follow choices across reloads without restoring a position or starting a watcher', async () => {
    expect(session.follow.value).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.raidPositionFollow)).toBeNull();
    await session.start();
    session.setFollow(true);
    await nextTick();
    wrapper.unmount();
    wrapper = mountSession();
    await nextTick();
    expect(session.follow.value).toBe(true);
    expect(session.position.value).toBeNull();
    expect(session.status.value).toBe('idle');
    expect(picker).toHaveBeenCalledOnce();
    expect(values).not.toHaveBeenCalled();
    session.setFollow(false);
    await nextTick();
    wrapper.unmount();
    wrapper = mountSession();
    await nextTick();
    expect(session.follow.value).toBe(false);
  });
  it('stops reading later files as soon as the current session ends', async () => {
    const first = fakeFile(firstName);
    const pendingMetadata = Promise.withResolvers<Awaited<ReturnType<typeof first.getFile>>>();
    const second = fakeFile(secondName);
    first.getFile.mockReturnValueOnce(pendingMetadata.promise);
    entries.push(first, second);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.getFile).toHaveBeenCalledOnce();
    session.stop();
    pendingMetadata.resolve({ ...(await first.getFile()), lastModified: Date.now() + 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(second.getFile).not.toHaveBeenCalled();
    expect(session.position.value).toBeNull();
  });
  it('returns to idle if the picker was canceled and reports other picker failures', async () => {
    picker.mockRejectedValueOnce(new DOMException('Canceled', 'AbortError'));
    await session.start();
    expect(session.status.value).toBe('idle');
    picker.mockRejectedValueOnce(new DOMException('Folder pick failed', 'SecurityError'));
    await session.start();
    expect(session.status.value).toBe('error');
  });
  it('remembers only on request and reconnects from a new session with read permission', async () => {
    await session.start(true);
    expect(stored.folder).toBe(screenshots);
    expect(stored.watchEnabled).toBe(true);
    wrapper.unmount();
    queryPermission.mockResolvedValueOnce('prompt');
    wrapper = mountSession();
    await flushPromises();
    expect(session.rememberedFolder.value).toBe('Screenshots');
    expect(session.status.value).toBe('idle');
    expect(session.watcherStatus.value).toBe('needs_permission');
    expect(requestPermission).not.toHaveBeenCalled();
    expect(values).not.toHaveBeenCalled();
    await session.reconnect();
    expect(requestPermission).toHaveBeenCalledExactlyOnceWith({ mode: 'read' });
    expect(picker).toHaveBeenCalledOnce();
    expect(session.status.value).toBe('watching');
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value?.x).toBe(-31.94);
  });
  it('auto-resumes watching on mount when permission is granted and watchEnabled is true', async () => {
    stored.folder = screenshots;
    stored.watchEnabled = true;
    queryPermission.mockResolvedValueOnce('granted');
    wrapper.unmount();
    wrapper = mountSession();
    await flushPromises();
    expect(session.status.value).toBe('watching');
    expect(session.watcherStatus.value).toBe('watching');
    expect(requestPermission).not.toHaveBeenCalled();
  });
  it('stays paused on mount when watchEnabled is false even if folder is remembered', async () => {
    stored.folder = screenshots;
    stored.watchEnabled = false;
    wrapper.unmount();
    wrapper = mountSession();
    await nextTick();
    await nextTick();
    expect(session.status.value).toBe('idle');
    expect(session.watcherStatus.value).toBe('paused');
    expect(queryPermission).not.toHaveBeenCalled();
  });
  it.each(['disable', 'forget', 'dispose'])(
    'ignores a granted startup permission after %s',
    async (action) => {
      const permission = Promise.withResolvers<PermissionState>();
      stored.folder = screenshots;
      stored.watchEnabled = true;
      queryPermission.mockReturnValueOnce(permission.promise);
      wrapper.unmount();
      wrapper = mountSession();
      await flushPromises();
      expect(queryPermission).toHaveBeenCalledOnce();
      if (action === 'disable') session.disableWatching();
      if (action === 'forget') await session.forgetFolder();
      if (action === 'dispose') wrapper.unmount();
      permission.resolve('granted');
      await flushPromises();
      await vi.advanceTimersByTimeAsync(1500);
      expect(session.status.value).toBe('idle');
      expect(values).not.toHaveBeenCalled();
      expect(requestPermission).not.toHaveBeenCalled();
      if (action === 'forget') expect(stored.folder).toBeNull();
    }
  );
  it('keeps tracking and following when replacing the folder is canceled', async () => {
    await session.start(true);
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(0);
    session.setFollow(true);
    picker.mockRejectedValueOnce(new DOMException('Canceled', 'AbortError'));
    await session.changeFolder();
    expect(session.watcherStatus.value).toBe('watching');
    expect(session.follow.value).toBe(true);
    expect(session.position.value?.x).toBe(-31.94);
    expect(stored.folder).toBe(screenshots);
    entries.push(fakeFile(secondName));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(51.3);
  });
  it('switches watchers only after the replacement folder picker succeeds', async () => {
    await session.start(true);
    const replacement = { ...screenshots, name: 'Other screenshots' };
    const pending = Promise.withResolvers<ScreenshotDirectory>();
    picker.mockReturnValueOnce(pending.promise);
    const picking = session.changeFolder();
    expect(session.watcherStatus.value).toBe('watching');
    expect(stored.folder).toBe(screenshots);
    pending.resolve(replacement);
    await picking;
    expect(session.rememberedFolder.value).toBe(replacement.name);
    expect(stored.folder).toBe(replacement);
    expect(session.watcherStatus.value).toBe('watching');
  });
  it('does not recover a revoked temporary folder using a different saved folder', async () => {
    await session.start(true);
    session.stop();
    const temporary = { ...screenshots, name: 'Temporary' };
    picker.mockResolvedValueOnce(temporary);
    await session.start(false);
    values.mockImplementationOnce(async function* () {
      yield await Promise.reject(new DOMException('Revoked', 'NotAllowedError'));
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(session.watcherStatus.value).toBe('error');
    expect(session.needsPermissionClick.value).toBe(false);
    expect(stored.folder).toBe(screenshots);
    expect(requestPermission).not.toHaveBeenCalled();
  });
  it('supports disableWatching, enableWatching, and NotAllowedError recovery on remembered folders', async () => {
    await session.start(true);
    expect(session.watcherStatus.value).toBe('watching');
    session.setFollow(true);
    session.disableWatching();
    expect(session.position.value).toBeNull();
    expect(session.watcherStatus.value).toBe('paused');
    expect(stored.watchEnabled).toBe(false);
    expect(stored.folder).toBe(screenshots);
    await session.enableWatching();
    expect(session.watcherStatus.value).toBe('watching');
    expect(session.follow.value).toBe(true);
    expect(stored.watchEnabled).toBe(true);
    values.mockImplementationOnce(async function* () {
      yield await Promise.reject(new DOMException('Revoked', 'NotAllowedError'));
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(session.watcherStatus.value).toBe('needs_permission');
    await session.resumeWithPermission();
    expect(session.watcherStatus.value).toBe('watching');
  });
  it('keeps the watcher off when read permission is denied or another tab forgot the folder', async () => {
    await session.start(true);
    session.stop();
    requestPermission.mockResolvedValueOnce('denied');
    await session.reconnect();
    expect(session.status.value).toBe('error');
    expect(values).not.toHaveBeenCalled();
    stored.folder = null;
    await session.reconnect();
    expect(session.rememberedFolder.value).toBeNull();
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(values).not.toHaveBeenCalled();
  });
  it('ignores a permission approval that arrives after leaving Maps', async () => {
    await session.start(true);
    session.stop();
    const pendingPermission = Promise.withResolvers<PermissionState>();
    requestPermission.mockReturnValueOnce(pendingPermission.promise);
    const reconnecting = session.reconnect();
    await nextTick();
    expect(requestPermission).toHaveBeenCalledOnce();
    session.stop();
    pendingPermission.resolve('granted');
    await reconnecting;
    expect(session.status.value).toBe('idle');
    expect(values).not.toHaveBeenCalled();
  });
  it('asks for another click when reading the saved folder outlasts browser activation', async () => {
    await session.start(true);
    session.stop();
    const activation = { isActive: false };
    vi.stubGlobal('navigator', { userActivation: activation });
    await session.reconnect();
    expect(session.needsPermissionClick.value).toBe(true);
    expect(session.status.value).toBe('idle');
    expect(requestPermission).not.toHaveBeenCalled();
    activation.isActive = true;
    await session.reconnect();
    expect(requestPermission).toHaveBeenCalledExactlyOnceWith({ mode: 'read' });
    expect(session.needsPermissionClick.value).toBe(false);
    expect(session.status.value).toBe('watching');
    expect(picker).toHaveBeenCalledOnce();
  });
  it('does not watch a folder forgotten before renewed click authorization', async () => {
    await session.start(true);
    session.stop();
    const activation = { isActive: false };
    vi.stubGlobal('navigator', { userActivation: activation });
    await session.reconnect();
    expect(session.needsPermissionClick.value).toBe(true);
    stored.folder = null;
    activation.isActive = true;
    await session.reconnect();
    expect(session.status.value).toBe('error');
    expect(session.rememberedFolder.value).toBeNull();
    expect(values).not.toHaveBeenCalled();
  });
  it('rechecks the saved folder after an ordinary permission prompt', async () => {
    await session.start(true);
    session.stop();
    const pendingPermission = Promise.withResolvers<PermissionState>();
    requestPermission.mockReturnValueOnce(pendingPermission.promise);
    const reconnecting = session.reconnect();
    await nextTick();
    expect(requestPermission).toHaveBeenCalledOnce();
    stored.folder = null;
    pendingPermission.resolve('granted');
    await reconnecting;
    expect(session.status.value).toBe('error');
    expect(session.rememberedFolder.value).toBeNull();
    expect(values).not.toHaveBeenCalled();
  });
  it('pauses polling when hidden and catches up immediately when visible', async () => {
    const hidden = vi.mocked(Object.getOwnPropertyDescriptor(document, 'hidden')!.get!);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    entries.push(fakeFile(firstName));
    const scanCount = values.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(values).toHaveBeenCalledTimes(scanCount);
    expect(session.position.value).toBeNull();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value?.x).toBe(-31.94);
  });
  describe('behind the game while a teammate follows', () => {
    const hide = (isHidden: boolean) => {
      vi.mocked(Object.getOwnPropertyDescriptor(document, 'hidden')!.get!).mockReturnValue(
        isHidden
      );
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    };
    const observers: { notify: () => void; disconnect: ReturnType<typeof vi.fn> }[] = [];
    function stubObserver(observe = async () => undefined) {
      observers.length = 0;
      vi.stubGlobal(
        'FileSystemObserver',
        class {
          observe = observe;
          disconnect = vi.fn();
          constructor(notify: () => void) {
            observers.push({ notify, disconnect: this.disconnect });
          }
        }
      );
    }
    it('reads a new screenshot as soon as the folder changes', async () => {
      stubObserver();
      await session.start();
      await vi.advanceTimersByTimeAsync(0);
      const release = session.readWhileHidden();
      expect(observers).toHaveLength(0);
      hide(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(observers).toHaveLength(1);
      entries.push(fakeFile(firstName));
      observers[0]!.notify();
      await vi.advanceTimersByTimeAsync(0);
      expect(session.position.value?.x).toBe(-31.94);
      release();
      expect(observers[0]!.disconnect).toHaveBeenCalledOnce();
      entries.push(fakeFile(secondName, Date.now() + 1));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(session.position.value?.x).toBe(-31.94);
    });
    it('scans again when the folder changes during a scan', async () => {
      stubObserver();
      await session.start();
      session.readWhileHidden();
      hide(true);
      await vi.advanceTimersByTimeAsync(0);
      const gate = Promise.withResolvers<null>();
      values.mockImplementationOnce(async function* () {
        await gate.promise;
        yield* [] as typeof entries;
      });
      observers[0]!.notify();
      await vi.advanceTimersByTimeAsync(0);
      entries.push(fakeFile(firstName));
      observers[0]!.notify();
      gate.resolve(null);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(0);
      expect(session.position.value?.x).toBe(-31.94);
    });
    it.each(['missing', 'refused'])(
      'falls back to polling when notifications are %s',
      async (kind) => {
        if (kind === 'refused') stubObserver(async () => Promise.reject(new Error('refused')));
        session.readWhileHidden();
        hide(true);
        await session.start();
        await vi.advanceTimersByTimeAsync(0);
        entries.push(fakeFile(firstName));
        await vi.advanceTimersByTimeAsync(4_000);
        expect(session.position.value?.x).toBe(-31.94);
      }
    );
    it('keeps screenshots taken behind the game when cleanup is on', async () => {
      await session.start();
      await session.enableScreenshotCleanup();
      session.readWhileHidden();
      await vi.advanceTimersByTimeAsync(60_100);
      hide(true);
      entries.push(fakeFile(firstName.replace('[14-32]', '[14-33]')));
      await vi.advanceTimersByTimeAsync(4_000);
      await plotLatest();
      hide(false);
      await vi.advanceTimersByTimeAsync(0);
      await plotLatest();
      expect(removeEntry).not.toHaveBeenCalled();
    });
  });
  it('discards a folder selection if the map session stopped while the picker was open', async () => {
    const pending = Promise.withResolvers<ScreenshotDirectory>();
    picker.mockReturnValueOnce(pending.promise);
    const started = session.start();
    session.stop();
    pending.resolve(screenshots);
    await started;
    expect(session.status.value).toBe('idle');
    await vi.advanceTimersByTimeAsync(1000);
    expect(picker).toHaveBeenCalledOnce();
    expect(values).not.toHaveBeenCalled();
    expect(session.position.value).toBeNull();
  });
});
