// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mockFetch = vi.fn();
const mockSupabaseReady = vi.fn();
const runtimeConfig = {
  public: {} as Record<string, string>,
};
const mockSupabaseClient = {
  auth: {
    getSession: vi.fn(),
    refreshSession: vi.fn(),
  },
  from: vi.fn(() => {
    const table = {
      delete: vi.fn(() => table),
      eq: vi.fn(() => table),
    };
    return table;
  }),
  functions: {
    invoke: vi.fn(),
  },
};
mockNuxtImport('useRouter', () => () => ({
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
  afterEach: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    client: mockSupabaseClient,
    ready: mockSupabaseReady,
  },
}));
mockNuxtImport('useRuntimeConfig', () => () => ({
  public: runtimeConfig.public,
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));
describe('useEdgeFunctions.getTeamMembers', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal('$fetch', mockFetch);
    runtimeConfig.public = {};
    mockSupabaseReady.mockResolvedValue(undefined);
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token-1' } },
      error: null,
    });
    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: { access_token: 'token-2' } },
      error: null,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('rejects malformed team id before making requests', async () => {
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1&select=*')).rejects.toThrow(
      'Invalid team id'
    );
    expect(mockSupabaseClient.auth.getSession).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockSupabaseClient.functions.invoke).not.toHaveBeenCalled();
  });
  it('throws the retry server error after refreshing the session', async () => {
    const firstError = { status: 401 };
    const secondError = { status: 500 };
    mockFetch.mockRejectedValueOnce(firstError).mockRejectedValueOnce(secondError);
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1')).rejects.toBe(secondError);
    expect(mockSupabaseClient.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      '/api/team/members',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer token-1',
        },
        method: 'GET',
        query: { teamId: 'team-1' },
      })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      '/api/team/members',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer token-2',
        },
        method: 'GET',
        query: { teamId: 'team-1' },
      })
    );
    expect(mockSupabaseClient.functions.invoke).not.toHaveBeenCalled();
  });
  it('throws a server error without refreshing the session', async () => {
    const serverError = { status: 503 };
    mockFetch.mockRejectedValueOnce(serverError);
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1')).rejects.toBe(serverError);
    expect(mockSupabaseClient.auth.refreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.functions.invoke).not.toHaveBeenCalled();
  });
  it('throws the original auth error when the session refresh fails', async () => {
    const authError = { status: 401 };
    mockFetch.mockRejectedValueOnce(authError);
    mockSupabaseClient.auth.refreshSession.mockRejectedValueOnce(new Error('refresh failed'));
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1')).rejects.toBe(authError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
  it('throws the retry auth error instead of the original auth error', async () => {
    const firstError = { status: 401 };
    const secondError = { status: 403 };
    mockFetch.mockRejectedValueOnce(firstError).mockRejectedValueOnce(secondError);
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1')).rejects.toBe(secondError);
    expect(mockSupabaseClient.functions.invoke).not.toHaveBeenCalled();
  });
  it('requests fresh team members when force refresh is enabled', async () => {
    mockFetch.mockResolvedValueOnce({
      members: ['member-1'],
      profiles: {},
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.getTeamMembers('team-1', true)).resolves.toEqual({
      members: ['member-1'],
      profiles: {},
    });
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/team/members',
      expect.objectContaining({
        headers: { Authorization: 'Bearer token-1' },
        method: 'GET',
        query: { refresh: '1', teamId: 'team-1' },
      })
    );
  });
});
describe('useEdgeFunctions.team mutations', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal('$fetch', mockFetch);
    runtimeConfig.public = {
      teamGatewayUrl: 'https://legacy-gateway.tarkovtracker.test',
    };
    mockSupabaseReady.mockResolvedValue(undefined);
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token-1' } },
      error: null,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('invokes Supabase directly for team creation even when a gateway URL is configured', async () => {
    mockSupabaseClient.functions.invoke.mockResolvedValue({
      data: { success: true },
      error: null,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(edgeFunctions.createTeam('Alpha', 'join-code', 5, 'pve')).resolves.toEqual({
      success: true,
    });
    expect(mockSupabaseClient.functions.invoke).toHaveBeenCalledWith('team-create', {
      body: {
        game_mode: 'pve',
        join_code: 'join-code',
        maxMembers: 5,
        name: 'Alpha',
      },
      method: 'POST',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it('invokes the atomic team disband function', async () => {
    mockSupabaseClient.functions.invoke.mockResolvedValue({
      data: { success: true, message: 'Team disbanded successfully' },
      error: null,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(
      edgeFunctions.disbandTeam('00000000-0000-0000-0000-000000000001')
    ).resolves.toEqual({ success: true, message: 'Team disbanded successfully' });
    expect(mockSupabaseClient.functions.invoke).toHaveBeenCalledWith('team-disband', {
      body: { teamId: '00000000-0000-0000-0000-000000000001' },
      method: 'POST',
    });
  });
});
describe('useEdgeFunctions.createToken', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal('$fetch', mockFetch);
    runtimeConfig.public = {
      teamGatewayUrl: 'https://legacy-gateway.tarkovtracker.test',
      tokenGatewayUrl: 'https://gateway.tarkovtracker.test',
    };
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token-1' } },
      error: null,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('invokes Supabase directly even when gateway URLs are configured', async () => {
    mockSupabaseClient.functions.invoke.mockResolvedValue({
      data: { tokenValue: 'PVP_deadbeef' },
      error: null,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(
      edgeFunctions.createToken({ permissions: ['GP'], gameMode: 'pvp' })
    ).resolves.toEqual({ tokenValue: 'PVP_deadbeef' });
    expect(mockSupabaseReady).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.functions.invoke).toHaveBeenCalledWith('token-create', {
      body: { gameMode: 'pvp', permissions: ['GP'] },
      method: 'POST',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it('fails locally when no authenticated session is available', async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(
      edgeFunctions.createToken({ permissions: ['GP'], gameMode: 'pvp' })
    ).rejects.toThrow('User not authenticated');
    expect(mockSupabaseReady).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.functions.invoke).not.toHaveBeenCalled();
  });
  it('refreshes once and retries when the first invoke returns 401', async () => {
    const authError = {
      context: new Response(JSON.stringify({ error: 'Invalid JWT' }), {
        headers: {
          'content-type': 'application/json',
        },
        status: 401,
        statusText: 'Unauthorized',
      }),
      message: 'Edge Function returned a non-2xx status code',
    };
    mockSupabaseClient.functions.invoke
      .mockResolvedValueOnce({
        data: null,
        error: authError,
      })
      .mockResolvedValueOnce({
        data: { tokenValue: 'PVP_refreshed' },
        error: null,
      });
    mockSupabaseClient.auth.refreshSession.mockResolvedValue({
      data: { session: { access_token: 'token-2' } },
      error: null,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(
      edgeFunctions.createToken({ permissions: ['GP'], gameMode: 'pvp' })
    ).resolves.toEqual({ tokenValue: 'PVP_refreshed' });
    expect(mockSupabaseReady).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(mockSupabaseClient.functions.invoke).toHaveBeenCalledTimes(2);
  });
  it('normalizes Supabase function HTTP errors with response details', async () => {
    const rateLimitError = {
      context: new Response(JSON.stringify({ message: 'Too many requests' }), {
        headers: {
          'content-type': 'application/json',
        },
        status: 429,
        statusText: 'Too Many Requests',
      }),
      message: 'Edge Function returned a non-2xx status code',
    };
    mockSupabaseClient.functions.invoke.mockResolvedValue({
      data: null,
      error: rateLimitError,
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    const edgeFunctions = useEdgeFunctions();
    await expect(
      edgeFunctions.createToken({ permissions: ['GP'], gameMode: 'pvp' })
    ).rejects.toMatchObject({
      code: 'FUNCTION_HTTP_ERROR',
      data: { message: 'Too many requests' },
      functionName: 'token-create',
      message: 'Edge Function returned a non-2xx status code',
      name: 'SupabaseFunctionError',
      status: 429,
      statusText: 'Too Many Requests',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
describe('useEdgeFunctions.purgeCache', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    mockSupabaseReady.mockResolvedValue({ access_token: 'token-1' });
  });
  it('preserves cache purge error codes for localized admin messages', async () => {
    mockSupabaseClient.functions.invoke.mockResolvedValueOnce({
      data: null,
      error: {
        context: new Response(
          JSON.stringify({ error: 'cache_purge_failed', code: 'cache_purge_failed' }),
          { status: 502 }
        ),
        message: 'Edge Function returned a non-2xx status code',
      },
    });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    await expect(useEdgeFunctions().purgeCache('tarkov-data')).rejects.toMatchObject({
      status: 502,
      data: { code: 'cache_purge_failed' },
    });
  });
});
describe('useEdgeFunctions function error normalization', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockSupabaseReady.mockResolvedValue({ access_token: 'token-1' });
  });
  const createTokenFailure = async (error: unknown) => {
    mockSupabaseClient.functions.invoke.mockResolvedValueOnce({ data: null, error });
    const { useEdgeFunctions } = await import('@/composables/api/useEdgeFunctions');
    return useEdgeFunctions()
      .createToken({ permissions: ['GP'], gameMode: 'pvp' })
      .then(
        () => {
          throw new Error('Expected token creation to fail');
        },
        (reason: unknown) => reason
      );
  };
  it('keeps a non-JSON response body as text', async () => {
    const error = {
      context: new Response('Upstream unavailable', { status: 503, statusText: 'Unavailable' }),
      message: 'Edge Function returned a non-2xx status code',
    };
    await expect(createTokenFailure(error)).resolves.toEqual({
      cause: error,
      code: 'FUNCTION_HTTP_ERROR',
      data: 'Upstream unavailable',
      functionName: 'token-create',
      message: 'Edge Function returned a non-2xx status code',
      name: 'SupabaseFunctionError',
      status: 503,
      statusText: 'Unavailable',
    });
  });
  it('stores no data for a blank response body', async () => {
    const error = { context: new Response('  \n ', { status: 500 }), message: 'Failed' };
    await expect(createTokenFailure(error)).resolves.toMatchObject({ data: null, status: 500 });
  });
  it('stores no data when the response body cannot be read', async () => {
    class UnreadableResponse extends Response {
      override clone(): Response {
        throw new TypeError('Body has already been consumed');
      }
    }
    const error = {
      context: new UnreadableResponse('ignored', { status: 502 }),
      message: 'Failed',
    };
    await expect(createTokenFailure(error)).resolves.toMatchObject({ data: null, status: 502 });
  });
  it('names the function when the error has no string message', async () => {
    const error = { context: new Response('{}', { status: 500 }), message: 42 };
    await expect(createTokenFailure(error)).resolves.toMatchObject({
      data: {},
      message: 'Supabase function token-create failed',
    });
  });
  it.each([
    ['a string error', 'boom'],
    ['an error without a response context', { context: { status: 500 }, message: 'Fetch failed' }],
    ['an error without a context', new Error('Network down')],
  ])('rethrows %s unchanged', async (_case, error) => {
    await expect(createTokenFailure(error)).resolves.toBe(error);
  });
});
