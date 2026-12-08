import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ScreenshotDirectory,
  useRememberedRaidFolder,
} from '@/features/maps/composables/useRememberedRaidFolder';
// The real browser clones the directory handle. The IndexedDB test double can clone its data.
const folder = { kind: 'directory', name: 'Screenshots' } as ScreenshotDirectory;
describe('saved raid screenshot folder', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('restores the remembered folder in a new scope and forgets it in storage', async () => {
    const picker = useRememberedRaidFolder();
    await picker.remember(folder);
    const reopened = useRememberedRaidFolder();
    expect(await reopened.load()).toEqual(folder);
    expect(reopened.directory.value).toEqual(folder);
    expect(reopened.permissionState.value).toBeNull();
    await reopened.forget();
    expect(await picker.load()).toBeNull();
    expect(picker.directory.value).toBeNull();
    expect(picker.permissionState.value).toBeNull();
  });
  it('persists watchEnabled and resets it when forgetting the folder', async () => {
    const picker = useRememberedRaidFolder();
    expect(picker.watchEnabled.value).toBe(false);
    picker.setWatchEnabled(true);
    expect(picker.watchEnabled.value).toBe(true);
    expect(useRememberedRaidFolder().watchEnabled.value).toBe(true);
    await picker.remember(folder);
    await picker.forget();
    expect(picker.watchEnabled.value).toBe(false);
    expect(useRememberedRaidFolder().watchEnabled.value).toBe(false);
  });
  it('checks queryPermission before requesting read permission', async () => {
    const queryPermission = vi.fn<NonNullable<ScreenshotDirectory['queryPermission']>>(
      async () => 'prompt'
    );
    const requestPermission = vi.fn<ScreenshotDirectory['requestPermission']>(
      async () => 'granted'
    );
    const customFolder = {
      kind: 'directory',
      name: 'Screenshots',
      queryPermission,
      requestPermission,
    } as unknown as ScreenshotDirectory;
    const picker = useRememberedRaidFolder();
    expect(await picker.ensureReadPermission(customFolder)).toBe(true);
    expect(queryPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(requestPermission).toHaveBeenCalledWith({ mode: 'read' });
    expect(picker.permissionState.value).toBe('granted');
  });
  it('reports aborted changes and keeps the last committed choice', async () => {
    const picker = useRememberedRaidFolder();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (
      this: IDBObjectStore,
      ...args
    ) {
      const request = put.apply(this, args);
      this.transaction.abort();
      return request;
    });
    await picker.remember(folder);
    expect(picker.error.value).toBe('remember');
    expect(picker.busy.value).toBe(false);
    expect(picker.directory.value).toBeNull();
    await picker.remember(folder);
    const remove = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(function (
      this: IDBObjectStore,
      ...args
    ) {
      const request = remove.apply(this, args);
      this.transaction.abort();
      return request;
    });
    await picker.forget();
    expect(picker.error.value).toBe('forget');
    expect(picker.busy.value).toBe(false);
    expect(picker.directory.value).toEqual(folder);
    expect(await useRememberedRaidFolder().load()).toEqual(folder);
  });
});
