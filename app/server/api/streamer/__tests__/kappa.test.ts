// @vitest-environment happy-dom
import { formatWithOptions } from 'node:util';
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { createFetch } from 'ofetch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_SITE_CONTEXT, createRouterStub } from '@/server/utils/__tests__/eventStubs';
import type { H3Event } from 'h3';
const {
  mockComputeStreamerKappaMetrics,
  mockGetRequestHeader,
  mockGetRouterParam,
  mockProcessTaskData,
  mockSetResponseHeader,
  mockUseRuntimeConfig,
} = vi.hoisted(() => ({
  mockComputeStreamerKappaMetrics: vi.fn(),
  mockGetRequestHeader: vi.fn(),
  mockGetRouterParam: vi.fn(),
  mockProcessTaskData: vi.fn(),
  mockSetResponseHeader: vi.fn(),
  mockUseRuntimeConfig: vi.fn(),
}));
const mockDollarFetch = vi.fn();
vi.mock('h3', async () => {
  const actual = await vi.importActual('h3');
  return {
    ...actual,
    getRequestHeader: mockGetRequestHeader,
    getRouterParam: mockGetRouterParam,
    setResponseHeader: mockSetResponseHeader,
  };
});
vi.mock('@/composables/useGraphBuilder', () => ({
  useGraphBuilder: () => ({
    processTaskData: mockProcessTaskData,
  }),
}));
vi.mock('@/server/utils/streamerKappa', () => ({
  computeStreamerKappaMetrics: mockComputeStreamerKappaMetrics,
}));
mockNuxtImport('useRouter', () => () => createRouterStub());
mockNuxtImport('useRuntimeConfig', () => mockUseRuntimeConfig);
describe('Streamer Kappa API', () => {
  const USER_ID = '11111111-1111-4111-8111-111111111111';
  let mockEvent: Partial<H3Event>;
  let originalFetch: typeof mockDollarFetch | undefined;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.resetModules();
    vi.stubEnv('OVERLAY_TOKEN', '');
    mockUseRuntimeConfig.mockReturnValue({ public: { appUrl: 'https://tarkovtracker.org' } });
    mockEvent = {
      context: {
        ...BASE_SITE_CONTEXT,
      },
    };
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return USER_ID;
      if (key === 'mode') return 'pvp';
      return undefined;
    });
    mockGetRequestHeader.mockImplementation((_, key: string) => {
      if (key === 'host') return 'tarkovtracker.org';
      if (key === 'x-forwarded-for') return '203.0.113.5';
      return undefined;
    });
    mockProcessTaskData.mockReturnValue({
      neededItemTaskObjectives: [],
      tasks: [{ id: 'task-1' }],
    });
    mockComputeStreamerKappaMetrics.mockReturnValue({
      items: { collected: 10, percentage: 50, remaining: 10, total: 20 },
      tasks: { completed: 20, percentage: 40, remaining: 30, total: 50 },
    });
    originalFetch = (globalThis as unknown as { $fetch?: typeof mockDollarFetch }).$fetch;
    (globalThis as unknown as { $fetch?: typeof mockDollarFetch }).$fetch = mockDollarFetch;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    if (typeof originalFetch === 'undefined') {
      delete (globalThis as unknown as { $fetch?: typeof mockDollarFetch }).$fetch;
      return;
    }
    (globalThis as unknown as { $fetch?: typeof mockDollarFetch }).$fetch = originalFetch;
  });
  it.each(['', 'overlay-test-sentinel'])(
    'returns computed streamer kappa metrics with overlay token %j',
    async (overlayToken) => {
      vi.stubEnv('OVERLAY_TOKEN', overlayToken);
      mockDollarFetch.mockImplementation(async (input: string) => {
        if (input === `/api/profile/${USER_ID}/pvp`) {
          return {
            data: {
              displayName: 'PublicPlayer',
              pmcFaction: 'USEC',
              taskCompletions: { 'task-1': { complete: true, failed: false } },
              taskObjectives: {},
            },
            gameEdition: 4,
            mode: 'pvp',
            userId: USER_ID,
            visibility: 'public',
          };
        }
        if (input === '/api/tarkov/strings') return { data: { strings: {} } };
        if (input === '/api/tarkov/tasks-core') {
          return { data: { tasks: [{ id: 'task-1' }] } };
        }
        if (input === '/api/tarkov/tasks-objectives') {
          return { data: { tasks: [{ id: 'task-1', failConditions: [], objectives: [] }] } };
        }
        if (input.includes('tarkov-data-overlay/main/dist/overlay.json')) {
          return {
            editions: {
              standard: {
                defaultCultistCircleLevel: 0,
                defaultStashLevel: 1,
                excludedTaskIds: [],
                id: 'standard',
                title: 'Standard',
                traderRepBonus: {},
                value: 4,
              },
            },
          };
        }
        throw new Error(`Unexpected fetch: ${input}`);
      });
      const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
      const result = await handler(mockEvent as H3Event);
      expect(mockDollarFetch).toHaveBeenCalledWith(`/api/profile/${USER_ID}/pvp`, {
        headers: {
          host: 'tarkovtracker.org',
          'x-forwarded-for': '203.0.113.5',
        },
      });
      expect(mockDollarFetch).toHaveBeenCalledWith('/api/tarkov/tasks-core', {
        headers: {
          host: 'tarkovtracker.org',
          'x-forwarded-for': '203.0.113.5',
        },
        query: { gameMode: 'regular' },
        onResponse: expect.any(Function),
      });
      expect(mockDollarFetch).toHaveBeenCalledWith('/api/tarkov/tasks-objectives', {
        headers: {
          host: 'tarkovtracker.org',
          'x-forwarded-for': '203.0.113.5',
        },
        query: { gameMode: 'regular' },
        onResponse: expect.any(Function),
      });
      expect(mockSetResponseHeader).toHaveBeenCalledWith(
        mockEvent,
        'Cache-Control',
        'no-store, max-age=0'
      );
      expect(mockComputeStreamerKappaMetrics).toHaveBeenCalled();
      expect(mockDollarFetch).toHaveBeenCalledWith(
        expect.stringContaining('tarkov-data-overlay/main/dist/overlay.json'),
        {
          headers: overlayToken ? { Authorization: `Bearer ${overlayToken}` } : {},
          redirect: 'error',
        }
      );
      expect(result).toMatchObject({
        displayName: 'PublicPlayer',
        items: { collected: 10, percentage: 50, remaining: 10, total: 20 },
        mode: 'pvp',
        tasks: { completed: 20, percentage: 40, remaining: 30, total: 50 },
        userId: USER_ID,
        visibility: 'public',
      });
    }
  );
  it('projects profile progress against the streamer catalog even when the profile response uses old IDs', async () => {
    const task = '111111111111111111111111';
    const objective = '222222222222222222222222';
    const ledger = emptyTaskIdAliases();
    ledger.modes.regular = {
      tasks: { placeholder_quest: task },
      objectives: { placeholder_quest_obj1: { id: objective, taskId: task } },
    };
    mockDollarFetch.mockImplementation(async (input: string) => {
      if (input === `/api/profile/${USER_ID}/pvp`) {
        return {
          data: {
            taskCompletions: { placeholder_quest: { complete: true, timestamp: 19 } },
            taskObjectives: { placeholder_quest_obj1: { count: 3, timestamp: 19 } },
          },
          mode: 'pvp',
          userId: USER_ID,
          visibility: 'public',
        };
      }
      if (input === '/api/tarkov/tasks-core') {
        return { data: { tasks: [{ id: task }], taskIdAliases: ledger } };
      }
      if (input === '/api/tarkov/tasks-objectives') return { data: { tasks: [{ id: task }] } };
      if (input.includes('tarkov-data-overlay/main/dist/overlay.json')) return { editions: {} };
      throw new Error(`Unexpected fetch: ${input}`);
    });
    const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
    await handler(mockEvent as H3Event);
    expect(mockComputeStreamerKappaMetrics).toHaveBeenCalledWith(
      expect.objectContaining({
        taskCompletions: { [task]: { complete: true, timestamp: 19 } },
        taskObjectives: { [objective]: { count: 3, timestamp: 19 } },
      })
    );
  });
  it('does not log the configured token when the overlay request fails', async () => {
    const token = 'overlay-test-sentinel';
    vi.stubEnv('OVERLAY_TOKEN', token);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const logSinkFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));
    mockUseRuntimeConfig.mockReturnValue({
      logSinkUrl: 'https://logs.example.com/',
      public: { appUrl: 'https://tarkovtracker.org' },
    });
    const failedOverlayFetch = createFetch({
      fetch: vi
        .fn()
        .mockResolvedValue(new Response(null, { status: 403, statusText: 'Forbidden' })),
      Headers,
      AbortController,
    });
    mockDollarFetch.mockImplementation(async (input: string, options) => {
      if (input.includes('tarkov-data-overlay/main/dist/overlay.json')) {
        return failedOverlayFetch(input, options);
      }
      if (input === `/api/profile/${USER_ID}/pvp`) {
        return { data: {}, gameEdition: 4, mode: 'pvp', userId: USER_ID, visibility: 'public' };
      }
      return { data: { tasks: [] } };
    });
    const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
    await handler(mockEvent as H3Event);
    expect(mockDollarFetch).toHaveBeenCalledWith(
      expect.stringContaining('tarkov-data-overlay/main/dist/overlay.json'),
      { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' }
    );
    expect(warn).toHaveBeenCalledWith(
      '[StreamerKappaApi]',
      'Failed to fetch editions overlay for streamer metrics',
      expect.any(Error)
    );
    const logged = warn.mock.calls.map((args) => formatWithOptions({}, ...args)).join('\n');
    expect(logged).not.toContain(token);
    expect(logSinkFetch).toHaveBeenCalledWith(
      'https://logs.example.com/',
      expect.objectContaining({ method: 'POST' })
    );
    const sinkBodies = logSinkFetch.mock.calls.map(([, init]) => String(init?.body)).join('\n');
    expect(sinkBodies).not.toContain(token);
  });
  it('conceals legacy private shared profile errors with the generic not-found response', async () => {
    mockDollarFetch.mockRejectedValueOnce({
      statusCode: 403,
      statusMessage: 'Profile is private for this mode',
    });
    const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Profile not found',
    });
  });
  it('maps non-private 403 shared profile errors to service unavailable', async () => {
    mockDollarFetch.mockRejectedValueOnce({ statusCode: 403, statusMessage: 'Forbidden' });
    const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
    await expect(handler(mockEvent as H3Event)).rejects.toThrow('Shared profiles unavailable');
  });
  it.each([
    ['pvp', 'regular'],
    ['pve', 'pve'],
    ['seasonal', 'pvp-season'],
  ])(
    'retries a complete %s snapshot and always requests English strings',
    async (mode, gameMode) => {
      mockGetRouterParam.mockImplementation((_, key) => (key === 'mode' ? mode : USER_ID));
      let coreRequests = 0;
      const key = '@tt:regular:tasks:name';
      mockDollarFetch.mockImplementation(async (input: string, options) => {
        if (input.startsWith('/api/profile/')) return { data: {}, visibility: 'public' };
        if (!input.startsWith('/api/tarkov/')) return {};
        if (input.endsWith('/tasks-core')) coreRequests++;
        const release = input.endsWith('/strings') || coreRequests > 1 ? '2' : '1';
        options.onResponse({
          response: { headers: new Headers({ 'X-Catalog-Release': release }) },
        });
        if (input.endsWith('/strings')) return { data: { strings: { [key]: 'Second release' } } };
        if (input.endsWith('/tasks-core'))
          return { data: { tasks: [{ id: 'task-1', name: key, experience: coreRequests }] } };
        return {
          data: { tasks: [{ id: 'task-1', objectives: [{ id: 'objective', description: key }] }] },
        };
      });
      const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
      await handler(mockEvent as H3Event);
      expect(coreRequests).toBe(2);
      expect(mockProcessTaskData).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 'task-1',
          name: 'Second release',
          experience: 2,
          objectives: [{ id: 'objective', description: 'Second release' }],
        }),
      ]);
      const requests = mockDollarFetch.mock.calls.filter(([url]) => url.startsWith('/api/tarkov/'));
      expect(requests).toHaveLength(6);
      for (const [url, options] of requests) {
        expect(options.query).toEqual(url.endsWith('/strings') ? { lang: 'en' } : { gameMode });
      }
    }
  );
  it.each(['skew', 'missing-key', 'unavailable'])(
    'returns 503 after bounded snapshot failure: %s',
    async (failure) => {
      let coreRequests = 0;
      mockDollarFetch.mockImplementation(async (input: string, options) => {
        if (input.startsWith('/api/profile/')) return { data: {}, visibility: 'public' };
        if (!input.startsWith('/api/tarkov/')) return {};
        if (input.endsWith('/tasks-core')) coreRequests++;
        if (failure === 'unavailable') throw { statusCode: 503 };
        const table = input.endsWith('/strings');
        options.onResponse({
          response: {
            headers: new Headers({ 'X-Catalog-Release': table && failure === 'skew' ? '2' : '1' }),
          },
        });
        if (table)
          return {
            data: { strings: failure === 'missing-key' ? {} : { '@tt:key': 'Wrong release' } },
          };
        return { data: { tasks: [{ id: 'task-1', name: '@tt:key' }] } };
      });
      const { default: handler } = await import('@/server/api/streamer/[userId]/[mode]/kappa.get');
      await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
        statusCode: 503,
        statusMessage: 'Catalog snapshot unavailable',
      });
      expect(coreRequests).toBe(2);
      expect(mockComputeStreamerKappaMetrics).not.toHaveBeenCalled();
    }
  );
});
