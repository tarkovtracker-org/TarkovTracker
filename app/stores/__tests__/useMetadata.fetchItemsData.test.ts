// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMetadataStore } from '@/stores/useMetadata';
import * as cacheUtils from '@/utils/tarkovCache';
import type {
  TarkovBootstrapQueryResult,
  TarkovItem,
  TarkovItemsQueryResult,
  TarkovTasksCoreQueryResult,
} from '@/types/tarkov';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const loggerMock = vi.hoisted(() => ({
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
}));
vi.mock('@/utils/logger', () => ({
  logger: loggerMock,
}));
const createItem = (id: string, name: string): TarkovItem =>
  ({
    id,
    name,
    shortName: name,
  }) as TarkovItem;
const bootstrapData = (level: number): TarkovBootstrapQueryResult => ({
  playerLevels: [{ exp: 0, level, levelBadgeImageLink: '' }],
});
const tasksCoreData = (taskId: string): TarkovTasksCoreQueryResult => ({
  maps: [],
  tasks: [{ id: taskId, name: taskId }] as TarkovTasksCoreQueryResult['tasks'],
  traders: [],
});
describe('useMetadataStore fetchItemsData', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.spyOn(cacheUtils, 'getCachedData').mockResolvedValue(null);
    vi.spyOn(cacheUtils, 'setCachedData').mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('does not share a bootstrap request across languages', async () => {
    const store = useMetadataStore();
    const first = createDeferred<{ data: TarkovBootstrapQueryResult }>();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ data: bootstrapData(2) });
    vi.stubGlobal('$fetch', fetch);
    const apply = vi.spyOn(store, 'processBootstrapData').mockImplementation(() => undefined);
    const en = store.fetchBootstrapData();
    await flushPromises();
    store.languageCode = 'de';
    const de = store.fetchBootstrapData();
    await flushPromises();
    first.resolve({ data: bootstrapData(1) });
    await Promise.all([en, de]);
    expect(apply).toHaveBeenCalledExactlyOnceWith(bootstrapData(2));
  });
  it('keeps loading while the full catalog is still pending', async () => {
    const store = useMetadataStore();
    const full = createDeferred<{ data: TarkovItemsQueryResult }>();
    vi.stubGlobal(
      '$fetch',
      vi
        .fn()
        .mockReturnValueOnce(full.promise)
        .mockResolvedValue({ data: { items: [] } })
    );
    const request = store.fetchItemsFullData(true);
    await store.fetchItemsLiteData(true);
    expect(store.itemsLoading).toBe(true);
    full.resolve({ data: { items: [] } });
    await request;
    expect(store.itemsLoading).toBe(false);
  });
  it('does not reuse or apply an in-flight lite items response after a locale switch', async () => {
    const store = useMetadataStore();
    const enResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const deResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(enResponse.promise)
      .mockReturnValueOnce(deResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    store.itemsLanguage = 'stale';
    const enRequest = store.fetchItemsLiteData();
    await flushPromises();
    store.languageCode = 'de';
    const deRequest = store.fetchItemsLiteData();
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.itemsLoading).toBe(true);
    enResponse.resolve({ data: { items: [createItem('en-item', 'English item')] } });
    await enRequest;
    expect(store.itemsLanguage).toBe('stale');
    expect(store.items).toEqual([]);
    expect(store.itemsLoading).toBe(true);
    deResponse.resolve({ data: { items: [createItem('de-item', 'German item')] } });
    await deRequest;
    expect(store.items.map((item) => item.id)).toEqual(['de-item']);
    expect(store.itemsLanguage).toBe('de');
    expect(store.itemsGameMode).toBe('regular');
    expect(store.itemsFullLoaded).toBe(false);
    expect(store.itemsLoading).toBe(false);
  });
  it.each([
    { forceRefresh: false, fail: false, expected: 'full' },
    { forceRefresh: false, fail: true, expected: 'full' },
    { forceRefresh: true, fail: false, expected: 'lite' },
  ])(
    'keeps $expected items when a late lite request settles (force: $forceRefresh, failure: $fail)',
    async ({ forceRefresh, fail, expected }) => {
      const store = useMetadataStore();
      const lite = createDeferred<{ data: TarkovItemsQueryResult }>();
      const fullItem = createItem('full', 'Full item');
      const liteItem = createItem('lite', 'Lite item');
      vi.stubGlobal(
        '$fetch',
        vi
          .fn()
          .mockReturnValueOnce(lite.promise)
          .mockResolvedValueOnce({ data: { items: [fullItem] } })
      );
      const liteRequest = store.fetchItemsLiteData(forceRefresh);
      await flushPromises();
      await store.fetchItemsFullData();
      expect(store.itemsFullLoaded).toBe(true);
      expect(store.itemsLoading).toBe(true);
      if (fail) lite.reject(new Error('Lite catalog unavailable'));
      else lite.resolve({ data: { items: [liteItem] } });
      await liteRequest;
      expect(store.items).toEqual([expected === 'full' ? fullItem : liteItem]);
      expect(store.itemsById.get(expected)).toEqual(store.items[0]);
      expect(store.itemsFullLoaded).toBe(expected === 'full');
      expect(store.itemsError).toBeNull();
      expect(store.itemsLoading).toBe(false);
    }
  );
  it('does not reuse or apply an in-flight full items response after a locale switch', async () => {
    const store = useMetadataStore();
    const enResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const deResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(enResponse.promise)
      .mockReturnValueOnce(deResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    store.itemsLanguage = 'stale';
    const enRequest = store.fetchItemsFullData();
    await flushPromises();
    store.languageCode = 'de';
    const deRequest = store.fetchItemsFullData();
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    enResponse.resolve({ data: { items: [createItem('en-item', 'English item')] } });
    await enRequest;
    expect(store.itemsLanguage).toBe('stale');
    expect(store.items).toEqual([]);
    deResponse.resolve({ data: { items: [createItem('de-item', 'German item')] } });
    await deRequest;
    expect(store.items.map((item) => item.id)).toEqual(['de-item']);
    expect(store.itemsLanguage).toBe('de');
    expect(store.itemsGameMode).toBe('regular');
    expect(store.itemsFullLoaded).toBe(true);
  });
  it('does not let a stale item request set the active error state', async () => {
    const store = useMetadataStore();
    const enResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const deResponse = createDeferred<{ data: TarkovItemsQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(enResponse.promise)
      .mockReturnValueOnce(deResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    const enRequest = store.fetchItemsLiteData();
    await flushPromises();
    store.languageCode = 'de';
    const deRequest = store.fetchItemsLiteData();
    await flushPromises();
    enResponse.reject(new Error('old locale failed'));
    await enRequest;
    expect(store.itemsError).toBeNull();
    expect(store.itemsLoading).toBe(true);
    deResponse.resolve({ data: { items: [createItem('de-item', 'German item')] } });
    await deRequest;
    expect(store.itemsError).toBeNull();
    expect(store.items.map((item) => item.id)).toEqual(['de-item']);
  });
  it('does not apply an older same-context force refresh after a newer invocation starts', async () => {
    const store = useMetadataStore();
    const firstResponse = createDeferred<{ data: TarkovBootstrapQueryResult }>();
    const secondResponse = createDeferred<{ data: TarkovBootstrapQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(firstResponse.promise)
      .mockReturnValueOnce(secondResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    const processSpy = vi.spyOn(store, 'processBootstrapData').mockImplementation(() => undefined);
    const firstRequest = store.fetchBootstrapData(true);
    await flushPromises();
    const secondRequest = store.fetchBootstrapData(true);
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    firstResponse.resolve({ data: bootstrapData(1) });
    await firstRequest;
    expect(processSpy).not.toHaveBeenCalled();
    secondResponse.resolve({ data: bootstrapData(2) });
    await secondRequest;
    expect(processSpy).toHaveBeenCalledOnce();
    expect(processSpy).toHaveBeenCalledWith(bootstrapData(2));
  });
  it('does not reuse or apply an in-flight task core response after a locale switch', async () => {
    const store = useMetadataStore();
    const enResponse = createDeferred<{ data: TarkovTasksCoreQueryResult }>();
    const deResponse = createDeferred<{ data: TarkovTasksCoreQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(enResponse.promise)
      .mockReturnValueOnce(deResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    const processSpy = vi.spyOn(store, 'processTasksCoreData').mockImplementation(() => undefined);
    const enRequest = store.fetchTasksCoreData();
    await flushPromises();
    store.languageCode = 'de';
    const deRequest = store.fetchTasksCoreData();
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    enResponse.resolve({ data: tasksCoreData('en-task') });
    await enRequest;
    expect(processSpy).not.toHaveBeenCalled();
    expect(store.loading).toBe(true);
    deResponse.resolve({ data: tasksCoreData('de-task') });
    await deRequest;
    expect(processSpy).toHaveBeenCalledOnce();
    expect(processSpy).toHaveBeenCalledWith(tasksCoreData('de-task'), true);
    expect(store.loading).toBe(false);
  });
  it('does not let a stale task core error reset active state', async () => {
    const store = useMetadataStore();
    const enResponse = createDeferred<{ data: TarkovTasksCoreQueryResult }>();
    const deResponse = createDeferred<{ data: TarkovTasksCoreQueryResult }>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(enResponse.promise)
      .mockReturnValueOnce(deResponse.promise);
    vi.stubGlobal('$fetch', fetchMock);
    const processSpy = vi.spyOn(store, 'processTasksCoreData').mockImplementation(() => undefined);
    const resetSpy = vi.spyOn(store, 'resetTasksData');
    const enRequest = store.fetchTasksCoreData();
    await flushPromises();
    store.languageCode = 'de';
    const deRequest = store.fetchTasksCoreData();
    await flushPromises();
    enResponse.reject(new Error('old locale failed'));
    await enRequest;
    expect(store.error).toBeNull();
    expect(resetSpy).not.toHaveBeenCalled();
    expect(store.loading).toBe(true);
    deResponse.resolve({ data: tasksCoreData('de-task') });
    await deRequest;
    expect(processSpy).toHaveBeenCalledOnce();
    expect(store.error).toBeNull();
    expect(store.loading).toBe(false);
  });
});
