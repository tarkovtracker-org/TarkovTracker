// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createApp, toWebHandler } from 'h3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import apiProtection from '@/server/middleware/api-protection';
import availability from '@/server/routes/_internal/map-quest-availability.post';
import { adminSupabaseFetch } from '@/server/utils/adminSupabase';
import { guardMapAvailabilityRequest } from '@/server/utils/mapAvailabilityRequest';
import { readCatalogBatch, readNeutralCatalog } from '@/server/utils/serveCatalog';
import { normalizeTraderRequirements } from '@/utils/tasks/requirements';
vi.mock('@/server/utils/adminSupabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/utils/adminSupabase')>()),
  adminSupabaseFetch: vi.fn(),
}));
vi.mock('@/server/utils/serveCatalog', () => ({
  readCatalogBatch: vi.fn(),
  readNeutralCatalog: vi.fn(),
}));
const { publicConfig } = vi.hoisted(() => ({ publicConfig: { buildCommit: '' } }));
mockNuxtImport('useRuntimeConfig', () => () => ({
  public: publicConfig,
  mapAvailabilityServiceToken: 'fixture-map-token',
  supabaseUrl: 'https://example.supabase.co',
  supabaseServiceKey: 'fixture-service-key',
}));
const buildCommit = 'a'.repeat(40);
const token = 'fixture-map-token';
const userId = 'c0fe3f73-2b60-4039-bd00-7a912b249e55';
const request = toWebHandler(createApp().use(apiProtection).use(availability));
const input = JSON.stringify({ userId, mode: 'pvp', gameEdition: 1, progress: { level: 4 } });
const call = (body: string, authorization = 'Bearer ' + token) =>
  request(
    new Request('https://tracker.test/_internal/map-quest-availability', {
      method: 'POST',
      headers: { authorization },
      body,
    })
  );
describe('Tracker map availability service', () => {
  beforeEach(() => {
    publicConfig.buildCommit = buildCommit;
    vi.mocked(adminSupabaseFetch).mockResolvedValue([{ tasks_require_trader_levels: true }]);
    const data = {
      'tasks-core': {
        tasks: [
          { id: 'available', minPlayerLevel: 4 },
          { id: 'locked', minPlayerLevel: 5 },
          { id: 'closed-branch', minPlayerLevel: 4 },
          {
            id: 'loyalty-gated',
            normalizedTraderRequirements: normalizeTraderRequirements([
              {
                id: 'll2',
                requirementType: 'level',
                value: 2,
                trader: { id: 'trader', name: 'Trader' },
              },
            ]),
          },
        ],
        traders: [{ id: 'trader' }],
      },
      'tasks-objectives': {
        tasks: [
          { id: 'available' },
          { id: 'locked' },
          { id: 'loyalty-gated' },
          {
            id: 'closed-branch',
            failConditions: [{ task: { id: 'available' }, status: ['complete'] }],
          },
        ],
      },
      'tasks-rewards': {
        // Neutral reward overlays can include fields owned by the core or objectives snapshot.
        tasks: [
          { id: 'available', objectives: { injected: { id: 'objective' } }, minPlayerLevel: 99 },
        ],
      },
      editions: { editions: [{ value: 1 }] },
      prestige: { prestige: [] },
    };
    vi.mocked(readNeutralCatalog).mockImplementation(async (_event, dataset) => ({
      data: data[dataset as keyof typeof data] as never,
      release: 'fixture-release',
    }));
  });
  afterEach(() => {
    vi.resetAllMocks();
  });
  it('rejects a wrong service token and oversized bodies before reading data', async () => {
    expect((await call(input, 'Bearer incorrect')).status).toBe(401);
    expect((await call('x'.repeat(1024 * 1024 + 1))).status).toBe(413);
    expect(readNeutralCatalog).not.toHaveBeenCalled();
    expect(adminSupabaseFetch).not.toHaveBeenCalled();
  });
  it.each([true, false])(
    'uses authenticated preference %s without REST',
    async (requireTraderLevels) => {
      const body = JSON.stringify({ ...JSON.parse(input), requireTraderLevels });
      const response = await call(body);
      expect((await response.json()).activeTaskIds.includes('loyalty-gated')).toBe(
        !requireTraderLevels
      );
      expect(response.headers.has('X-Availability-Release')).toBe(false);
      expect(adminSupabaseFetch).not.toHaveBeenCalled();
    }
  );
  it('checks only the current manifest identity after authentication', async () => {
    const identity = '[42,"overlay",[]]';
    const release = 'v2:' + buildCommit + ':' + encodeURIComponent(identity);
    const body = JSON.stringify({ mode: 'pvp', knownRelease: release });
    expect((await call(body, 'Bearer invalid')).status).toBe(401);
    expect(readCatalogBatch).not.toHaveBeenCalled();
    const batch = {
      manifest: { completedAt: 42, overlaySha: 'overlay', entries: {} },
      identity,
      size: 40,
    };
    vi.mocked(readCatalogBatch)
      .mockResolvedValueOnce(batch)
      .mockResolvedValueOnce({ ...batch, identity: 'changed' });
    const response = await call(body);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ unchanged: true, release });
    expect(await (await call(body)).json()).toEqual({
      unchanged: false,
      release: 'v2:' + buildCommit + ':changed',
    });
    expect(await (await call(body)).json()).toEqual({ unchanged: false, release: null });
    expect(readCatalogBatch).toHaveBeenCalledTimes(3);
    expect(readNeutralCatalog).not.toHaveBeenCalled();
    expect(adminSupabaseFetch).not.toHaveBeenCalled();
  });
  it('invalidates a previous evaluator build without changing the catalog release', async () => {
    const identity = '[300,"overlay",[]]';
    const previous = 'v2:' + buildCommit + ':' + encodeURIComponent(identity);
    vi.mocked(readCatalogBatch).mockResolvedValue({
      manifest: { completedAt: 300, overlaySha: 'overlay', entries: {} },
      identity,
      size: 1024,
    });
    const read = vi.mocked(readNeutralCatalog);
    const original = read.getMockImplementation()!;
    read.mockImplementation(async (...args) => ({
      ...(await original(...args)),
      release: '300',
    }));
    const evaluate = async (expected: string | null) => {
      const response = await call(input);
      expect(response.status).toBe(200);
      expect(response.headers.get('X-Catalog-Release')).toBe('300');
      expect(response.headers.get('X-Availability-Release')).toBe(expected);
    };
    await evaluate(previous);
    publicConfig.buildCommit = 'B'.repeat(40);
    const release = 'v2:' + 'b'.repeat(40) + ':' + encodeURIComponent(identity);
    const probe = async (knownRelease: string) =>
      (await call(JSON.stringify({ mode: 'pvp', knownRelease }))).json();
    expect(await probe(previous)).toEqual({ unchanged: false, release });
    expect(await probe(encodeURIComponent(identity))).toEqual({ unchanged: false, release });
    await evaluate(release);
    publicConfig.buildCommit = 'unknown';
    expect(await probe(release)).toEqual({ unchanged: false, release: null });
    await evaluate(null);
    expect(read).toHaveBeenCalledTimes(5);
  });
  it('rejects non-boolean preferences and mixed or invalid probes', async () => {
    for (const body of [
      { ...JSON.parse(input), requireTraderLevels: 'false' },
      { ...JSON.parse(input), knownRelease: 'abc' },
      { mode: 'pvp', knownRelease: null },
      { mode: 'invalid', knownRelease: 'abc' },
    ])
      expect((await call(JSON.stringify(body))).status).toBe(400);
    expect(readCatalogBatch).not.toHaveBeenCalled();
    expect(adminSupabaseFetch).not.toHaveBeenCalled();
  });
  it('uses saved preferences for the supplied user and returns the eligible IDs privately', async () => {
    const response = await call(input);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ activeTaskIds: ['available', 'closed-branch'] });
    vi.mocked(adminSupabaseFetch).mockResolvedValue([{ tasks_require_trader_levels: false }]);
    expect(await (await call(input)).json()).toEqual({
      activeTaskIds: ['available', 'closed-branch', 'loyalty-gated'],
    });
    expect(adminSupabaseFetch).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'fixture-service-key',
      '/rest/v1/user_preferences?select=tasks_require_trader_levels&user_id=eq.' +
        userId +
        '&limit=1'
    );
  });
  it('uses objective failure rules to exclude a branch after a conflicting quest is completed', async () => {
    const body = JSON.stringify({
      userId,
      mode: 'pvp',
      gameEdition: 1,
      progress: {
        level: 4,
        taskCompletions: { available: { complete: true }, 'closed-branch': { active: true } },
      },
    });
    const response = await call(body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ activeTaskIds: [] });
  });
  it('rejects other methods before consuming a request body at the Pages boundary', async () => {
    const request = new Request('https://tracker.test/_internal/map-quest-availability', {
      method: 'PUT',
      body: '{}',
    });
    const response = await guardMapAvailabilityRequest(request, {});
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(405);
    expect((response as Response).headers.get('allow')).toBe('POST');
    expect(request.bodyUsed).toBe(false);
  });
  it('returns unavailable for an edition absent from the published catalog', async () => {
    const unknownEdition = JSON.stringify({ ...JSON.parse(input), gameEdition: 99 });
    expect((await call(unknownEdition)).status).toBe(503);
  });
  it('reuses only the current catalog and rechecks preferences and edition on hits', async () => {
    const read = vi.mocked(readNeutralCatalog);
    const original = read.getMockImplementation()!;
    let release = 101;
    vi.mocked(readCatalogBatch).mockImplementation(async () => ({
      manifest: { completedAt: release, overlaySha: 'test', entries: {} },
      identity: String(release),
      size: 1024,
    }));
    read.mockImplementation(async (...args) => ({
      ...(await original(...args)),
      release: String(release),
    }));
    expect((await call(input)).status).toBe(200);
    vi.mocked(adminSupabaseFetch).mockResolvedValue([{ tasks_require_trader_levels: false }]);
    const second = await call(input);
    expect(second.headers.get('X-Availability-Release')).toBe('v2:' + buildCommit + ':101');
    expect((await second.json()).activeTaskIds).toContain('loyalty-gated');
    expect(adminSupabaseFetch).toHaveBeenCalledTimes(2);
    const unknown = JSON.stringify({ ...JSON.parse(input), gameEdition: 99 });
    expect((await call(unknown)).status).toBe(503);
    expect(read).toHaveBeenCalledTimes(5);
    release++;
    expect((await call(input)).status).toBe(200);
    expect(read).toHaveBeenCalledTimes(10);
  });
  it.each([
    { release: 201, size: 1024, reads: 15 },
    { release: 202, size: 3 * 1024 * 1024, reads: 20 },
    { release: 203, size: 9 * 1024 * 1024, reads: 25 },
  ])('shares the mode LRU budget for $size-byte batches', async ({ release, size, reads }) => {
    const read = vi.mocked(readNeutralCatalog);
    const original = read.getMockImplementation()!;
    vi.mocked(readCatalogBatch).mockImplementation(async (_, scopes) => ({
      manifest: { completedAt: release, overlaySha: 'test', entries: {} },
      identity: JSON.stringify([release, scopes]),
      size,
    }));
    read.mockImplementation(async (...args) => ({
      ...(await original(...args)),
      release: String(release),
    }));
    for (const mode of ['pvp', 'pve', 'pvp', 'seasonal', 'pve']) {
      const response = await call(JSON.stringify({ ...JSON.parse(input), mode }));
      expect(response.status).toBe(200);
      expect(response.headers.get('X-Catalog-Release')).toBe(String(release));
      const scopes = vi.mocked(readCatalogBatch).mock.lastCall![1];
      expect(response.headers.get('X-Availability-Release')).toBe(
        'v2:' + buildCommit + ':' + encodeURIComponent(JSON.stringify([release, scopes]))
      );
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    }
    expect(readCatalogBatch).toHaveBeenCalledTimes(5);
    expect(read).toHaveBeenCalledTimes(reads);
  });
  it('rejects a same-release objectives snapshot that omits a core quest', async () => {
    const read = vi.mocked(readNeutralCatalog);
    const completeCatalog = read.getMockImplementation()!;
    read.mockImplementation(async (...args) => {
      if (args[1] === 'tasks-objectives') {
        return { data: { tasks: [{ id: 'available' }] } as never, release: 'fixture-release' };
      }
      return completeCatalog(...args);
    });
    expect((await call(input)).status).toBe(503);
  });
  it('fails closed if the catalog changes during the read', async () => {
    vi.mocked(readNeutralCatalog).mockResolvedValueOnce({
      data: { tasks: [{ id: 'available' }], traders: [{ id: 'trader' }] },
      release: 'new-release',
    });
    expect((await call(input)).status).toBe(503);
  });
});
