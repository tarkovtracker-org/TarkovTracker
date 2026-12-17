import { describe, expect, it } from 'vitest';
type MockedFetch = (input: string | Request | URL) => Promise<unknown>;
const mockedFetch = (input: string | Request | URL) =>
  (globalThis as unknown as { $fetch: MockedFetch }).$fetch(input);
describe('global test fetch mock', () => {
  it.each<[url: string, response: unknown]>([
    ['/api/tarkov/bootstrap?lang=en', { data: { playerLevels: [] } }],
    ['/api/tarkov/hideout', { data: { hideoutStations: [] } }],
    ['/api/tarkov/prestige', { data: { prestige: [] } }],
    ['/api/tarkov/items', { data: { items: [] } }],
    ['/api/tarkov/tasks-core', { data: { tasks: [], maps: [], traders: [] } }],
    ['/api/tarkov/tasks-objectives', { data: { tasks: [] } }],
    ['/api/tarkov/tasks-rewards', { data: { tasks: [] } }],
    ['/api/storyline', { data: { chapters: [] } }],
    ['/api/tarkov/cache-meta', { data: { lastPurgeAt: null } }],
    ['/api/team/members?teamId=team-1', { data: { members: [] } }],
    ['/api/changelog', { data: { changelog: [] } }],
    ['/api/streamer/user-1/kappa', { data: { kappa: { completed: 0, total: 0 } } }],
    ['/api/logs/client', null],
    ['https://cdn.example.test/tarkov-data-overlay/main/data.json', { editions: {} }],
    ['https://cdn.example.test/dist/overlay.json', { editions: {} }],
  ])('answers %s', async (url, response) => {
    await expect(mockedFetch(url)).resolves.toStrictEqual(response);
  });
  it('answers Nuxt build manifest requests with an empty manifest', async () => {
    const manifest = (await mockedFetch('/_nuxt/builds/meta/dev.json')) as {
      routes: { entries: () => unknown[] };
    };
    expect(Object.keys(manifest)).toEqual(['matcher', 'prerendered', 'routes']);
    expect(manifest).toMatchObject({
      matcher: { dynamic: {}, static: {}, wildcard: {} },
      prerendered: [],
    });
    expect(manifest.routes.entries()).toEqual([]);
  });
  it('reads the URL from URL and Request inputs', async () => {
    await expect(mockedFetch(new URL('https://app.example.test/api/changelog'))).resolves.toEqual({
      data: { changelog: [] },
    });
    await expect(
      mockedFetch(new Request('https://app.example.test/api/storyline'))
    ).resolves.toEqual({ data: { chapters: [] } });
  });
  it('returns a fresh response for every call', async () => {
    const first = (await mockedFetch('/api/tarkov/items')) as { data: { items: unknown[] } };
    const second = (await mockedFetch('/api/tarkov/items')) as { data: { items: unknown[] } };
    expect(first).not.toBe(second);
    expect(first.data.items).not.toBe(second.data.items);
  });
  it('uses the first matching route when a URL matches several', async () => {
    await expect(mockedFetch('/api/tarkov/items?source=/overlay.json')).resolves.toEqual({
      data: { items: [] },
    });
    await expect(mockedFetch('/api/tarkov/tasks-core?next=/api/tarkov/bootstrap')).resolves.toEqual(
      { data: { playerLevels: [] } }
    );
  });
  it('rejects unmocked URLs with guidance', async () => {
    await expect(mockedFetch('/api/unknown')).rejects.toThrow(
      'Unmocked fetch call to: /api/unknown. Add a mock for this URL in test-setup.ts'
    );
  });
});
