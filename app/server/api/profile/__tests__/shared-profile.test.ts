// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_SITE_CONTEXT,
  createRouterStub,
  stubEdgeCache,
} from '@/server/utils/__tests__/eventStubs';
import type { H3Event } from 'h3';
const { mockGetRequestHeader, mockGetRouterParam, mockFetch, mockOverlay } = vi.hoisted(() => ({
  mockGetRequestHeader: vi.fn(),
  mockGetRouterParam: vi.fn(),
  mockFetch: vi.fn(),
  mockOverlay: vi.fn(),
}));
vi.mock('@/server/utils/overlay', () => ({ fetchOverlay: mockOverlay }));
const runtimeConfig = {
  apiProtection: {
    trustProxy: false,
  },
  profileChristmasFounderUserId: '',
  sharedProfileCacheTtlMs: 5000,
  sharedProfileRateLimitPerMinute: 120,
  supabaseAnonKey: 'anon-key',
  supabaseServiceKey: 'service-key',
  supabaseUrl: 'https://test.supabase.co',
  tarkovJsonBaseUrl: undefined as string | undefined,
};
const requestPublicModes = () =>
  mockGetRequestHeader.mockImplementation((_event, name: string) =>
    name === 'x-tarkovtracker-profile-modes' ? '1' : undefined
  );
const createAbortError = (): Error => {
  const error = new Error('aborted');
  error.name = 'AbortError';
  return error;
};
const progressResponse = (
  gameEdition = 4,
  legacy: { pve_data?: unknown; pvp_data?: unknown } = {}
) => ({
  ok: true,
  json: async () => [
    {
      game_edition: gameEdition,
      ...legacy,
      user_id: '11111111-1111-4111-8111-111111111111',
    },
  ],
});
const modeProgressResponse = (progressData: Record<string, unknown>, profilePublic = true) => ({
  ok: true,
  json: async () => [
    {
      profile_public: profilePublic,
      progress_data: progressData,
      user_id: '11111111-1111-4111-8111-111111111111',
    },
  ],
});
const preferencesResponse = (
  streamerMode = false,
  legacyVisibility: { pve?: boolean; pvp?: boolean } = {}
) => ({
  ok: true,
  json: async () => [
    {
      profile_share_pve_public: legacyVisibility.pve ?? false,
      profile_share_pvp_public: legacyVisibility.pvp ?? false,
      streamer_mode: streamerMode,
    },
  ],
});
const PROFILE_ID = '11111111-1111-4111-8111-111111111111';
const VIEWER_IDS: Record<string, string> = {
  'Bearer owner': PROFILE_ID,
  'Bearer viewer-one': '22222222-2222-4222-8222-222222222222',
  'Bearer viewer-two': '33333333-3333-4333-8333-333333333333',
};
type CachedProfileState = {
  appearance?: Record<string, unknown>;
  appearanceFails?: boolean;
  defaultMode: string;
  handleLookups: number;
  handleUserId: string;
  modeLookups: number;
  profilePublic: boolean;
  profileReads: number;
  seasonPicks?: unknown[];
  streamerMode: boolean;
};
const createCachedProfileState = (
  overrides: Partial<CachedProfileState> = {}
): CachedProfileState => ({
  defaultMode: 'pvp',
  handleLookups: 0,
  handleUserId: PROFILE_ID,
  modeLookups: 0,
  profilePublic: true,
  profileReads: 0,
  streamerMode: false,
  ...overrides,
});
const createCachedProfileFetch =
  (state: CachedProfileState) => async (url: string, init?: RequestInit) => {
    if (url.includes('/auth/v1/user')) {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const id = VIEWER_IDS[headers.Authorization ?? ''];
      return { ok: Boolean(id), json: async () => ({ id }) };
    }
    if (url.includes('/rest/v1/profile_handles?')) {
      state.handleLookups += 1;
      return { ok: true, json: async () => [{ user_id: state.handleUserId }] };
    }
    if (url.includes('profile_public=is.true')) {
      state.modeLookups += 1;
      return { ok: true, json: async () => [{ game_mode: state.defaultMode }] };
    }
    if (url.endsWith('&select=profile_public')) {
      return { ok: true, json: async () => [{ profile_public: state.profilePublic }] };
    }
    if (url.includes('select=user_id,progress_data,profile_public')) {
      state.profileReads += 1;
      return modeProgressResponse({ displayName: 'Example', level: 24 }, state.profilePublic);
    }
    if (url.includes('/rest/v1/user_progress?')) return progressResponse();
    if (url.includes('/rest/v1/user_preferences?')) return preferencesResponse(state.streamerMode);
    if (url.includes('/rpc/')) return { ok: true, json: async () => 2 };
    if (url.includes('/rest/v1/season_modifier_picks?')) {
      return { ok: true, json: async () => state.seasonPicks ?? [] };
    }
    if (url.includes('/rest/v1/user_profile_appearance?')) {
      if (state.appearanceFails) return { ok: false, status: 503 };
      return { ok: true, json: async () => (state.appearance ? [state.appearance] : []) };
    }
    if (url.includes('/shared_profile_supporter_badges?')) {
      return { ok: true, json: async () => [] };
    }
    throw new Error(`Unexpected test request: ${url}`);
  };
const withSharedProfileCache = async (run: (entries: Map<string, Response>) => Promise<void>) => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  runtimeConfig.sharedProfileCacheTtlMs = 15000;
  runtimeConfig.sharedProfileRateLimitPerMinute = 1000;
  vi.resetModules();
  const entries = stubEdgeCache();
  try {
    await run(entries);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', mockFetch as typeof fetch);
    vi.resetModules();
  }
};
const authorizeAs = (token: string | undefined) => {
  mockGetRequestHeader.mockImplementation((_event, name: string) =>
    name === 'authorization' ? token : undefined
  );
};
const requestShortLink = (mode: string) => {
  mockGetRouterParam.mockImplementation((_, key: string) => (key === 'userId' ? '@rat_one' : mode));
};
type CachedProfileChange = {
  preferencesUnavailable?: boolean;
  profilePublic?: boolean;
  streamerMode?: boolean;
};
const CACHED_SHORT_LINK_CHANGES: [string, CachedProfileChange, number][] = [
  ['the mode becomes private', { profilePublic: false }, 404],
  ['Streamer Mode turns on', { streamerMode: true }, 404],
  ['sharing preferences become unreadable', { preferencesUnavailable: true }, 503],
];
vi.mock('h3', async () => {
  const actual = await vi.importActual('h3');
  return {
    ...actual,
    getRequestHeader: mockGetRequestHeader,
    getRouterParam: mockGetRouterParam,
  };
});
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfig);
mockNuxtImport('useRouter', () => () => createRouterStub());
describe('Shared Profile API', () => {
  let mockEvent: Partial<H3Event>;
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch as typeof fetch);
    vi.clearAllMocks();
    mockFetch.mockReset();
    mockOverlay.mockReset();
    mockOverlay.mockResolvedValue({ overlay: null });
    runtimeConfig.apiProtection.trustProxy = false;
    runtimeConfig.profileChristmasFounderUserId = '';
    runtimeConfig.sharedProfileCacheTtlMs = 5000;
    runtimeConfig.sharedProfileRateLimitPerMinute = 120;
    runtimeConfig.supabaseAnonKey = 'anon-key';
    runtimeConfig.supabaseServiceKey = 'service-key';
    runtimeConfig.supabaseUrl = 'https://test.supabase.co';
    runtimeConfig.tarkovJsonBaseUrl = undefined;
    mockEvent = {
      node: {
        req: {} as H3Event['node']['req'],
        res: {
          setHeader: vi.fn(),
        } as unknown as H3Event['node']['res'],
      },
      context: {
        ...BASE_SITE_CONTEXT,
      },
    };
    mockGetRequestHeader.mockReturnValue(undefined);
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'pvp';
      return undefined;
    });
  });
  it.each([
    { handle: false, requester: null, calls: 1 },
    { handle: true, requester: 'viewer', calls: 1 },
    { handle: false, requester: 'viewer', calls: 2 },
  ])('checks profile buckets for %j', async ({ handle, requester, calls }) => {
    const { createProfileRateGuard } = await import('@/server/api/profile/[userId]/[mode].get');
    const consume = vi.fn().mockResolvedValue(true);
    const resolve = vi.fn().mockResolvedValue(requester);
    const guard = createProfileRateGuard(consume);
    expect(await guard('ip', 'target:pvp', handle, resolve)).toBe(handle ? null : requester);
    expect(consume).toHaveBeenCalledTimes(calls);
    expect(consume).toHaveBeenNthCalledWith(1, 'shared-profile:ip:ip');
    expect(resolve).toHaveBeenCalledTimes(handle ? 0 : 1);
    if (calls === 2)
      expect(consume).toHaveBeenNthCalledWith(2, 'shared-profile:requester:viewer:target:pvp');
  });
  it('denies before resolving authentication when the IP is exhausted', async () => {
    const { createProfileRateGuard } = await import('@/server/api/profile/[userId]/[mode].get');
    const resolve = vi.fn();
    const guard = createProfileRateGuard(async () => false);
    await expect(guard('ip', 'target:pvp', false, resolve)).rejects.toMatchObject({
      statusCode: 429,
    });
    expect(resolve).not.toHaveBeenCalled();
  });
  it('rejects invalid UUID', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return 'not-a-uuid';
      if (key === 'mode') return 'pvp';
      return undefined;
    });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toThrow('Invalid profile id');
    expect(mockOverlay).not.toHaveBeenCalled();
  });
  it('publishes only the selected appearance and revokes it on a cached profile', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState({
        appearance: {
          appearance: { accent: 'labs', bio: 'Test profile', tags: ['sherpa'], private: 'hidden' },
          tarkov_uid: 1234,
          raw_prefs: 'private',
        },
      });
      vi.stubGlobal('fetch', createCachedProfileFetch(state));
      requestShortLink('pvp');
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const event = mockEvent as H3Event;
      const profile = await handler(event);
      expect(profile).toMatchObject({
        appearance: { accent: 'labs', bio: 'Test profile', tags: ['sherpa'] },
        tarkovDevProfileUrl: 'https://tarkov.dev/players/regular/1234',
      });
      expect(profile).not.toHaveProperty('appearance.private');
      expect(profile).not.toHaveProperty('raw_prefs');
      expect(profile).not.toHaveProperty('userId');
      state.appearance = undefined;
      expect(await handler(event)).not.toHaveProperty('appearance');
      expect(state.profileReads).toBe(1);
    });
  });
  it('shares imported modifiers only on a public Seasonal profile that shows them', async () => {
    await withSharedProfileCache(async () => {
      const id = 'a'.repeat(24);
      const state = createCachedProfileState({
        seasonPicks: [{ season: 1, modifier_ids: [id, 'invalid'] }],
      });
      vi.stubGlobal('fetch', createCachedProfileFetch(state));
      const openAs = (mode: string) =>
        mockGetRouterParam.mockImplementation((_, key: string) =>
          key === 'userId' ? PROFILE_ID : mode
        );
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const event = mockEvent as H3Event;
      openAs('seasonal');
      expect(await handler(event)).toHaveProperty('seasonPicks', { 1: [id] });
      state.appearance = { appearance: { hiddenModules: ['modifiers'] }, tarkov_uid: null };
      expect(await handler(event)).not.toHaveProperty('seasonPicks');
      state.appearanceFails = true;
      expect(await handler(event)).not.toHaveProperty('seasonPicks');
      state.appearanceFails = false;
      state.appearance = undefined;
      state.streamerMode = true;
      expect(await handler(event)).not.toHaveProperty('seasonPicks');
      state.streamerMode = false;
      openAs('pvp');
      expect(await handler(event)).not.toHaveProperty('seasonPicks');
    });
  });
  it('suppresses published appearance for anonymous ID links in Streamer Mode', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState({
        appearance: { appearance: { bio: 'Test profile' }, tarkov_uid: 1234 },
      });
      vi.stubGlobal('fetch', createCachedProfileFetch(state));
      mockGetRouterParam.mockImplementation((_, key: string) =>
        key === 'userId' ? PROFILE_ID : 'pvp'
      );
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const event = mockEvent as H3Event;
      expect(await handler(event)).toHaveProperty('appearance');
      state.streamerMode = true;
      const profile = await handler(event);
      expect(profile).not.toHaveProperty('appearance');
      expect(profile).not.toHaveProperty('tarkovDevProfileUrl');
      expect(state.profileReads).toBe(1);
    });
  });
  it.each(['supporter', 'active_subscriber'])('only exposes the %s badge label', async (badge) => {
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'Rat One', level: 18 }))
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { badge, christmas_2026: true, stripe_customer_id: 'private', amount_total: 123 },
        ],
      });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result).toMatchObject({ supporterBadge: badge, christmas2026: true });
    expect(JSON.stringify(result)).not.toContain('stripe_customer_id');
    expect(JSON.stringify(result)).not.toContain('amount_total');
    expect(String(mockFetch.mock.calls[3]?.[0])).toContain(
      '/rest/v1/shared_profile_supporter_badges?select=badge,christmas_2026&user_id=eq.11111111-1111-4111-8111-111111111111&game_mode=eq.pvp&season_number=eq.0&limit=1'
    );
  });
  it.each([
    ['11111111-1111-4111-8111-111111111111', 'supporter', true],
    ['22222222-2222-4222-8222-222222222222', 'supporter', undefined],
    ['11111111-1111-4111-8111-111111111111', null, undefined],
  ] as const)(
    'projects the Founder badge only for the configured visible profile',
    async (founderId, badge, expected) => {
      runtimeConfig.profileChristmasFounderUserId = founderId;
      mockFetch
        .mockResolvedValueOnce(progressResponse())
        .mockResolvedValueOnce(modeProgressResponse({ displayName: 'Rat One', level: 18 }))
        .mockResolvedValueOnce(preferencesResponse())
        .mockResolvedValueOnce({ ok: true, json: async () => (badge ? [{ badge }] : []) });
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const result = await handler(mockEvent as H3Event);
      expect('founderChristmas2026' in result ? result.founderChristmas2026 : undefined).toBe(
        expected
      );
      expect(result).not.toHaveProperty('christmas2026');
      expect(result).not.toHaveProperty('profileChristmasFounderUserId');
    }
  );
  it('projects retired quest progress for public profiles using only aliases for the requested mode', async () => {
    const task = '111111111111111111111111';
    const objective = '222222222222222222222222';
    const ledger = emptyTaskIdAliases();
    ledger.modes.regular = {
      tasks: { placeholder_quest: task },
      objectives: { placeholder_quest_obj1: { id: objective, taskId: task } },
    };
    ledger.modes.pve = {
      tasks: { placeholder_unrelated: '333333333333333333333333' },
      objectives: {},
    };
    mockOverlay.mockResolvedValue({ overlay: { taskIdAliases: ledger } });
    const recorded = {
      level: 24,
      taskCompletions: {
        placeholder_quest: { complete: false, timestamp: 21 },
        [task]: { complete: true, timestamp: 20 },
        placeholder_unrelated: { complete: true, timestamp: 23 },
      },
      taskObjectives: {
        placeholder_quest_obj1: { count: 2, timestamp: 21 },
        [objective]: { complete: false, count: 8, timestamp: 20 },
      },
      taskAvailability: {
        placeholder_quest: { requirements: '', timestamp: 21 },
        [task]: { requirements: 'requirements-v1', timestamp: 20 },
      },
    };
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse(recorded))
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce(Response.json([]));
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.data?.taskCompletions).toEqual({
      [task]: { complete: false, timestamp: 21 },
      placeholder_unrelated: { complete: true, timestamp: 23 },
    });
    expect(result.data?.taskObjectives).toEqual({
      [objective]: { complete: false, count: 2, timestamp: 21 },
    });
    expect(result.data?.taskAvailability).toEqual({
      [task]: { requirements: '', timestamp: 21 },
    });
    expect(recorded.taskObjectives.placeholder_quest_obj1.count).toBe(2);
  });
  it('keeps shared profiles available before the badge migration is deployed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'Rat One', level: 18 }))
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: false, status: 404 });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result).toMatchObject({ visibility: 'public' });
    expect(result).not.toHaveProperty('supporterBadge');
    expect(warn).toHaveBeenCalledWith(
      '[SharedProfileSupporterBadge]',
      'Supporter badge lookup returned an unsuccessful response',
      { status: 404 }
    );
  });
  it('opens the public PvE mode from a short link without returning the account ID', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) =>
      key === 'userId' ? '@rat_one' : 'default'
    );
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(Response.json([{ game_mode: 'pve' }]))
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ level: 24 }))
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result).toMatchObject({ mode: 'pve', visibility: 'public' });
    expect(result).not.toHaveProperty('userId');
    expect(String(mockFetch.mock.calls[0]?.[0])).toContain(
      '/rest/v1/profile_handles?select=user_id&handle=eq.rat_one&limit=1'
    );
    expect(String(mockFetch.mock.calls[1]?.[0])).toContain('profile_public=is.true');
    expect(String(mockFetch.mock.calls[3]?.[0])).toContain('game_mode=eq.pve');
  });
  it.each([
    ['handle lookup disconnect', 'pve', [], new Error('network error'), 503],
    [
      'default-mode lookup disconnect',
      'default',
      [progressResponse()],
      new Error('network error'),
      503,
    ],
    ['lookup timeout', 'pve', [], { statusCode: 504 }, 504],
  ])('normalizes a %s', async (_label, mode, earlierResponses, failure, statusCode) => {
    mockGetRouterParam.mockImplementation((_, key: string) =>
      key === 'userId' ? '@rat_one' : mode
    );
    for (const response of earlierResponses) mockFetch.mockResolvedValueOnce(response);
    mockFetch.mockRejectedValueOnce(failure);
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode });
  });
  it.each([
    ['private mode', false, preferencesResponse(), 404],
    ['Streamer Mode', true, preferencesResponse(true), 404],
    ['public mode with unavailable preferences', true, { ok: false, status: 500 }, 503],
    ['private mode with unavailable preferences', false, { ok: false, status: 500 }, 404],
  ])(
    'does not reveal a handle profile with %s',
    async (_label, isPublic, preferences, statusCode) => {
      mockGetRouterParam.mockImplementation((_, key: string) =>
        key === 'userId' ? '@rat_one' : 'pvp'
      );
      mockFetch
        .mockResolvedValueOnce(progressResponse())
        .mockResolvedValueOnce(progressResponse())
        .mockResolvedValueOnce(modeProgressResponse({ level: 24 }, isPublic))
        .mockResolvedValueOnce(preferences);
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode });
    }
  );
  it.each(['pvp', 'pve', 'seasonal'])(
    'returns the %s effective baseline without modifying recorded progress',
    async (mode) => {
      const recorded = {
        level: 24,
        achievements: {
          '6512ea46f7a078264a4376e4': { complete: true, timestamp: 12 },
          '6512ea46f7a078264a4376e5': { complete: false, timestamp: 13 },
        },
        storyChapters: {
          tour: {
            objectives: {
              escape: { complete: false, timestamp: 31 },
              therapist: { complete: false },
            },
          },
        },
      };
      mockOverlay.mockResolvedValue({
        overlay: {
          storyChapters: {
            tour: {
              id: 'tour',
              order: 1,
              objectives: {
                escape: {
                  id: 'escape',
                  type: 'main',
                  description: 'Escape',
                  completionPolicy: 'tutorial',
                },
                therapist: { id: 'therapist', type: 'main', description: 'Talk' },
              },
            },
          },
        },
      });
      mockGetRouterParam.mockImplementation((_, key: string) =>
        key === 'mode' ? mode : '11111111-1111-4111-8111-111111111111'
      );
      let empty = false;
      mockFetch.mockImplementation(async (url: string) => {
        if (url.includes('/rpc/')) return { ok: true, json: async () => 2 };
        if (url.includes('user_game_mode_progress'))
          return modeProgressResponse(empty ? {} : recorded);
        if (url.includes('user_preferences')) return preferencesResponse();
        return progressResponse();
      });
      const before = JSON.stringify(recorded);
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const result = await handler(mockEvent as H3Event);
      expect(result.data?.achievements).toEqual({
        '6512ea46f7a078264a4376e4': { complete: true, timestamp: 12 },
      });
      expect(result.data?.storyChapters?.tour?.objectives).toEqual({
        escape: { complete: true },
        therapist: { complete: false },
      });
      expect(result.data?.storyChapters?.tour?.complete).not.toBe(true);
      expect(JSON.stringify(recorded)).toBe(before);
      empty = true;
      const blank = await handler(mockEvent as H3Event);
      expect(blank.data).toEqual({
        storyChapters: { tour: { objectives: { escape: { complete: true } } } },
      });
      empty = false;
      mockOverlay.mockResolvedValue({ overlay: { storyChapters: {} } });
      expect((await handler(mockEvent as H3Event)).data?.storyChapters).toEqual(
        recorded.storyChapters
      );
      mockOverlay.mockRejectedValueOnce(new Error('Metadata unavailable'));
      expect((await handler(mockEvent as H3Event)).data?.storyChapters).toEqual(
        recorded.storyChapters
      );
      expect(
        mockFetch.mock.calls
          .filter(([url]) => String(url).includes('/rest/v1/user_game_mode_progress'))
          .every(([, init]) => !init?.method || init.method === 'GET')
      ).toBe(true);
    }
  );
  it('rejects invalid mode', async () => {
    // No metadata fetch may bypass the validated account/mode boundary.
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'invalid';
      return undefined;
    });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toThrow('Invalid profile mode');
    expect(mockOverlay).not.toHaveBeenCalled();
  });
  it('returns 500 when Supabase config is missing', async () => {
    runtimeConfig.supabaseUrl = '';
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 500,
      statusMessage: 'Missing Supabase configuration for shared profiles',
    });
  });
  it.each(['not-a-url', 'ftp://test.supabase.co', '   '])(
    'rejects invalid Supabase URL %s before fetching',
    async (url) => {
      runtimeConfig.supabaseUrl = url;
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 500 });
      expect(mockFetch).not.toHaveBeenCalled();
    }
  );
  it('normalizes the Supabase URL for authentication and all profile reads', async () => {
    runtimeConfig.supabaseUrl = ' https://test.supabase.co/?source=config#fragment ';
    mockGetRequestHeader.mockReturnValue('Bearer user-token');
    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: '11111111-1111-4111-8111-111111111111' }));
      }
      if (url.includes('/rest/v1/user_game_mode_progress?'))
        return modeProgressResponse({ level: 24 });
      if (url.includes('/rest/v1/user_preferences?')) return preferencesResponse();
      return progressResponse();
    });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await handler(mockEvent as H3Event);
    const urls = mockFetch.mock.calls.map(([url]) => url as string);
    expect(urls).toContain('https://test.supabase.co/auth/v1/user');
    const restUrls = urls.filter((url) => url.includes('/rest/v1/'));
    expect(restUrls).toHaveLength(4);
    for (const url of urls) {
      expect(url).not.toContain('source=config');
      expect(url).not.toContain('#fragment');
      expect(url).toMatch(/^https:\/\/test\.supabase\.co\/(auth|rest)\/v1\//);
    }
  });
  it('serves shared profiles in production mode', async () => {
    // Old/unavailable policy metadata retains the existing recorded read model.
    const originalNodeEnv = process.env.NODE_ENV;
    const storyChapters = { tour: { objectives: { escape: { complete: false, timestamp: 29 } } } };
    process.env.NODE_ENV = 'production';
    vi.resetModules();
    try {
      mockFetch
        .mockResolvedValueOnce(progressResponse())
        .mockResolvedValueOnce(
          modeProgressResponse({ displayName: 'PublicPlayer', level: 24, storyChapters })
        )
        .mockResolvedValueOnce(preferencesResponse());
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      await expect(handler(mockEvent as H3Event)).resolves.toEqual({
        data: { displayName: 'PublicPlayer', level: 24, storyChapters },
        gameEdition: 4,
        mode: 'pvp',
        userId: '11111111-1111-4111-8111-111111111111',
        visibility: 'public',
      });
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
      vi.resetModules();
    }
  });
  it('returns 504 when auth context resolution times out', async () => {
    vi.useFakeTimers();
    runtimeConfig.supabaseServiceKey = '';
    mockGetRequestHeader.mockImplementation((_, key: string) => {
      if (key === 'authorization') return 'Bearer owner-token';
      return undefined;
    });
    mockFetch.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(createAbortError()), { once: true });
        })
    );
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = handler(mockEvent as H3Event);
    const expectation = expect(result).rejects.toMatchObject({
      statusCode: 504,
      statusMessage: 'Timed out while validating shared profile access',
    });
    await vi.advanceTimersByTimeAsync(8000);
    await expectation;
  });
  it('returns 504 when shared profile resource loading times out', async () => {
    mockFetch.mockRejectedValueOnce(createAbortError());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 504,
      statusMessage: 'Timed out while loading shared profile data',
    });
  });
  it.each(['user_progress?', 'user_game_mode_progress?', 'user_preferences?'])(
    'returns 504 when the %s response body stalls after headers',
    async (stalledPath) => {
      vi.useFakeTimers();
      const signals: AbortSignal[] = [];
      mockFetch.mockImplementation(async (url: string, init: RequestInit) => {
        const signal = init.signal!;
        signals.push(signal);
        if (url.includes(stalledPath)) {
          return {
            ok: true,
            arrayBuffer: () =>
              new Promise((_, reject) => {
                signal.addEventListener('abort', () => reject(createAbortError()), { once: true });
              }),
            json: () => new Promise(() => {}),
          };
        }
        if (url.includes('user_game_mode_progress?')) return modeProgressResponse({ level: 24 });
        if (url.includes('user_preferences?')) return preferencesResponse();
        return progressResponse();
      });
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const expectation = expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
        statusCode: 504,
        statusMessage: 'Timed out while loading shared profile data',
      });
      await vi.advanceTimersByTimeAsync(8000);
      await expectation;
      expect(signals).toHaveLength(3);
      expect(signals.every((signal) => signal.aborted)).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    }
  );
  it('returns 502 when shared profile resources cannot be loaded', async () => {
    mockFetch.mockRejectedValueOnce(new Error('upstream failure'));
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 502,
      statusMessage: 'Failed to load shared profile data',
    });
  });
  it('returns 500 when profile query fails', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 500,
      statusMessage: 'Failed to load profile data',
    });
  });
  it('returns 404 when profile does not exist', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Profile not found',
    });
  });
  it.each(['pvp', 'pve', 'seasonal'])(
    'does not distinguish absent, private or missing %s mode profiles',
    async (mode) => {
      mockGetRouterParam.mockImplementation((_, key: string) =>
        key === 'userId' ? '11111111-1111-4111-8111-111111111111' : mode
      );
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      for (const state of ['absent', 'private', 'missing_mode']) {
        mockFetch.mockReset();
        if (mode === 'seasonal') mockFetch.mockResolvedValueOnce({ ok: true, json: async () => 2 });
        mockFetch
          .mockResolvedValueOnce(
            state === 'absent' ? { ok: true, json: async () => [] } : progressResponse()
          )
          .mockResolvedValueOnce(
            state === 'private'
              ? modeProgressResponse({ displayName: 'PrivatePlayer', level: 42 }, false)
              : { ok: true, json: async () => [] }
          )
          .mockResolvedValueOnce(preferencesResponse());
        await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
          statusCode: 404,
          statusMessage: 'Profile not found',
          message: 'Profile not found',
          data: undefined,
        });
        expect(mockOverlay).not.toHaveBeenCalled();
      }
    }
  );
  it.each([
    { handle: false, active: 2, expected: ['pvp', 'pve'] },
    { handle: true, active: 1, expected: ['pvp', 'pve', 'seasonal'] },
  ])(
    'only includes active and public navigation modes (handle=$handle)',
    async ({ handle, active, expected }) => {
      requestPublicModes();
      if (handle) {
        mockGetRouterParam.mockImplementation((_, key: string) =>
          key === 'userId' ? '@example' : 'pvp'
        );
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
        });
      }
      mockFetch
        .mockResolvedValueOnce(progressResponse())
        .mockResolvedValueOnce(modeProgressResponse({ level: 24 }))
        .mockResolvedValueOnce(preferencesResponse())
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            { game_mode: 'pve', season_number: 0 },
            { game_mode: 'seasonal', season_number: 1 },
          ],
        })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => active });
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const result = await handler(mockEvent as H3Event);
      expect(result.publicModes).toEqual(expected);
      expect(
        mockFetch.mock.calls.some(([url]) =>
          String(url).includes('profile_public=is.true&game_mode=neq.pvp')
        )
      ).toBe(true);
      if (handle) expect(result).not.toHaveProperty('userId');
    }
  );
  it('returns the active profile when public mode options cannot be loaded', async () => {
    requestPublicModes();
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ level: 24 }))
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: false, status: 503 });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).resolves.toMatchObject({
      data: { level: 24 },
      publicModes: ['pvp'],
      visibility: 'public',
    });
  });
  it.each([
    { lookup: 'public modes', expected: ['pvp'] },
    { lookup: 'season', expected: ['pvp', 'pve'] },
  ])('keeps known mode options when the $lookup lookup times out', async ({ lookup, expected }) => {
    vi.useFakeTimers();
    requestPublicModes();
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ level: 24 }))
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [] });
    if (lookup === 'season') {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { game_mode: 'pve', season_number: 0 },
          { game_mode: 'seasonal', season_number: 1 },
        ],
      });
    }
    mockFetch.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(createAbortError()), { once: true });
        })
    );
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = handler(mockEvent as H3Event);
    const completed = vi.fn();
    void result.then(completed, completed);
    await vi.advanceTimersByTimeAsync(600);
    expect(completed).toHaveBeenCalledOnce();
    await expect(result).resolves.toMatchObject({
      data: { level: 24 },
      publicModes: expected,
    });
    expect(vi.getTimerCount()).toBe(0);
  });
  it('returns public shared profile when mode is public', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'PublicPlayer', level: 24 }))
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result).toEqual({
      data: { displayName: 'PublicPlayer', level: 24 },
      gameEdition: 4,
      mode: 'pvp',
      userId: '11111111-1111-4111-8111-111111111111',
      visibility: 'public',
    });
    const restCalls = mockFetch.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter((url) => url.pathname.includes('/rest/v1/'));
    expect(restCalls).toHaveLength(5);
    expect(
      restCalls.find((url) => url.pathname.endsWith('/user_progress'))?.searchParams.get('select')
    ).toBe('user_id,game_edition');
  });
  it('keeps missing normalized profiles private despite legacy sharing preferences', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse(3, { pvp_data: { level: 39 } }))
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce(preferencesResponse(false, { pvp: true }))
      .mockResolvedValueOnce({ ok: true, json: async () => [{ pvp_data: { level: 39 } }] });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Profile not found',
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
  it('returns empty progress for public normalized placeholders without reading legacy data', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse(3, { pvp_data: { level: 39 } }))
      .mockResolvedValueOnce(
        modeProgressResponse({ displayName: 'Placeholder', taskCompletions: {} })
      )
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [{ pvp_data: { level: 39 } }] });
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    expect(await handler(mockEvent as H3Event)).toMatchObject({ data: {}, gameEdition: 3 });
    expect(mockFetch).toHaveBeenCalledTimes(5);
    expect(String(mockFetch.mock.calls[3]?.[0])).toContain('/shared_profile_supporter_badges?');
  });
  it('loads Seasonal profiles from the active season row', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'seasonal';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => 2 })
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'SeasonOne', level: 18 }))
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(String(mockFetch.mock.calls[2]?.[0])).toContain('game_mode=eq.seasonal');
    expect(String(mockFetch.mock.calls[2]?.[0])).toContain('season_number=eq.2');
    expect(result).toMatchObject({
      data: { displayName: 'SeasonOne', level: 18 },
      mode: 'seasonal',
      visibility: 'public',
    });
  });
  it('conceals a missing Seasonal row with the generic not-found response', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'seasonal';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => 2 })
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Profile not found',
    });
  });
  it('returns an empty owner payload when the Seasonal row does not exist yet', async () => {
    mockGetRequestHeader.mockImplementation((_, key: string) => {
      if (key === 'authorization') return 'Bearer owner-token';
      return undefined;
    });
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'seasonal';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => 2 })
      .mockResolvedValueOnce(progressResponse(2))
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result).toMatchObject({ data: null, mode: 'seasonal', visibility: 'owner' });
  });
  it('derives failed branch tasks from task failure metadata', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'pve';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(
        modeProgressResponse({
          level: 33,
          taskCompletions: {
            '597a0f5686f774273b74f676': {
              active: true,
              complete: false,
              failed: false,
            },
            '597a160786f77477531d39d2': {
              active: false,
              complete: true,
              failed: false,
              timestamp: 2000,
            },
            legacy: { complete: false, failed: false },
          },
        })
      )
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              tasks: {
                '597a0f5686f774273b74f676': {
                  id: '597a0f5686f774273b74f676',
                  failConditions: [
                    {
                      type: 'taskStatus',
                      status: ['complete'],
                      task: '597a160786f77477531d39d2',
                    },
                  ],
                },
                '597a160786f77477531d39d2': {
                  id: '597a160786f77477531d39d2',
                  failConditions: [],
                },
              },
            },
          }),
          {
            headers: { 'Content-Type': 'application/json' },
            status: 200,
          }
        )
      );
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(mockFetch.mock.calls.map(([url]) => url)).toContain('https://json.tarkov.dev/pve/tasks');
    expect(result.mode).toBe('pve');
    expect(result.data?.taskCompletions).toMatchObject({
      '597a0f5686f774273b74f676': { active: false, complete: true, failed: true },
      '597a160786f77477531d39d2': { active: false, complete: true, failed: false },
    });
    expect(result.data?.taskCompletions?.legacy).not.toHaveProperty('active');
  });
  it('uses the configured Tarkov JSON base for failure metadata', async () => {
    runtimeConfig.tarkovJsonBaseUrl = 'https://json-mirror.example';
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(
        modeProgressResponse({
          level: 24,
          taskCompletions: { target: { complete: false, failed: false } },
        })
      )
      .mockResolvedValueOnce(preferencesResponse())
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { tasks: {} } }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        })
      );
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await handler(mockEvent as H3Event);
    expect(mockFetch.mock.calls.map(([url]) => url)).toContain(
      'https://json-mirror.example/regular/tasks'
    );
  });
  it('removes non-progress fields from shared profile payload', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(
        modeProgressResponse({
          displayName: 'PublicPlayer',
          level: 24,
          privateEmail: 'leak@example.com',
          secretToken: 'do-not-share',
        })
      )
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.data).toEqual({ displayName: 'PublicPlayer', level: 24 });
  });
  it('preserves active API task updates and drops unsupported update states', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(
        modeProgressResponse({
          level: 24,
          lastApiUpdate: {
            id: 'update-1',
            at: 1000,
            source: 'api',
            tasks: [
              { id: 'task-active', state: 'active' },
              { id: 'task-invalid', state: 'queued' },
            ],
          },
        })
      )
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.data?.lastApiUpdate).toMatchObject({
      id: 'update-1',
      tasks: [{ id: 'task-active', state: 'active' }],
    });
  });
  it('hides display name for public pvp profile when privacy mode is enabled', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'PublicPlayer', level: 24 }))
      .mockResolvedValueOnce(preferencesResponse(true));
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.data).toEqual({ level: 24 });
  });
  it('hides display name for public pve profile when privacy mode is enabled', async () => {
    mockGetRouterParam.mockImplementation((_, key: string) => {
      if (key === 'userId') return '11111111-1111-4111-8111-111111111111';
      if (key === 'mode') return 'pve';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce(progressResponse())
      .mockResolvedValueOnce(modeProgressResponse({ displayName: 'PublicPvePlayer', level: 31 }))
      .mockResolvedValueOnce(preferencesResponse(true));
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.mode).toBe('pve');
    expect(result.data).toEqual({ level: 31 });
  });
  it('blocks private shared profile for other users', async () => {
    mockFetch
      .mockResolvedValueOnce(progressResponse(3))
      .mockResolvedValueOnce(modeProgressResponse({ level: 17 }, false))
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Profile not found',
    });
  });
  it('allows owner to view private profile without service key', async () => {
    runtimeConfig.supabaseServiceKey = '';
    mockGetRequestHeader.mockImplementation((_, key: string) => {
      if (key === 'authorization') return 'Bearer owner-token';
      return undefined;
    });
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
      })
      .mockResolvedValueOnce(progressResponse(2))
      .mockResolvedValueOnce(modeProgressResponse({ level: 12 }, false))
      .mockResolvedValueOnce(preferencesResponse());
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    const result = await handler(mockEvent as H3Event);
    expect(result.visibility).toBe('owner');
    expect(result).toHaveProperty('profilePublic', false);
    expect(result.data).toEqual({ level: 12 });
  });
  it('returns unavailable when service key is missing for non-owner view', async () => {
    runtimeConfig.supabaseServiceKey = '';
    const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
    await expect(handler(mockEvent as H3Event)).rejects.toThrow(
      'Shared profiles unavailable on this environment'
    );
  });
  it.each(['pvp', 'seasonal'])(
    'refreshes %s cache on expiry or database rollover',
    async (mode) => {
      const originalNodeEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'development';
        runtimeConfig.sharedProfileCacheTtlMs = mode === 'seasonal' ? 5000 : 50;
        runtimeConfig.sharedProfileRateLimitPerMinute = 1000;
        mockGetRouterParam.mockImplementation((_, key: string) =>
          key === 'mode' ? mode : '11111111-1111-4111-8111-111111111111'
        );
        vi.resetModules();
        stubEdgeCache();
        let now = 0;
        let season = 2;
        let lookupOk = true;
        let visibilityOk = true;
        let visibilityRejects = false;
        let profilePublic = true;
        let preferencesOk = false;
        let preferencesReject = false;
        let streamerMode = false;
        let level = 24;
        let showBadge = true;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        mockFetch.mockImplementation(async (url: string) => {
          if (url.includes('/rpc/')) return { ok: lookupOk, json: async () => season };
          if (url.endsWith('&select=profile_public')) {
            if (visibilityRejects) throw new Error('Visibility connection failed');
            return {
              ok: visibilityOk,
              json: async () => [{ profile_public: profilePublic }],
            };
          }
          if (url.includes('/user_game_mode_progress?'))
            return modeProgressResponse({ displayName: 'Example', level }, profilePublic);
          if (url.includes('/user_progress?')) return progressResponse();
          if (url.includes('/user_preferences?')) {
            if (preferencesReject) throw new Error('Unavailable');
            return preferencesOk ? preferencesResponse(streamerMode) : { ok: false, status: 503 };
          }
          if (url.includes('/shared_profile_supporter_badges?')) {
            return { ok: true, json: async () => (showBadge ? [{ badge: 'supporter' }] : []) };
          }
          throw new Error(`Unexpected test request: ${url}`);
        });
        const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
        const degraded = await handler(mockEvent as H3Event);
        expect(degraded.data).toEqual({ level: 24 });
        preferencesOk = true;
        expect(await handler(mockEvent as H3Event)).toMatchObject({
          data: { displayName: 'Example', level: 24 },
          supporterBadge: 'supporter',
        });
        now = 30;
        level = 30;
        expect(await handler(mockEvent as H3Event)).toMatchObject({
          data: { level: 24 },
          supporterBadge: 'supporter',
        });
        preferencesOk = false;
        expect((await handler(mockEvent as H3Event)).data).toEqual({ level: 24 });
        preferencesOk = true;
        preferencesReject = true;
        expect((await handler(mockEvent as H3Event)).data).toEqual({ level: 24 });
        preferencesReject = false;
        streamerMode = true;
        expect((await handler(mockEvent as H3Event)).data).toEqual({ level: 24 });
        streamerMode = false;
        showBadge = false;
        const cached = await handler(mockEvent as H3Event);
        expect(cached.data).toEqual({ displayName: 'Example', level: 24 });
        expect(cached).not.toHaveProperty('supporterBadge');
        profilePublic = false;
        await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 404 });
        visibilityOk = false;
        await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 503 });
        profilePublic = true;
        visibilityOk = true;
        visibilityRejects = true;
        await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 503 });
        visibilityRejects = false;
        now = 60;
        season = 3;
        expect((await handler(mockEvent as H3Event)).data).toEqual({
          displayName: 'Example',
          level: 30,
        });
        const reads = mockFetch.mock.calls.filter((call) =>
          String(call[0]).includes('select=user_id,progress_data,profile_public')
        );
        expect(reads).toHaveLength(3);
        expect(String(reads[0]?.[0])).toContain(`season_number=eq.${mode === 'seasonal' ? 2 : 0}`);
        expect(String(reads[2]?.[0])).toContain(`season_number=eq.${mode === 'seasonal' ? 3 : 0}`);
        if (mode === 'seasonal') {
          lookupOk = false;
          await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 503 });
        }
      } finally {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        vi.unstubAllGlobals();
        vi.stubGlobal('fetch', mockFetch as typeof fetch);
        vi.resetModules();
      }
    }
  );
  it('serves one cached public payload to every viewer', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      authorizeAs('Bearer viewer-one');
      const first = await handler(mockEvent as H3Event);
      authorizeAs('Bearer viewer-two');
      const second = await handler(mockEvent as H3Event);
      expect(first).toMatchObject({
        data: { displayName: 'Example', level: 24 },
        mode: 'pvp',
        visibility: 'public',
      });
      expect(first).not.toHaveProperty('profilePublic');
      expect(second).toEqual(first);
      expect(state.profileReads).toBe(1);
    });
  });
  it('keeps owner payloads out of the shared public cache entry', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      authorizeAs('Bearer owner');
      const owner = await handler(mockEvent as H3Event);
      expect(owner).toMatchObject({ profilePublic: true, visibility: 'owner' });
      authorizeAs(undefined);
      const shared = await handler(mockEvent as H3Event);
      expect(shared).toMatchObject({ visibility: 'public' });
      expect(shared).not.toHaveProperty('profilePublic');
      expect(state.profileReads).toBe(2);
    });
  });
  it('caches short-link progress without exposing the account id', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      requestShortLink('default');
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const first = await handler(mockEvent as H3Event);
      const second = await handler(mockEvent as H3Event);
      expect(first).toMatchObject({
        data: { displayName: 'Example', level: 24 },
        mode: 'pvp',
        visibility: 'public',
      });
      expect(first).not.toHaveProperty('userId');
      expect(second).toEqual(first);
      expect(state.handleLookups).toBe(2);
      expect(state.modeLookups).toBe(2);
      expect(state.profileReads).toBe(1);
    });
  });
  it('resolves the current short-link account even for an explicit mode request', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      requestShortLink('default');
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      await handler(mockEvent as H3Event);
      requestShortLink('pve');
      const explicit = await handler(mockEvent as H3Event);
      expect(explicit).toMatchObject({ mode: 'pve', visibility: 'public' });
      expect(explicit).not.toHaveProperty('userId');
      expect(state.handleLookups).toBe(2);
      expect(state.modeLookups).toBe(1);
      expect(state.profileReads).toBe(2);
    });
  });
  it('rejects a released handle and resolves its new owner with cached progress still warm', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      requestShortLink('default');
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      await handler(mockEvent as H3Event);
      expect(state.modeLookups).toBe(1);
      state.handleUserId = '';
      await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode: 404 });
      state.handleUserId = '44444444-4444-4444-8444-444444444444';
      state.defaultMode = 'pve';
      const reclaimed = await handler(mockEvent as H3Event);
      expect(reclaimed).toMatchObject({ mode: 'pve', visibility: 'public' });
      expect(reclaimed).not.toHaveProperty('userId');
      expect(state.modeLookups).toBe(2);
    });
  });
  it('skips requester auth resolution for short links', async () => {
    await withSharedProfileCache(async () => {
      const state = createCachedProfileState();
      requestShortLink('pvp');
      mockFetch.mockImplementation(createCachedProfileFetch(state));
      authorizeAs('Bearer owner');
      const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
      const result = await handler(mockEvent as H3Event);
      expect(result).toMatchObject({ visibility: 'public' });
      expect(result).not.toHaveProperty('userId');
      expect(result).not.toHaveProperty('profilePublic');
      const authCalls = mockFetch.mock.calls.filter(([url]) =>
        String(url).includes('/auth/v1/user')
      );
      expect(authCalls).toHaveLength(0);
    });
  });
  it.each(CACHED_SHORT_LINK_CHANGES)(
    'stops serving a cached short-link payload when %s',
    async (_label, change, statusCode) => {
      await withSharedProfileCache(async () => {
        const state = createCachedProfileState();
        let preferencesUnavailable = false;
        requestShortLink('pvp');
        const respond = createCachedProfileFetch(state);
        mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
          if (preferencesUnavailable && url.includes('/rest/v1/user_preferences?')) {
            return { ok: false, status: 503 };
          }
          return respond(url, init);
        });
        const { default: handler } = await import('@/server/api/profile/[userId]/[mode].get');
        await expect(handler(mockEvent as H3Event)).resolves.toMatchObject({
          visibility: 'public',
        });
        Object.assign(state, {
          profilePublic: change.profilePublic ?? state.profilePublic,
          streamerMode: change.streamerMode ?? state.streamerMode,
        });
        preferencesUnavailable = change.preferencesUnavailable === true;
        await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({ statusCode });
      });
    }
  );
});
