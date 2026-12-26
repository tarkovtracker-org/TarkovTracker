import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { devCatalog } from '@/server/utils/devCatalog';
import { VALID_GAME_MODES } from '@/server/utils/tarkov-cache-config';
import { CATALOG_DATASETS } from '@/utils/catalogDatasets';
const { build, strings } = vi.hoisted(() => ({ build: vi.fn(), strings: vi.fn() }));
vi.mock('@/server/utils/neutralCatalog', () => ({
  buildNeutralCatalog: build,
  buildCatalogStrings: strings,
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('OVERLAY_TOKEN', '');
  vi.stubEnv('NEUTRAL_OVERLAY_URL', '');
  strings.mockImplementation(async (_lang, refs) => [...refs]);
});
afterEach(() => vi.unstubAllEnvs());
it('rebuilds references after a completed inventory so fresh source keys resolve', async () => {
  build.mockResolvedValue({ data: { name: '@tt:old' } });
  expect(await devCatalog('strings', 'regular', 'en')).toEqual(['@tt:old']);
  const buildOptions = { snapshot: expect.objectContaining({ overlay: {}, strings: {} }) };
  expect(build).toHaveBeenCalledWith('tasks-core', 'regular', buildOptions);
  expect(strings).toHaveBeenCalledWith('en', new Set(['@tt:old']), buildOptions);
  build.mockResolvedValue({ data: { name: '@tt:new' } });
  expect(await devCatalog('strings', 'regular', 'de')).toEqual(['@tt:new']);
});
it('shares only the in-flight inventory between concurrent language requests', async () => {
  build.mockResolvedValue({ data: { name: '@tt:current' } });
  await Promise.all([
    devCatalog('strings', 'regular', 'en'),
    devCatalog('strings', 'regular', 'de'),
  ]);
  expect(build.mock.calls.map(([dataset, mode]) => [dataset, mode])).toEqual(
    VALID_GAME_MODES.flatMap((mode) => CATALOG_DATASETS.map((dataset) => [dataset, mode]))
  );
});
it('starts every inventory build together so they share upstream downloads', async () => {
  let release!: (value: unknown) => void;
  build.mockReturnValue(new Promise((resolve) => (release = resolve)));
  const pending = devCatalog('strings', 'regular', 'en');
  expect(build).toHaveBeenCalledTimes(VALID_GAME_MODES.length * CATALOG_DATASETS.length);
  release({ data: { name: '@tt:current' } });
  expect(await pending).toEqual(['@tt:current']);
});
it('does not retain a failed inventory', async () => {
  build.mockRejectedValueOnce(new Error('Source unavailable'));
  await expect(devCatalog('strings', 'regular', 'en')).rejects.toThrow('Source unavailable');
  build.mockResolvedValue({ data: { name: '@tt:recovered' } });
  expect(await devCatalog('strings', 'regular', 'en')).toEqual(['@tt:recovered']);
});
