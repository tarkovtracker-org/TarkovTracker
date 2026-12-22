import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildContributorsSnapshot } from './contributorsSnapshot';
import seed from './data/contributors.json';
const contributor = (login: string, contributions = 1, type = 'User') => ({
  login,
  contributions,
  type,
  avatar_url: `https://avatars.githubusercontent.com/${login}`,
  html_url: `https://github.com/${login}`,
});
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('build contributor snapshot', () => {
  it('fetches public attribution once, filters bots, and sorts and deduplicates', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response([
          contributor('alice', 3),
          contributor('Bob', 4),
          contributor('Alice', 1),
          contributor('example[bot]', 100, 'Bot'),
          contributor('claude', 90),
        ])
      );
    vi.stubGlobal('fetch', fetch);
    const result = await buildContributorsSnapshot();
    expect(result.repository).toBe(seed.repository);
    expect(result.items.map((item) => item.login)).toEqual(['Bob', 'alice']);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[1].headers).not.toHaveProperty('Authorization');
  });
  it.each([403, 500])('retains verified fallback on GitHub %i', async (status) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, status)));
    expect(await buildContributorsSnapshot()).toEqual(seed);
  });
  it('does not publish a partial or empty snapshot', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response(Array.from({ length: 100 }, (_, i) => contributor(`user-${i}`)))
      )
      .mockResolvedValueOnce(response({}, 502))
      .mockResolvedValueOnce(response([]));
    vi.stubGlobal('fetch', fetch);
    expect(await buildContributorsSnapshot()).toEqual(seed);
    expect(await buildContributorsSnapshot()).toEqual(seed);
  });
  it('contains only public, unique human contributor profiles in the fallback', () => {
    expect(seed.items.length).toBeGreaterThan(0);
    expect(new Set(seed.items.map((item) => item.login.toLowerCase())).size).toBe(
      seed.items.length
    );
    for (const item of seed.items) {
      expect(item.login.toLowerCase()).not.toMatch(/\[bot\]|semantic-release|^claude$/);
      expect(item.url).toBe(`https://github.com/${item.login}`);
      expect(new URL(item.avatar).hostname).toBe('avatars.githubusercontent.com');
    }
  });
});
