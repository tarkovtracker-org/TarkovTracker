// @vitest-environment happy-dom
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { useProfileTaskMetadata } from '@/features/profile/useProfileTaskMetadata';
import { useMetadataStore } from '@/stores/useMetadata';
import * as asyncUtils from '@/utils/async';
import { localizeMetadata } from '@/utils/metadataLocalization';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { getTarkovAccessState } from '@/utils/tarkovApiFetch';
import * as cache from '@/utils/tarkovCache';
import { projectDuplicateObjectiveProgress } from '@/utils/taskNormalization';
import type { GameMode } from '@/utils/constants';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const { accessGate } = vi.hoisted(() => ({
  accessGate: { pending: null as Promise<number> | null },
}));
vi.mock('@/utils/tarkovApiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/tarkovApiFetch')>();
  return {
    ...actual,
    ensureTarkovAccess: (signal?: AbortSignal) =>
      accessGate.pending ?? actual.ensureTarkovAccess(signal),
  };
});
beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
  vi.spyOn(cache, 'getCachedData').mockResolvedValue(null);
  vi.spyOn(cache, 'setCachedData').mockResolvedValue();
});
afterEach(() => {
  vi.restoreAllMocks();
  accessGate.pending = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});
describe('profile mode metadata', () => {
  it.each([true, false])(
    'loads the selected mode reward catalog only once and handles completeness=%s',
    async (complete) => {
      const core = {
        tasks: [{ id: 'task', name: 'Task' }],
        maps: [],
        traders: [{ id: 'trader', name: 'Trader' }],
      };
      const rewards = {
        tasks: complete
          ? [
              {
                id: 'task',
                finishRewards: { traderStanding: [{ trader: { id: 'trader' }, standing: 0.2 }] },
              },
            ]
          : [],
      };
      const catalogByType = {
        'tasks-core': core,
        'tasks-objectives': { tasks: [{ id: 'task', objectives: [] }] },
        'tasks-rewards': rewards,
        editions: { editions: [], storyChapters: [] },
        prestige: { prestige: [] },
        hideout: { hideoutStations: [] },
      } as Record<string, unknown>;
      vi.mocked(cache.getCachedData).mockImplementation(
        async (type) => catalogByType[type] as never
      );
      const fetch = vi.fn(async () => ({ data: rewards }));
      vi.stubGlobal('$fetch', fetch);
      const scope = effectScope();
      const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('seasonal'), ref('en')))!;
      await vi.waitFor(() => expect(result.loading.value).toBe(false));
      expect(cache.getCachedData).toHaveBeenCalledWith(
        'tasks-rewards',
        'neutral-v1-pvp-season',
        'en'
      );
      expect(
        vi.mocked(cache.getCachedData).mock.calls.filter(([type]) => type === 'tasks-rewards')
      ).toHaveLength(1);
      expect(fetch.mock.calls).toHaveLength(complete ? 0 : 1);
      expect(
        vi.mocked(cache.setCachedData).mock.calls.filter(([type]) => type === 'tasks-rewards')
      ).toHaveLength(0);
      expect(result.traderRewardsReady.value).toBe(complete);
      expect(result.tasks.value[0]?.finishRewards?.traderStanding?.[0]?.standing).toBe(
        complete ? 0.2 : undefined
      );
      expect(result.error.value?.message).toBe(
        complete ? undefined : 'Incomplete trader reward catalog'
      );
      scope.stop();
    }
  );
  it('starts cold rewards alongside core but waits for complete coverage before caching', async () => {
    const pending = createDeferred<object>();
    const rewards = { tasks: [{ id: 'task', finishRewards: { traderStanding: [] } }] };
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/tasks-core')) return pending.promise;
      if (url.endsWith('/tasks-rewards')) return { data: rewards };
      if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.endsWith('/prestige')) return { data: { prestige: [] } };
      return { data: { editions: [], storyChapters: [] } };
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some(([url]) => url.endsWith('/tasks-rewards'))).toBe(true)
    );
    expect(cache.setCachedData).not.toHaveBeenCalledWith(
      'tasks-rewards',
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything()
    );
    pending.resolve({ data: { tasks: [{ id: 'task' }], maps: [], traders: [{ id: 'trader' }] } });
    await vi.waitFor(() => expect(result.traderRewardsReady.value).toBe(true));
    expect(cache.setCachedData).toHaveBeenCalledWith(
      'tasks-rewards',
      'neutral-v1-regular',
      'en',
      rewards,
      expect.any(Number),
      expect.any(Function)
    );
    scope.stop();
  });
  it('refreshes an incomplete cached reward catalog before using a complete replacement', async () => {
    vi.mocked(cache.getCachedData).mockImplementation(async (type) => {
      if (type === 'tasks-core')
        return { tasks: [{ id: 'task' }], maps: [], traders: [{ id: 'trader' }] } as never;
      if (type === 'tasks-objectives' || type === 'tasks-rewards') return { tasks: [] } as never;
      if (type === 'prestige') return { prestige: [] } as never;
      if (type === 'hideout') return { hideoutStations: [] } as never;
      return { editions: [], storyChapters: [] } as never;
    });
    const rewards = { tasks: [{ id: 'task', finishRewards: { traderStanding: [] } }] };
    const fetch = vi.fn(async () => ({ data: rewards }));
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await vi.waitFor(() => expect(result.traderRewardsReady.value).toBe(true));
    expect(fetch).toHaveBeenCalledOnce();
    expect(cache.setCachedData).toHaveBeenCalledWith(
      'tasks-rewards',
      'neutral-v1-regular',
      'en',
      rewards,
      expect.any(Number),
      expect.any(Function)
    );
    scope.stop();
  });
  it('fences a profile objective cache read that crosses a purge and writes only the current key', async () => {
    const purge = '2026-11-18T13:00:00Z';
    const scopedKey = `neutral-v2-regular-${Date.parse(purge)}`;
    const staleRead = createDeferred<unknown>();
    const fresh = { tasks: [{ id: 'task', objectives: [{ id: 'fresh' }] }] };
    vi.mocked(cache.getCachedData).mockImplementation(async (type, key) => {
      if (type === 'tasks-rewards') return { tasks: [{ id: 'task' }] } as never;
      if (type === 'tasks-core')
        return { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } as never;
      if (type === 'tasks-objectives')
        return (key === scopedKey ? fresh : staleRead.promise) as never;
      if (type === 'prestige') return { prestige: [] } as never;
      if (type === 'hideout') return { hideoutStations: [] } as never;
      return { editions: [], storyChapters: [] } as never;
    });
    const fetch = vi.fn(
      async (
        _url: string,
        options: { onResponse?: (context: { response: Response }) => unknown }
      ) => {
        await options.onResponse?.({
          response: new Response(null, {
            headers: { 'X-Cache-Status': 'PRECOMPUTE', 'X-Catalog-Release': '1795000000000' },
          }),
        });
        return { data: fresh };
      }
    );
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await vi.waitFor(() =>
      expect(cache.getCachedData).toHaveBeenCalledWith(
        'tasks-objectives',
        'neutral-v2-regular',
        'en'
      )
    );
    localStorage.setItem(STORAGE_KEYS.cachePurgeAt, purge);
    staleRead.resolve({ tasks: [{ id: 'task', objectives: [{ id: 'stale' }] }] });
    await flushPromises();
    expect(result.tasks.value[0]?.objectives?.[0]?.id).toBe('fresh');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(cache.setCachedData).toHaveBeenCalledWith(
      'tasks-objectives',
      scopedKey,
      'en',
      fresh,
      expect.any(Number),
      expect.any(Function)
    );
    expect(
      vi
        .mocked(cache.setCachedData)
        .mock.calls.some(
          ([type, key]) => type === 'tasks-objectives' && key === 'neutral-v2-regular'
        )
    ).toBe(false);
    scope.stop();
  });
  it('rejects a profile network objective response started before the purge and never caches it unscoped', async () => {
    const purge = '2026-11-18T13:00:00Z';
    const scopedKey = `neutral-v2-regular-${Date.parse(purge)}`;
    const staleResponse = createDeferred<unknown>();
    const fresh = { tasks: [{ id: 'task', objectives: [{ id: 'fresh' }] }] };
    vi.mocked(cache.getCachedData).mockImplementation(async (type, key) => {
      if (type === 'tasks-rewards') return { tasks: [{ id: 'task' }] } as never;
      if (type === 'tasks-core')
        return { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } as never;
      if (type === 'tasks-objectives') return (key === scopedKey ? fresh : null) as never;
      if (type === 'prestige') return { prestige: [] } as never;
      if (type === 'hideout') return { hideoutStations: [] } as never;
      return { editions: [], storyChapters: [] } as never;
    });
    vi.spyOn(asyncUtils, 'delay').mockResolvedValue();
    let reads = 0;
    const fetch = vi.fn(
      async (
        _url: string,
        options: { onResponse?: (context: { response: Response }) => unknown }
      ) => {
        const body = ++reads === 1 ? await staleResponse.promise : fresh;
        await options.onResponse?.({
          response: new Response(null, {
            headers: { 'X-Cache-Status': 'PRECOMPUTE', 'X-Catalog-Release': '1795000000000' },
          }),
        });
        return { data: body };
      }
    );
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    localStorage.setItem(STORAGE_KEYS.cachePurgeAt, purge);
    staleResponse.resolve({ tasks: [{ id: 'task', objectives: [{ id: 'stale' }] }] });
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.tasks.value[0]?.objectives?.[0]?.id).toBe('fresh');
    expect(
      vi
        .mocked(cache.setCachedData)
        .mock.calls.some(
          ([type, key]) => type === 'tasks-objectives' && key === 'neutral-v2-regular'
        )
    ).toBe(false);
    scope.stop();
  });
  it('reuses current generation objective caches without an extra profile request', async () => {
    const purge = '2026-11-18T13:00:00Z';
    localStorage.setItem(STORAGE_KEYS.cachePurgeAt, purge);
    const key = `neutral-v2-regular-${Date.parse(purge)}`;
    vi.mocked(cache.getCachedData).mockImplementation(async (type, requested) => {
      if (type === 'tasks-rewards') return { tasks: [{ id: 'task' }] } as never;
      if (type === 'tasks-core')
        return { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } as never;
      if (type === 'tasks-objectives')
        return {
          tasks: [{ id: 'task', objectives: [{ id: requested === key ? 'fresh' : 'stale' }] }],
        } as never;
      if (type === 'prestige') return { prestige: [] } as never;
      if (type === 'hideout') return { hideoutStations: [] } as never;
      return { editions: [], storyChapters: [] } as never;
    });
    const fetch = vi.fn();
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await flushPromises();
    expect(result.tasks.value[0]?.objectives?.[0]?.id).toBe('fresh');
    expect(cache.getCachedData).toHaveBeenCalledWith('tasks-objectives', key, 'en');
    expect(fetch).not.toHaveBeenCalled();
    scope.stop();
  });
  it.each([undefined, null, [], 'invalid'])(
    'caches chapters only when optional objectives are valid: %j',
    async (objectives) => {
      const chapter = {
        id: 'tour',
        name: 'Tour',
        normalizedName: 'tour',
        order: 1,
        wikiLink: '',
        ...(objectives === undefined ? {} : { objectives }),
      };
      vi.stubGlobal(
        '$fetch',
        vi.fn(async (url: string) => {
          if (url.endsWith('/tasks-core'))
            return { data: { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } };
          if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
          if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
          if (url.endsWith('/prestige')) return { data: { prestige: [] } };
          return { data: { editions: [], storyChapters: [chapter] } };
        })
      );
      const scope = effectScope();
      scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')));
      await flushPromises();
      const writes = vi
        .mocked(cache.setCachedData)
        .mock.calls.filter(([type]) => type === 'editions');
      expect(writes).toHaveLength(objectives === undefined ? 1 : 0);
      scope.stop();
    }
  );
  it.each([
    ['tasks-core', null],
    ['tasks-core', {}],
    ['tasks-core', { id: 123 }],
    ['tasks-objectives', null],
    ['tasks-objectives', {}],
    ['tasks-objectives', { id: 123 }],
  ])('refetches cached %s with an incompatible task entry %j', async (type, entry) => {
    vi.mocked(cache.getCachedData).mockImplementation(async (candidate) =>
      candidate === type ? ({ tasks: [entry], maps: [], traders: [] } as never) : null
    );
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/tasks-core'))
        return { data: { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } };
      if (url.endsWith('/tasks-objectives'))
        return { data: { tasks: [{ id: 'task', objectives: [{ id: 'objective' }] }] } };
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.endsWith('/prestige')) return { data: { prestige: [] } };
      return { data: { editions: [], storyChapters: [] } };
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await flushPromises();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/' + type))).toHaveLength(1);
    expect(result.tasks.value[0]?.id).toBe('task');
    expect(result.tasks.value[0]?.objectives?.[0]?.id).toBe('objective');
    expect(result.error.value).toBeNull();
    scope.stop();
  });
  it('refetches malformed cached prestige and stores valid editions with a one-hour TTL', async () => {
    vi.mocked(cache.getCachedData).mockImplementation(async (type) =>
      type === 'prestige' ? ({ prestige: [{ id: 'bad', level: 'invalid' }] } as never) : null
    );
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/tasks-core'))
        return { data: { tasks: [{ id: 'task', name: 'Task' }], maps: [], traders: [] } };
      if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.endsWith('/prestige')) return { data: { prestige: [] } };
      return { data: { editions: [], storyChapters: [] } };
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await flushPromises();
    expect(result.error.value).toBeNull();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/prestige'))).toHaveLength(1);
    expect(cache.setCachedData).toHaveBeenCalledWith(
      'prestige',
      'neutral-v1-regular',
      'en',
      { prestige: [] },
      cache.CACHE_CONFIG.DEFAULT_TTL,
      expect.any(Function)
    );
    expect(cache.setCachedData).toHaveBeenCalledWith(
      'editions',
      'neutral-v1-regular',
      'en',
      { editions: [], storyChapters: [] },
      3_600_000,
      expect.any(Function)
    );
    scope.stop();
  });
  it('keeps malformed network chapters out of the shared catalog cache', async () => {
    vi.stubGlobal(
      '$fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/tasks-core'))
          return { data: { tasks: [{ id: 'task' }], maps: [], traders: [] } };
        if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
        if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
        if (url.endsWith('/prestige')) return { data: { prestige: [] } };
        return { data: { editions: [], storyChapters: [{ id: 'incomplete' }] } };
      })
    );
    const scope = effectScope();
    scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')));
    await flushPromises();
    expect(
      vi.mocked(cache.setCachedData).mock.calls.filter(([type]) => type === 'editions')
    ).toEqual([]);
    scope.stop();
  });
  it('keeps an older profile request from overwriting a newer shared metadata request', async () => {
    const old = createDeferred<object>();
    const fresh = createDeferred<object>();
    let coreRequests = 0;
    vi.stubGlobal(
      '$fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/tasks-core')) return ++coreRequests === 1 ? old.promise : fresh.promise;
        if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
        if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
        if (url.endsWith('/prestige')) return { data: { prestige: [] } };
        return { data: { editions: [], storyChapters: [] } };
      })
    );
    const scope = effectScope();
    scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')));
    await vi.waitFor(() => expect(coreRequests).toBe(1));
    const current = useMetadataStore().fetchTasksCoreData(true);
    await vi.waitFor(() => expect(coreRequests).toBe(2));
    old.resolve({ data: { tasks: [{ id: 'old', name: 'Old' }], maps: [], traders: [] } });
    await flushPromises();
    expect(
      vi.mocked(cache.setCachedData).mock.calls.filter(([type]) => type === 'tasks-core')
    ).toEqual([]);
    fresh.resolve({ data: { tasks: [{ id: 'fresh', name: 'Fresh' }], maps: [], traders: [] } });
    await current;
    expect(
      vi.mocked(cache.setCachedData).mock.calls.filter(([type]) => type === 'tasks-core')
    ).toHaveLength(1);
    scope.stop();
  });
  it('reuses neutral profile catalogs and loads one table when the language changes', async () => {
    const entries = new Map<string, unknown>();
    vi.mocked(cache.getCachedData).mockImplementation(
      async (type, key, language) => (entries.get(`${type}/${key}/${language}`) ?? null) as never
    );
    vi.mocked(cache.setCachedData).mockImplementation(async (type, key, language, data) => {
      entries.set(`${type}/${key}/${language}`, structuredClone(data));
    });
    const language = ref('en');
    const name = '@tt:regular:tasks:name';
    const fetch = vi.fn(async (url: string, options: { query: Record<string, string> }) => {
      if (url.endsWith('/strings'))
        return { data: { strings: { [name]: options.query.lang === 'de' ? 'Aufgabe' : 'Task' } } };
      expect(options.query).not.toHaveProperty('lang');
      if (url.endsWith('/tasks-core'))
        return { data: { tasks: [{ id: 'task', name }], maps: [], traders: [] } };
      if (url.endsWith('/tasks-rewards')) return { data: { tasks: [{ id: 'task' }] } };
      if (url.endsWith('/tasks-objectives')) return { data: { tasks: [] } };
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.endsWith('/prestige')) return { data: { prestige: [] } };
      return { data: { editions: [], storyChapters: [] } };
    });
    vi.stubGlobal('$fetch', fetch);
    const mainView = localizeMetadata(useMetadataStore(), { name }, 'en');
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), language))!;
    await mainView;
    await flushPromises();
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/strings'))).toHaveLength(1);
    expect(result.tasks.value[0]?.name).toBe('Task');
    fetch.mockClear();
    language.value = 'de';
    await flushPromises();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/tarkov/strings']);
    expect(result.tasks.value[0]?.name).toBe('Aufgabe');
    fetch.mockClear();
    language.value = 'en';
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();
    expect(result.tasks.value[0]?.name).toBe('Task');
    scope.stop();
  });
  it('projects the ledger from task core into the selected mode and clears it on a mode switch', async () => {
    const task = '111111111111111111111111';
    const ledger = emptyTaskIdAliases();
    ledger.modes.regular.tasks.placeholder_quest = task;
    const mode = ref<GameMode>('pvp');
    vi.stubGlobal(
      '$fetch',
      vi.fn(async (url: string, options: { query: { gameMode: string } }) => {
        const id = options.query.gameMode === 'regular' ? task : 'pve_task';
        if (url.endsWith('tasks-core')) return { data: { tasks: [{ id }], taskIdAliases: ledger } };
        if (url.endsWith('tasks-objectives')) return { data: { tasks: [{ id, objectives: [] }] } };
        if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
        if (url.endsWith('prestige')) return { data: { prestige: [] } };
        return { data: { editions: [], storyChapters: [] } };
      })
    );
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(mode, ref('en')))!;
    await flushPromises();
    expect(result.tasks.value[0]?.id).toBe(task);
    expect(result.taskAliases.value).toEqual(ledger.modes.regular);
    mode.value = 'pve';
    await flushPromises();
    expect(result.tasks.value[0]?.id).toBe('pve_task');
    expect(result.taskAliases.value).toBeUndefined();
    scope.stop();
  });
  it('requests the selected mode and ignores responses from an obsolete mode', async () => {
    const old = createDeferred<object>();
    const mode = ref<GameMode>('pvp');
    const fetch = vi.fn((url: string, _options: { signal: AbortSignal }) => {
      if (mode.value === 'pvp') return old.promise;
      if (url.includes('tasks-core'))
        return Promise.resolve({
          data: { tasks: [{ id: 'pve', name: 'PvE', traderRequirements: [] }] },
        });
      if (url.includes('tasks-objectives'))
        return Promise.resolve({
          data: { tasks: [{ id: 'pve', objectives: [{ id: 'pve-objective' }] }] },
        });
      if (url.endsWith('/hideout'))
        return Promise.resolve({
          data: { hideoutStations: [{ id: 'pve-station', name: 'PvE station', levels: [] }] },
        });
      if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
      return Promise.resolve({ data: { editions: [], storyChapters: [] } });
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(mode, ref('de')))!;
    await flushPromises();
    const firstSignal = fetch.mock.calls[0]![1].signal;
    mode.value = 'pve';
    await flushPromises();
    expect(firstSignal.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/api/tarkov/tasks-objectives',
      expect.objectContaining({
        query: { gameMode: 'pve' },
      })
    );
    expect(result.tasks.value).toEqual([
      expect.objectContaining({ id: 'pve', objectives: [{ id: 'pve-objective' }] }),
    ]);
    expect(fetch).toHaveBeenCalledWith(
      '/api/tarkov/hideout',
      expect.objectContaining({ query: { gameMode: 'pve' } })
    );
    old.resolve({
      data: {
        tasks: [{ id: 'pvp' }],
        hideoutStations: [{ id: 'pvp-station', name: 'PvP station', levels: [] }],
      },
    });
    await flushPromises();
    expect(result.tasks.value[0]?.id).toBe('pve');
    expect(result.hideoutStations.value?.map(({ id }) => id)).toEqual(['pve-station']);
    expect(useMetadataStore().hideoutStations).toEqual([]);
    scope.stop();
  });
  it.each([null, { id: 'level', level: 1, itemRequirements: {} }])(
    'refreshes a cached hideout catalog with a malformed level: %j',
    async (level) => {
      const hideoutStations = [{ id: 'station', name: 'Station', levels: [] }];
      vi.mocked(cache.getCachedData).mockImplementation(async (type) => {
        if (type === 'hideout')
          return { hideoutStations: [{ id: 'stale', levels: [level] }] } as never;
        if (type === 'tasks-core') return { tasks: [], maps: [], traders: [] } as never;
        if (type === 'tasks-rewards') return { tasks: [] } as never;
        if (type === 'tasks-objectives') return { tasks: [] } as never;
        if (type === 'prestige') return { prestige: [] } as never;
        return { editions: [], storyChapters: [] } as never;
      });
      const fetch = vi.fn(async () => ({ data: { hideoutStations } }));
      vi.stubGlobal('$fetch', fetch);
      const scope = effectScope();
      const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
      await flushPromises();
      expect(fetch).toHaveBeenCalledOnce();
      expect(result.hideoutStations.value).toEqual(hideoutStations);
      expect(result.error.value).toBeNull();
      expect(cache.setCachedData).toHaveBeenCalledWith(
        'hideout',
        'neutral-v1-pve',
        'en',
        { hideoutStations },
        expect.any(Number),
        expect.any(Function)
      );
      scope.stop();
    }
  );
  it('retains task metadata when independent prestige and overlay resources fail', async () => {
    vi.stubGlobal(
      '$fetch',
      vi.fn((url: string) => {
        if (url.includes('tasks-core'))
          return Promise.resolve({ data: { tasks: [{ id: 'task' }] } });
        if (url.includes('tasks-objectives'))
          return Promise.resolve({
            data: { tasks: [{ id: 'task', objectives: [{ id: 'objective' }] }] },
          });
        return Promise.reject(new Error('Optional metadata unavailable'));
      })
    );
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
    await flushPromises();
    expect(result.tasks.value[0]?.objectives).toEqual([{ id: 'objective' }]);
    expect(result.chapters.value).toEqual([]);
    expect(result.prestige.value).toEqual([]);
    expect(result.error.value?.message).toBe('Optional metadata unavailable');
    expect(result.loading.value).toBe(false);
    scope.stop();
  });
  it('aborts hanging optional requests after the server retry budget and exposes completed tasks', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal(
      '$fetch',
      vi.fn((url: string, options: { signal: AbortSignal }) => {
        if (url.includes('tasks-core'))
          return Promise.resolve({ data: { tasks: [{ id: 'task' }] } });
        if (url.includes('tasks-objectives')) return Promise.resolve({ data: { tasks: [] } });
        return new Promise((_, reject) =>
          options.signal.addEventListener('abort', () => reject(options.signal.reason), {
            once: true,
          })
        );
      })
    );
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
    await vi.advanceTimersByTimeAsync(60000);
    expect(result.tasks.value).toEqual([expect.objectContaining({ id: 'task' })]);
    expect(result.error.value?.message).toBe('Profile metadata request timed out');
    expect(result.loading.value).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    scope.stop();
  });
  it('starts the request budget only after a slow security check releases access', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const clearance = createDeferred<number>();
    accessGate.pending = clearance.promise;
    const fetch = vi.fn((url: string) => {
      if (url.includes('tasks-')) return Promise.resolve({ data: { tasks: [{ id: 'task' }] } });
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
      return Promise.resolve({ data: { editions: [], storyChapters: [] } });
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
    await vi.advanceTimersByTimeAsync(120000);
    expect(fetch).not.toHaveBeenCalled();
    expect(result.loading.value).toBe(true);
    expect(result.error.value).toBeNull();
    accessGate.pending = null;
    clearance.resolve(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(result.tasks.value).toEqual([expect.objectContaining({ id: 'task' })]);
    expect(result.error.value).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    scope.stop();
  });
  it('surfaces a failed access check without starting catalog requests', async () => {
    accessGate.pending = Promise.reject(new Error('The access check failed.'));
    const fetch = vi.fn();
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();
    expect(result.error.value?.message).toBe('The access check failed.');
    expect(result.loading.value).toBe(false);
    scope.stop();
  });
  it('reloads after access recovers from a failed security check', async () => {
    accessGate.pending = Promise.reject(new Error('The security check was dismissed.'));
    const fetch = vi.fn((url: string) => {
      if (url.includes('tasks-')) return Promise.resolve({ data: { tasks: [{ id: 'task' }] } });
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
      return Promise.resolve({ data: { editions: [], storyChapters: [] } });
    });
    vi.stubGlobal('$fetch', fetch);
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
    await flushPromises();
    expect(result.error.value?.message).toBe('The security check was dismissed.');
    accessGate.pending = null;
    getTarkovAccessState().recoveryEpoch.value += 1;
    await flushPromises();
    expect(result.error.value).toBeNull();
    expect(result.tasks.value).toEqual([expect.objectContaining({ id: 'task' })]);
    scope.stop();
  });
});
it('qualifies shared objectives and enriches the isolated prerequisite graph', async () => {
  const tasks = [
    { id: 'a', taskRequirements: [], objectives: [{ id: 'shared' }] },
    {
      id: 'b',
      taskRequirements: [{ task: { id: 'a' }, status: ['complete'] }],
      objectives: [{ id: 'shared' }],
    },
    { id: 'c', taskRequirements: [{ task: { id: 'b' }, status: ['complete'] }], objectives: [] },
  ];
  const original = structuredClone(tasks);
  vi.stubGlobal(
    '$fetch',
    vi.fn((url: string) => {
      if (url.includes('tasks-')) return Promise.resolve({ data: { tasks } });
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
      return Promise.resolve({ data: { editions: [], storyChapters: [] } });
    })
  );
  const scope = effectScope();
  const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
  await flushPromises();
  expect(result.tasks.value[0]?.objectives?.[0]?.id).toBe('shared:a');
  expect(result.tasks.value[1]?.objectives?.[0]?.id).toBe('shared:b');
  expect(result.tasks.value[2]?.predecessors).toEqual(expect.arrayContaining(['a', 'b']));
  const legacy = {
    shared: { complete: true, count: 2 },
    'shared:b': { complete: false, count: 1 },
  };
  const projected = projectDuplicateObjectiveProgress(legacy, result.duplicateObjectiveIds.value);
  expect(projected).toEqual({
    'shared:a': { complete: true, count: 2 },
    'shared:b': { complete: false, count: 1 },
  });
  expect(legacy.shared).toEqual({ complete: true, count: 2 });
  expect(legacy).not.toHaveProperty('shared:a');
  expect(tasks).toEqual(original);
  scope.stop();
});
it('keeps required catalogs when optional chapter normalization fails', async () => {
  vi.stubGlobal(
    '$fetch',
    vi.fn((url: string) => {
      if (url.includes('tasks-'))
        return Promise.resolve({ data: { tasks: [{ id: 'task', objectives: [] }] } });
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
      return Promise.resolve({ data: { editions: [], storyChapters: [null] } });
    })
  );
  const scope = effectScope();
  const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pve'), ref('en')))!;
  await flushPromises();
  expect(result.tasks.value[0]?.id).toBe('task');
  expect(result.chapters.value).toEqual([]);
  expect(result.error.value).toBeInstanceOf(Error);
  expect(result.loading.value).toBe(false);
  scope.stop();
});
it.each([
  {},
  { data: null },
  { data: { prestige: {} } },
  { data: { prestige: [null] } },
  ...[
    { id: '', level: 1 },
    { id: ' ', level: 1 },
    { id: 'p', level: 1.5 },
    { id: 'p', level: -1 },
    { id: 'p', level: 7 },
    { id: 'p', level: 1, prestigeLevel: 7 },
    { id: 'p', level: 1, conditions: [null] },
    { id: 'p', level: 1, conditions: [[]] },
  ].map((entry) => ({ data: { prestige: [entry] } })),
])('keeps task catalogs when optional prestige is malformed: %j', async (payload) => {
  vi.stubGlobal(
    '$fetch',
    vi.fn((url: string) => {
      if (url.includes('tasks-'))
        return Promise.resolve({ data: { tasks: [{ id: 'task', objectives: [] }] } });
      if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
      if (url.includes('prestige')) return Promise.resolve(payload);
      return Promise.resolve({ data: { editions: [], storyChapters: [] } });
    })
  );
  const scope = effectScope();
  const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
  await flushPromises();
  expect(result.tasks.value[0]?.id).toBe('task');
  expect(result.prestige.value).toEqual([]);
  expect(result.error.value?.message).toBe('Invalid optional prestige catalog');
  expect(result.loading.value).toBe(false);
  scope.stop();
});
it.each(['core', 'objectives'])(
  'reports required %s failures and clears loading',
  async (failedCatalog) => {
    vi.stubGlobal(
      '$fetch',
      vi.fn((url: string) => {
        if (url.includes(`tasks-${failedCatalog}`)) return Promise.reject('Catalog unavailable');
        if (url.includes('tasks-')) return Promise.resolve({ data: { tasks: [] } });
        if (url.endsWith('/hideout')) return { data: { hideoutStations: [] } };
        if (url.includes('prestige')) return Promise.resolve({ data: { prestige: [] } });
        return Promise.resolve(undefined);
      })
    );
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    expect(result.loading.value).toBe(true);
    expect(result.tasks.value).toEqual([]);
    expect(result.chapters.value).toEqual([]);
    expect(result.prestige.value).toEqual([]);
    expect(result.duplicateObjectiveIds.value.size).toBe(0);
    await flushPromises();
    expect(result.error.value?.message).toBe('Catalog unavailable');
    expect(result.loading.value).toBe(false);
    scope.stop();
  }
);
it('ignores a required catalog rejection after its scope is disposed', async () => {
  const pending = createDeferred<object>();
  vi.stubGlobal(
    '$fetch',
    vi.fn(() => pending.promise)
  );
  const scope = effectScope();
  const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
  await vi.waitFor(() => expect($fetch).toHaveBeenCalledTimes(6));
  scope.stop();
  pending.reject(new Error('Old request failed'));
  await flushPromises();
  expect(result.error.value).toBeNull();
  expect(result.tasks.value).toEqual([]);
});
it.each([undefined, null, [{ id: 'updated' }]])(
  'preserves core gates while merging objective fields with value %j',
  async (value) => {
    const core = {
      id: 'target',
      requirementDiagnostics: ['task_requirement', 'prestige_reference'],
      objectives: [{ id: 'original' }],
      failConditions: [{ id: 'original-failure' }],
    };
    const update = {
      id: 'target',
      requirementDiagnostics: ['task_requirement'],
      objectives: value,
      failConditions: value,
    };
    const responses: Record<string, unknown> = {
      '/api/tarkov/tasks-core': { data: { tasks: [core] } },
      '/api/tarkov/tasks-objectives': { data: { tasks: [update] } },
      '/api/tarkov/prestige': { data: { prestige: [] } },
      '/api/tarkov/hideout': { data: { hideoutStations: [] } },
      '/api/tarkov/editions': { data: { editions: [], storyChapters: [] } },
    };
    vi.stubGlobal(
      '$fetch',
      vi.fn(async (url: string) => responses[url])
    );
    const scope = effectScope();
    const result = scope.run(() => useProfileTaskMetadata(ref<GameMode>('pvp'), ref('en')))!;
    await flushPromises();
    expect(result.tasks.value[0]).toMatchObject({
      requirementDiagnostics: core.requirementDiagnostics,
      objectives: value === undefined ? core.objectives : (value ?? []),
      failConditions: value === undefined ? core.failConditions : value,
    });
    scope.stop();
  }
);
