import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testOverlayEditions } from '@/server/utils/__tests__/overlayFixtures';
const upstream = vi.fn();
vi.mock('@/server/utils/tarkov-json', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/utils/tarkov-json')>()),
  createTarkovJsonTasksImportFetcher: () => upstream,
}));
// The overlay loader stays real: these tests pin the failure reasons that the import step reads.
const fetchMock = vi.fn();
const tasks = [{ id: 'task', objectives: [{ id: 'objective', count: 7 }], failConditions: [] }];
const unavailable = (status = 503) => new Response('unavailable', { status });
const published = () =>
  Response.json({
    editions: testOverlayEditions,
    $meta: { version: '1', generated: '2026-11-06', sha256: 'release-sha' },
  });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
async function runImports() {
  const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
  const put = vi.fn();
  const run = runImportPrecompute({ put }, {}, 'release-sha');
  await vi.runAllTimersAsync();
  return { put, ...(await run) };
}
describe('English import overlay retries', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    upstream.mockReset().mockResolvedValue({ data: { tasks } });
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it.each([
    ['HTTP 503', async () => unavailable()],
    ['HTTP 429', async () => unavailable(429)],
    ['a dropped connection', () => Promise.reject(new TypeError('fetch failed'))],
    ['a timeout', () => Promise.reject(new DOMException('aborted', 'AbortError'))],
  ])('publishes every mode after recovering from %s', async (_reason, fail) => {
    fetchMock
      .mockImplementationOnce(fail)
      .mockImplementationOnce(fail)
      .mockImplementation(async () => published());
    const { failures, successes, put } = await runImports();
    expect(failures).toEqual([]);
    expect(successes).toHaveLength(3);
    expect(put).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it('publishes no mode and waits only once when the retries are exhausted', async () => {
    fetchMock.mockImplementation(async () => unavailable());
    const start = Date.now();
    const { failures, put } = await runImports();
    const error = 'Import overlay unavailable (HTTP 503); retaining previous entry';
    expect(failures).toEqual(
      ['regular', 'pve', 'pvp-season'].map((mode) => ({
        key: `tasks-import-json-v1-en-${mode}`,
        error,
      }))
    );
    expect(Date.now() - start).toBe(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(upstream).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });
  it.each([
    ['HTTP 404', () => unavailable(404), 'HTTP 404'],
    ['invalid content', () => Response.json({}), 'validation_failed'],
    ['malformed JSON', () => new Response('{'), 'validation_failed'],
    ['an insecure redirect', () => redirect('http://mirror.example'), 'overlay_redirect_insecure'],
  ])('fails immediately on %s', async (_reason, respond, reason) => {
    fetchMock.mockImplementation(async () => respond());
    const { failures, put } = await runImports();
    expect(failures).toHaveLength(3);
    expect(failures[0]?.error).toContain(`Import overlay unavailable (${reason}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
  });
});
