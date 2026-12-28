import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedNeutralOverlay } from '@/server/utils/__tests__/overlayFixtures';
const { publishCatalog, publishImports, writeFile } = vi.hoisted(() => ({
  publishCatalog: vi.fn(),
  publishImports: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>();
  return { ...original, writeFile, default: { ...original, writeFile } };
});
vi.mock('@/server/utils/neutralCatalog', () => ({}));
vi.mock('../catalog-release', () => ({ catalogReleaseReport: publishCatalog }));
vi.mock('../import-snapshots', () => ({ runImportPrecompute: publishImports }));
// The overlay loader and the KV writer stay real, so any KV write would reach this fetch stub.
const fetchMock = vi.fn();
const unavailable = async () => new Response('unavailable', { status: 503 });
const published = async () => Response.json(signedNeutralOverlay());
async function runPrecompute() {
  const run = import('../run');
  void run.catch(() => {});
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled(), { timeout: 20_000 });
  await vi.runAllTimersAsync();
  return run;
}
describe('precompute diagnostic artifact', () => {
  const argv = process.argv;
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    process.argv = ['node', 'run.ts'];
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'test');
    vi.stubEnv('CLOUDFLARE_API_TOKEN', 'test');
    vi.stubEnv('TARKOV_DATA_KV_NAMESPACE_ID', 'test');
    vi.stubEnv('PRECOMPUTE_LANG', '');
    vi.stubEnv('PRECOMPUTE_GAME_MODE', '');
    vi.stubEnv('EXPECTED_OVERLAY_SHA', '');
    vi.stubEnv('NEUTRAL_OVERLAY_URL', 'https://overlay.example/overlay-neutral.json');
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('precompute exited');
    });
    publishImports.mockResolvedValue({ successes: [], failures: [] });
    publishCatalog.mockResolvedValue({ catalogRelease: { entries: {} } });
  });
  afterEach(() => {
    process.argv = argv;
    process.exitCode = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('publishes nothing and records the outage once overlay retries are exhausted', async () => {
    fetchMock.mockImplementation(unavailable);
    await expect(runPrecompute()).rejects.toThrow('precompute exited');
    const hosts = fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname);
    expect(hosts).toEqual(Array(5).fill('overlay.example'));
    expect(publishImports).not.toHaveBeenCalled();
    expect(publishCatalog).not.toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalledExactlyOnceWith(
      'precompute-manifest.json',
      expect.stringContaining('"error": "Neutral overlay unavailable (503)"')
    );
    expect(process.exit).toHaveBeenCalledWith(1);
  });
  it('publishes one complete release when the overlay recovers during the retries', async () => {
    fetchMock
      .mockImplementationOnce(unavailable)
      .mockImplementationOnce(unavailable)
      .mockImplementation(published);
    await runPrecompute();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const release = [expect.anything(), expect.anything(), 'release-sha'];
    expect(publishImports).toHaveBeenCalledExactlyOnceWith(...release);
    expect(publishCatalog).toHaveBeenCalledExactlyOnceWith(...release);
    expect(process.exit).not.toHaveBeenCalled();
  });
  it('publishes no core release when an import snapshot fails', async () => {
    fetchMock.mockImplementation(published);
    publishImports.mockResolvedValue({ successes: [], failures: [{ key: 'import', error: 'x' }] });
    await runPrecompute();
    expect(publishCatalog).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });
  it('keeps a successful publication successful if the artifact write fails', async () => {
    fetchMock.mockImplementation(published);
    writeFile.mockRejectedValue(new Error('Disk unavailable'));
    await runPrecompute();
    expect(publishCatalog).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledOnce();
    expect(process.exit).not.toHaveBeenCalled();
  });
});
