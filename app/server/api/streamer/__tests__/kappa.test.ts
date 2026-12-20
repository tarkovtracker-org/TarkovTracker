// @vitest-environment happy-dom
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { createApp, createRouter, getRequestHeader, toWebHandler, type H3Event } from 'h3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '@/server/api/streamer/[userId]/[mode]/kappa.get';
import { testOverlayEditions } from '@/server/utils/__tests__/overlayFixtures';
import { COLLECTOR_TASK_ID } from '@/server/utils/streamerKappa';
const { batch, neutral, profile } = vi.hoisted(() => ({
  batch: vi.fn(),
  neutral: vi.fn(),
  profile: vi.fn(),
}));
vi.mock('@/server/api/profile/[userId]/[mode].get', () => ({ loadSharedProfile: profile }));
vi.mock('@/server/utils/serveCatalog', () => ({
  readCatalogBatch: batch,
  readNeutralCatalog: neutral,
}));
const request = toWebHandler(createApp().use(createRouter().get('/:userId/:mode/kappa', handler)));
const userId = '11111111-1111-4111-8111-111111111111';
const call = (mode = 'pvp', ip = '192.0.2.1') =>
  request(
    new Request(`https://tracker.test/${userId}/${mode}/kappa`, {
      headers: { 'cf-connecting-ip': ip },
    })
  );
const standard = { id: 'standard', ...testOverlayEditions.standard };
let release = 0;
let englishEntry: { key: string; bytes: number };
let size: number;
let data: Record<string, unknown>;
function fixtures(id: string) {
  return {
    'tasks-core': {
      tasks: [{ id, name: '@tt:quest', trader: { name: '@tt:vendor' }, kappaRequired: true }],
    },
    'tasks-objectives': {
      tasks: [
        {
          id,
          objectives: [
            { id: 'give', type: 'giveItem', item: { id: 'item' }, count: 3 },
            { id: 'find', type: 'findItem', item: { id: 'item' }, count: 3 },
          ],
        },
      ],
    },
    editions: { editions: [standard] },
    strings: { strings: { '@tt:quest': 'Collector', '@tt:vendor': 'Fence' } },
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('$fetch', vi.fn());
  release++;
  size = 1024;
  englishEntry = { key: 'neutral-catalog-v1/strings/en/first', bytes: 1024 };
  data = fixtures(COLLECTOR_TASK_ID);
  profile.mockResolvedValue({
    visibility: 'public',
    data: { taskObjectives: { give: { count: 1 } } },
  });
  batch.mockImplementation(async () => ({
    identity: String(release),
    manifest: { completedAt: release, entries: { 'strings/en': englishEntry } },
    size,
  }));
  neutral.mockImplementation(async (_, name) => ({ release: String(release), data: data[name] }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('streamer Kappa', () => {
  it.each([
    ['pvp', 'regular'],
    ['pve', 'pve'],
    ['seasonal', 'pvp-season'],
  ])('prepares neutral %s once and checks every viewer', async (mode, catalogMode) => {
    const first = await call(mode);
    expect(first.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(await first.json()).toMatchObject({
      userId,
      mode,
      visibility: 'public',
      displayName: null,
      items: { collected: 1, total: 3 },
      tasks: { total: 1, completed: 0 },
    });
    profile.mockResolvedValueOnce({
      visibility: 'owner',
      data: { displayName: 'Viewer', taskCompletions: { [COLLECTOR_TASK_ID]: { complete: true } } },
    });
    expect(await (await call(mode, '192.0.2.2')).json()).toMatchObject({
      visibility: 'owner',
      displayName: 'Viewer',
      items: { collected: 3 },
      tasks: { completed: 1 },
    });
    expect(
      profile.mock.calls.map(([event]) => getRequestHeader(event as H3Event, 'cf-connecting-ip'))
    ).toEqual(['192.0.2.1', '192.0.2.2']);
    expect(neutral.mock.calls.map(([, name, apiMode]) => [name, apiMode])).toEqual(
      ['tasks-core', 'tasks-objectives', 'editions'].map((name) => [name, catalogMode])
    );
    expect(batch).toHaveBeenCalledTimes(2);
    expect($fetch).not.toHaveBeenCalled();
    profile.mockRejectedValueOnce({ statusCode: 404 });
    expect((await call(mode)).status).toBe(404);
    expect(batch).toHaveBeenCalledTimes(2);
  });
  it('loads English only once for the fallback and refreshes on manifest change', async () => {
    data = fixtures('fallback');
    expect((await (await call()).json()).items.total).toBe(3);
    await call();
    expect(neutral).toHaveBeenCalledTimes(4);
    release++;
    data.strings = { strings: { '@tt:quest': 'Collector', '@tt:vendor': 'Other' } };
    expect((await (await call()).json()).items.total).toBe(0);
    expect(neutral).toHaveBeenCalledTimes(8);
  });
  it.each(['key', 'bytes'] as const)(
    'refreshes fallback when only the English entry %s changes',
    async (field) => {
      data = fixtures('fallback');
      expect((await (await call()).json()).items.total).toBe(3);
      await call();
      expect(neutral).toHaveBeenCalledTimes(4);
      englishEntry =
        field === 'key'
          ? { ...englishEntry, key: 'neutral-catalog-v1/strings/en/replacement' }
          : { ...englishEntry, bytes: englishEntry.bytes + 1 };
      data.strings = { strings: { '@tt:quest': 'Collector', '@tt:vendor': 'Other' } };
      expect((await (await call()).json()).items.total).toBe(0);
      await call();
      expect(neutral).toHaveBeenCalledTimes(8);
    }
  );
  it('projects task and objective aliases before computing metrics', async () => {
    const ledger = emptyTaskIdAliases();
    const objective = '222222222222222222222222';
    ledger.modes.regular = {
      tasks: { placeholder_quest: COLLECTOR_TASK_ID },
      objectives: { placeholder_quest_obj1: { id: objective, taskId: COLLECTOR_TASK_ID } },
    };
    const fixture = fixtures(COLLECTOR_TASK_ID);
    fixture['tasks-objectives'].tasks[0]!.objectives[0]!.id = objective;
    data = { ...fixture, 'tasks-core': { ...fixture['tasks-core'], taskIdAliases: ledger } };
    profile.mockResolvedValueOnce({
      data: { taskObjectives: { placeholder_quest_obj1: { count: 2, timestamp: 19 } } },
    });
    expect((await (await call()).json()).items.collected).toBe(2);
    profile.mockResolvedValueOnce({
      data: { taskCompletions: { placeholder_quest: { complete: true, timestamp: 19 } } },
    });
    expect((await (await call()).json()).tasks.completed).toBe(1);
  });
  it('serves a consistent stale bundle without retaining it', async () => {
    neutral.mockImplementation(async (_, name) => ({
      release: 'old',
      stale: true,
      data: data[name],
    }));
    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(200);
    expect(neutral).toHaveBeenCalledTimes(6);
  });
  it('isolates cached invalidation by faction and edition', async () => {
    const fixture = fixtures(COLLECTOR_TASK_ID);
    data['tasks-core'] = { tasks: [{ ...fixture['tasks-core'].tasks[0], factionName: 'USEC' }] };
    data.editions = {
      editions: [standard, { ...standard, value: 9, excludedTaskIds: [COLLECTOR_TASK_ID] }],
    };
    expect((await (await call()).json()).tasks.total).toBe(1);
    profile.mockResolvedValueOnce({ data: { pmcFaction: 'BEAR' } });
    expect((await (await call()).json()).tasks.total).toBe(0);
    profile.mockResolvedValueOnce({ gameEdition: 9, data: {} });
    expect((await (await call()).json()).tasks.total).toBe(0);
    expect((await (await call()).json()).tasks.total).toBe(1);
    expect(neutral).toHaveBeenCalledTimes(3);
  });
  it('does not retain oversized batches', async () => {
    size = 7 * 1024 * 1024;
    await call();
    await call();
    expect(neutral).toHaveBeenCalledTimes(6);
  });
  it('retries the entire batch after skew', async () => {
    neutral.mockResolvedValueOnce({ release: 'old', data: data['tasks-core'] });
    expect((await call()).status).toBe(200);
    expect(neutral).toHaveBeenCalledTimes(6);
  });
  it.each([null, {}, { editions: [] }, { editions: [{}] }])(
    'rejects malformed editions %j',
    async (value) => {
      data.editions = value;
      expect((await call()).status).toBe(503);
      expect(batch).toHaveBeenCalledTimes(2);
    }
  );
  it.each(['skew', 'missing-key', 'unavailable'])(
    'fails closed on persistent fallback %s',
    async (failure) => {
      data = fixtures('fallback');
      neutral.mockImplementation(async (_, name) => {
        if (name !== 'strings') return { release: String(release), data: data[name] };
        if (failure === 'unavailable') throw { statusCode: 503 };
        return { release: failure === 'skew' ? 'old' : String(release), data: { strings: {} } };
      });
      expect((await call()).status).toBe(503);
      expect(batch).toHaveBeenCalledTimes(2);
    }
  );
  it.each([
    [{ statusCode: 404 }, 404],
    [{ statusCode: 429 }, 429],
    [{ statusCode: 503 }, 503],
    [{ statusCode: 403, statusMessage: 'Profile is private for this mode' }, 404],
    [{ statusCode: 403, statusText: 'Profile is private for this mode' }, 404],
    [{ statusCode: 403, data: { statusMessage: 'Profile is private for this mode' } }, 404],
    [{ statusCode: 403, statusMessage: 'Forbidden' }, 503],
    [{ statusCode: '404' }, 500],
  ] as const)('handles profile failure %j without catalog reads', async (failure, code) => {
    profile.mockRejectedValueOnce(failure);
    expect((await call()).status).toBe(code);
    expect(batch).not.toHaveBeenCalled();
  });
});
