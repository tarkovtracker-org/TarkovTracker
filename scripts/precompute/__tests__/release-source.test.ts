import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testOverlayEditions } from '@/server/utils/__tests__/overlayFixtures';
import { CATALOG_MANIFEST_KEY } from '@/utils/catalogDatasets';
import type { CatalogRelease } from '@/utils/catalogDatasets';
const { download, stored } = vi.hoisted(() => ({
  download: vi.fn(),
  stored: new Map<string, Uint8Array>(),
}));
const overlay = {
  overlay: {
    editions: testOverlayEditions,
    storyChapters: { tour: { name: 'Tour', order: 1, objectives: {} } },
    seasonalPerks: {},
  },
  meta: {
    status: 'fresh',
    sourceUrl: 'https://example.com/overlay-neutral.json',
    version: '1',
    generated: '2026-12-28',
    sha256: 'a'.repeat(64),
  },
  strings: { en: {} },
  localeTargets: {},
};
vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>();
  const writeFile = vi.fn(async () => {});
  return { ...original, writeFile, default: { ...original, writeFile } };
});
vi.mock('ofetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ofetch')>()),
  $fetch: download,
}));
vi.mock('@/server/utils/neutralOverlay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/utils/neutralOverlay')>()),
  fetchNeutralOverlay: async () => overlay,
}));
vi.mock('../import-snapshots', () => ({
  runImportPrecompute: async () => ({ successes: [], failures: [] }),
}));
vi.mock('../kv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../kv')>()),
  createKvRestWriter: () => ({
    put: async (key: string, value: string | Uint8Array) => {
      stored.set(key, Buffer.from(value as Uint8Array));
    },
    read: async (key: string) => stored.get(key)!,
  }),
}));
const id = (digit: string) => digit.repeat(24);
const task = (digit: string) => ({
  id: id(digit),
  name: `task-${digit}`,
  trader: id('f'),
  objectives: [{ id: `objective-${digit}`, type: 'visit', description: `objective-${digit}` }],
  finishRewards: { items: [] },
});
const perk = {
  id: id('8'),
  name: 'perk-name',
  description: 'perk-text',
  points: null,
  exclusiveToPerks: [],
};
const ingredient = { item: id('b'), count: 1 };
const files: Record<string, unknown> = {
  barters: [{ id: id('6'), trader: id('f'), requiredItems: [ingredient], offeredItem: ingredient }],
  crafts: [
    {
      id: id('7'),
      station: id('a'),
      level: 1,
      requiredItems: [ingredient],
      requiredQuestItems: [],
      productItem: ingredient,
    },
  ],
  hideout: [{ id: id('a'), name: 'station-name', levels: [{ id: 'level', level: 1 }] }],
  items: {
    items: { [id('b')]: { id: id('b'), name: 'item-name' } },
    playerLevels: [{ level: 1, exp: 0 }],
  },
  maps: { maps: { map: { id: id('c'), name: 'map-name' } } },
  season: { id: id('d'), perks: { general: [perk] } },
  traders: [{ id: id('f'), name: 'trader-name' }],
};
/** The task list gains a task and loses another right after its first read in each mode. */
function changingTaskList(url: string, reads: Map<string, number>) {
  const tasks = reads.get(url) === 1 ? [task('1'), task('2')] : [task('1'), task('3')];
  return {
    data: {
      tasks: Object.fromEntries(tasks.map((entry) => [entry.id, entry])),
      prestige: [{ id: id('e'), name: 'prestige-name', prestigeLevel: 1, conditions: [] }],
      achievements: {
        [id('9')]: { id: id('9'), name: 'achievement-name', description: 'achievement-text' },
      },
    },
    translations: ['$.data.tasks.*.name', '$.data.tasks.*.objectives[*].description'],
  };
}
const anyText = {
  data: new Proxy(
    {},
    {
      get: (_target, key) => String(key),
      getOwnPropertyDescriptor: (_target, key) => ({
        configurable: true,
        enumerable: true,
        value: String(key),
      }),
    }
  ),
};
const taskIds = (manifest: CatalogRelease, scope: string): string[] => {
  const body = gunzipSync(stored.get(manifest.entries[scope]!.key)!).toString();
  return JSON.parse(body).data.tasks.map((entry: { id: string }) => entry.id);
};
describe('release source files', () => {
  const argv = process.argv;
  const reads = new Map<string, number>();
  beforeEach(() => {
    vi.resetModules();
    stored.clear();
    reads.clear();
    process.argv = ['node', 'run.ts'];
    for (const name of [
      'CLOUDFLARE_ACCOUNT_ID',
      'CLOUDFLARE_API_TOKEN',
      'TARKOV_DATA_KV_NAMESPACE_ID',
    ])
      vi.stubEnv(name, 'test');
    for (const name of ['PRECOMPUTE_LANG', 'PRECOMPUTE_GAME_MODE', 'EXPECTED_OVERLAY_SHA'])
      vi.stubEnv(name, '');
    download.mockImplementation(async (url: string) => {
      reads.set(url, (reads.get(url) ?? 0) + 1);
      const file = url.split('/').at(-1)!;
      if (file.includes('_')) return anyText;
      return file === 'tasks' ? changingTaskList(url, reads) : { data: files[file] };
    });
  });
  afterEach(() => {
    process.argv = argv;
    process.exitCode = undefined;
    vi.unstubAllEnvs();
  });
  it('publishes the same tasks in every task dataset when upstream changes during the build', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await import('../run');
    expect(JSON.parse(log.mock.calls.at(-1)![0]).catalogReleaseError).toBeUndefined();
    const manifest = JSON.parse(
      Buffer.from(stored.get(CATALOG_MANIFEST_KEY)!).toString()
    ) as CatalogRelease;
    for (const mode of ['regular', 'pve', 'pvp-season']) {
      const core = taskIds(manifest, `tasks-core/${mode}`);
      expect(core).toEqual([id('1'), id('2')]);
      expect(taskIds(manifest, `tasks-objectives/${mode}`)).toEqual(core);
      expect(taskIds(manifest, `tasks-objectives/${mode}/counts`)).toEqual(core);
      expect(taskIds(manifest, `tasks-rewards/${mode}`)).toEqual(core);
      expect(reads.get(`https://json.tarkov.dev/${mode}/tasks`)).toBe(1);
    }
  });
});
