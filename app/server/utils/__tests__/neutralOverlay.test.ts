import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedNeutralOverlay } from '@/server/utils/__tests__/overlayFixtures';
import { fetchNeutralOverlay } from '@/server/utils/neutralOverlay';
const fetchMock = vi.fn();
const unavailable = (status = 503) => new Response('unavailable', { status });
const published = () => Response.json(signedNeutralOverlay());
const load = () => fetchNeutralOverlay(true);
const settle = async <T>(pending: Promise<T>) => {
  void pending.catch(() => {});
  await vi.runAllTimersAsync();
  return pending;
};
describe('neutral overlay retries', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it.each([408, 429, 500, 502, 503, 504])('recovers from a transient HTTP %i', async (status) => {
    fetchMock.mockResolvedValueOnce(unavailable(status)).mockResolvedValueOnce(published());
    const snapshot = await settle(load());
    expect(snapshot.meta).toMatchObject({ status: 'fresh', sha256: 'release-sha' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(
      '[NeutralOverlay]',
      `Neutral overlay unavailable (${status}); attempt 1 of 5, retrying in 2000ms`
    );
  });
  it('backs off exponentially, stops after five attempts and reports the last status', async () => {
    fetchMock.mockImplementation(async () => unavailable());
    const assertion = expect(load()).rejects.toThrow('Neutral overlay unavailable (503)');
    void assertion.catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const [index, delayMs] of [2000, 4000, 8000, 16000].entries()) {
      await vi.advanceTimersByTimeAsync(delayMs - 1);
      expect(fetchMock).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(index + 2);
    }
    await assertion;
    await vi.runAllTimersAsync();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  it('shares one retry sequence between callers and starts a new one after it is exhausted', async () => {
    fetchMock.mockImplementation(async () => unavailable());
    const results = Promise.allSettled([load(), load()]);
    await vi.runAllTimersAsync();
    expect((await results).map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    fetchMock.mockImplementation(async () => published());
    await expect(load()).resolves.toMatchObject({ meta: { sha256: 'release-sha' } });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
  it.each([new TypeError('fetch failed'), new DOMException('timed out', 'TimeoutError')])(
    'retries a failed request: %s',
    async (error) => {
      fetchMock.mockRejectedValueOnce(error).mockResolvedValueOnce(published());
      await expect(settle(load())).resolves.toMatchObject({ meta: { sha256: 'release-sha' } });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  );
  it('retries a dropped response body and keeps the cause once exhausted', async () => {
    const cause = new TypeError('terminated');
    fetchMock.mockImplementation(async () => {
      const response = published();
      vi.spyOn(response, 'json').mockRejectedValue(cause);
      return response;
    });
    await expect(settle(load())).rejects.toMatchObject({
      message: 'Neutral overlay request failed: terminated',
      cause,
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  it('restarts from the configured URL when a redirected request is unavailable', async () => {
    const mirror = 'https://mirror.example/overlay-neutral.json';
    const redirect = () => new Response(null, { status: 302, headers: { location: mirror } });
    fetchMock
      .mockResolvedValueOnce(redirect())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(redirect())
      .mockResolvedValueOnce(published());
    await expect(settle(load())).resolves.toMatchObject({ meta: { sourceUrl: mirror } });
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toEqual([urls[0], mirror, urls[0], mirror]);
    expect(urls[0]).not.toBe(mirror);
  });
  it('follows a redirect whose discarded body was already dropped', async () => {
    const dropped = new ReadableStream({
      start: (body) => body.error(new TypeError('terminated')),
    });
    fetchMock
      .mockResolvedValueOnce(
        new Response(dropped, { status: 302, headers: { location: 'https://mirror.example/' } })
      )
      .mockResolvedValueOnce(published());
    await expect(settle(load())).resolves.toMatchObject({ meta: { sha256: 'release-sha' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['HTTP 401', () => unavailable(401), 'Neutral overlay unavailable (401)'],
    ['HTTP 403', () => unavailable(403), 'Neutral overlay unavailable (403)'],
    ['HTTP 404', () => unavailable(404), 'Neutral overlay unavailable (404)'],
    ['malformed JSON', () => new Response('{'), 'JSON'],
    ['an unsupported schema', () => Response.json({}), 'Unsupported neutral overlay schema'],
    [
      'a digest mismatch',
      () => Response.json({ ...signedNeutralOverlay(), tasks: {} }),
      'digest mismatch',
    ],
    [
      'an insecure redirect',
      () => new Response(null, { status: 302, headers: { location: 'http://mirror.example' } }),
      'Insecure neutral overlay redirect',
    ],
  ])('fails immediately on %s', async (_reason, respond, message) => {
    fetchMock.mockImplementation(async () => respond());
    await expect(settle(load())).rejects.toThrow(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
