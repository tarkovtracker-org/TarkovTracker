import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testOverlayEditions } from '@/server/utils/__tests__/overlayFixtures';
const tasks = [{ id: 'task', objectives: [{ id: 'objective', count: 7 }], failConditions: [] }];
let importTasks = tasks;
vi.mock('@/server/utils/tarkov-json', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/utils/tarkov-json')>()),
  createTarkovJsonTasksImportFetcher: () => async () => ({ data: { tasks: importTasks } }),
}));
const emptyMode = { tasks: {}, objectives: {} };
const modes = { regular: emptyMode, pve: emptyMode, 'pvp-season': emptyMode };
const inactiveAliases = { schemaVersion: 1, modes };
const sourceOverlay = (sections: Record<string, unknown>) => ({
  editions: testOverlayEditions,
  $meta: { version: '1', generated: '2026-11-06', sha256: 'release-sha' },
  ...sections,
});
const neutralOverlay = async (sections: Record<string, unknown>) => {
  const source = sourceOverlay(sections);
  const unsigned = {
    ...source,
    schemaVersion: 1,
    $strings: { en: {} },
    $localeTargets: {},
    $source: source.$meta,
    $meta: { version: '1', generated: '2026-11-06' },
  };
  const sha256 = createHash('sha256')
    .update(JSON.stringify(unsigned, null, 2))
    .digest('hex');
  const { parseNeutralOverlay } = await import('@/server/utils/neutralOverlay');
  return parseNeutralOverlay({ ...unsigned, $meta: { ...unsigned.$meta, sha256 } });
};
const stubOverlay = (sections: Record<string, unknown>) => {
  const fetch = vi.fn(async () => Response.json(sourceOverlay(sections)));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
afterEach(() => {
  importTasks = tasks;
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('precompute overlay compatibility', () => {
  it.each([{}, { taskIdAliases: inactiveAliases }])(
    'accepts neutral overlays and publishes whole imports with an absent or inactive alias ledger: %j',
    async (sections) => {
      const fetch = stubOverlay(sections);
      const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
      const put = vi.fn();
      const neutral = await neutralOverlay(sections);
      expect(neutral.meta.sha256).toBe('release-sha');
      const imports = await runImportPrecompute({ put }, {}, neutral.meta.sha256);
      expect(imports.failures).toEqual([]);
      expect(imports.successes).toHaveLength(3);
      expect(put).toHaveBeenCalledTimes(3);
      expect(fetch).toHaveBeenCalledTimes(1);
      for (const [key, value] of put.mock.calls) {
        expect(key).toMatch(/^tasks-import-json-v1-en-(regular|pve|pvp-season)$/);
        expect(JSON.parse(value).payload.dataOverlay).toMatchObject({
          sha256: 'release-sha',
          unconsumedSections: [],
        });
        expect(JSON.parse(value).payload.data.tasks).toMatchObject(tasks);
      }
    }
  );
  it('accepts a verified populated ledger and protects import snapshots with missing replacements', async () => {
    const task = '0123456789abcdef01234567';
    const objective = '0123456789abcdef01234568';
    const aliasLedger = {
      schemaVersion: 1,
      modes: {
        ...modes,
        regular: {
          tasks: { placeholder_task: task },
          objectives: { placeholder_task_obj0: { id: objective, taskId: task } },
        },
      },
    };
    const sections = { taskIdAliases: aliasLedger };
    stubOverlay(sections);
    const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
    const put = vi.fn();
    await expect(neutralOverlay(sections)).resolves.toMatchObject({
      overlay: { taskIdAliases: aliasLedger },
    });
    const mode = { gameMode: 'regular' } as const;
    importTasks = [{ id: task, objectives: [{ id: objective, count: 7 }], failConditions: [] }];
    const good = await runImportPrecompute({ put }, mode, 'release-sha');
    expect(good.failures).toEqual([]);
    expect(good.successes).toEqual(['tasks-import-json-v1-en-regular']);
    put.mockClear();
    importTasks = [{ id: task, objectives: [], failConditions: [] }];
    const bad = await runImportPrecompute({ put }, mode, 'release-sha');
    expect(bad.failures).toEqual([
      expect.objectContaining({ error: expect.stringContaining('Invalid task objective aliases') }),
    ]);
    expect(put).not.toHaveBeenCalled();
  });
  const unsupportedLedgers = [
    null,
    {},
    [],
    { ...inactiveAliases, schemaVersion: 2 },
    { ...inactiveAliases, schemaVersion: '1' },
    { ...inactiveAliases, future: {} },
    { schemaVersion: 1, modes: null },
    { schemaVersion: 1, modes: [] },
    { schemaVersion: 1, modes: { regular: emptyMode } },
    { schemaVersion: 1, modes: { ...modes, arena: emptyMode } },
    ...[
      null,
      {},
      [],
      { tasks: {} },
      { tasks: [], objectives: {} },
      { tasks: {}, objectives: null },
      { ...emptyMode, future: {} },
    ].map((regular) => ({
      schemaVersion: 1,
      modes: { ...modes, regular },
    })),
    ...Object.keys(modes).map((mode) => ({
      schemaVersion: 1,
      modes: {
        ...modes,
        [mode]: {
          ...emptyMode,
          objectives: {
            placeholder_task_obj0: {
              id: '0123456789abcdef01234568',
              taskId: '0123456789abcdef01234567',
            },
          },
        },
      },
    })),
  ];
  it.each(unsupportedLedgers)(
    'retains last-good entries for an unsupported alias ledger: %j',
    async (taskIdAliases) => {
      stubOverlay({ taskIdAliases });
      const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
      const put = vi.fn();
      await expect(neutralOverlay({ taskIdAliases })).rejects.toThrow(
        'Invalid neutral overlay sections'
      );
      const imports = await runImportPrecompute({ put }, {}, 'release-sha');
      expect(imports.successes).toEqual([]);
      expect(imports.failures).toHaveLength(3);
      expect(put).not.toHaveBeenCalled();
    }
  );
  it.each([
    { future: {} },
    { modes: { regular: { taskIdAliases: inactiveAliases } } },
    { locales: { en: { taskIdAliases: inactiveAliases } } },
    { seasonalPerksBySeason: { 'preview:untar-control': {} } },
    { seasonalPerksBySeason: { '69e232a764dfe95549003f0f': { bad: { effects: 'invalid' } } } },
    { modes: { 'pvp-season': { seasonalPerksBySeason: {} } } },
    { locales: { en: { seasonalPerksBySeason: {} } } },
  ])('still blocks unconsumed root and scoped sections: %j', async (sections) => {
    stubOverlay({ taskIdAliases: inactiveAliases, ...sections });
    const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
    const put = vi.fn();
    await expect(neutralOverlay({ taskIdAliases: inactiveAliases, ...sections })).rejects.toThrow(
      'Invalid neutral overlay sections'
    );
    const result = await runImportPrecompute({ put }, {}, 'release-sha');
    expect(result.failures).toHaveLength(3);
    expect(put).not.toHaveBeenCalled();
  });
  it('accepts valid root seasonalPerksBySeason across neutral overlay parsing and whole imports', async () => {
    const seasonalPerksBySeason = {
      '69e232a764dfe95549003f0f': {
        '69c41a19cd28c936320a7523': {
          id: '69c41a19cd28c936320a7523',
          effects: [{ effectId: 'insurance_disabled' }],
        },
      },
    };
    stubOverlay({ seasonalPerksBySeason });
    const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
    const put = vi.fn();
    const neutral = await neutralOverlay({ seasonalPerksBySeason });
    expect(neutral.overlay.seasonalPerksBySeason).toEqual(seasonalPerksBySeason);
    const imports = await runImportPrecompute({ put }, {}, neutral.meta.sha256);
    expect(imports.failures).toEqual([]);
    expect(imports.successes).toHaveLength(3);
  });
});
describe('atomic all-mode precompute readiness across season transitions', () => {
  const seasonOneId = '69e232a764dfe95549003f0f';
  const syntheticNewSeasonId = '6a0000000000000000000002';
  const s1PerkId = '69c41a19cd28c936320a7523';
  const syntheticNewPerkId = '6a0000000000000000000101';
  const storyChapters = {
    tour: { id: 'tour', name: 'Tour', order: 1, objectives: [] },
  };
  const memoryStore = () => {
    const writes = new Map<string, string | Uint8Array<ArrayBuffer>>();
    return {
      put: vi.fn(
        async (
          key: string,
          body: string | Uint8Array<ArrayBuffer>,
          _options?: { expirationTtl?: number }
        ) => {
          writes.set(key, body);
        }
      ),
      read: async (key: string) => new Response(writes.get(key)).arrayBuffer(),
    };
  };
  const makeSeasonEnvelope = (id: unknown, perkId: string) => ({
    data: {
      id,
      perks: {
        common: [
          {
            id: perkId,
            name: `${perkId} name`,
            description: `${perkId} description`,
            points: null,
            exclusiveToPerks: [],
          },
        ],
      },
    },
    translations: ['$.data.perks.*[*].name', '$.data.perks.*[*].description'],
  });
  async function runAtomicPrecompute(
    overlaySections: Record<string, unknown>,
    seasonEnvelope: unknown,
    seasonStrings: Record<string, string>
  ) {
    stubOverlay({ storyChapters, ...overlaySections });
    const neutral = await neutralOverlay({ storyChapters, ...overlaySections });
    const { buildCatalogStrings, buildNeutralCatalog } =
      await import('@/server/utils/neutralCatalog');
    const { CATALOG_MANIFEST_KEY } = await import('@/utils/catalogDatasets');
    const { publishCatalogRelease } = await import('@@/scripts/precompute/catalog-release');
    const { runImportPrecompute } = await import('@@/scripts/precompute/import-snapshots');
    const upstreamFetcher = vi.fn(async (url: string) => {
      if (url === 'https://json.tarkov.dev/pvp-season/season') return seasonEnvelope;
      if (url.startsWith('https://json.tarkov.dev/pvp-season/season_')) {
        return { data: seasonStrings };
      }
      throw new Error(`Unexpected upstream URL: ${url}`);
    }) as <T>(url: string) => Promise<T>;
    const upstream = { deps: { fetcher: upstreamFetcher } };
    const ref = '@tt:pvp-season:season:' + Object.keys(seasonStrings)[0]!;
    const stubData = {
      playerLevels: [{ level: 1, exp: 0 }],
      tasks: [{ id: 'task', name: ref, objectives: [{ id: 'objective', count: 1 }] }],
      maps: [{ id: 'map', spawns: [] }],
      traders: [{ id: 'trader', name: ref }],
      hideoutStations: [{ id: 'station', name: ref, levels: [] }],
      items: [{ id: 'item', name: ref }],
      prestige: [{ id: 'prestige', name: ref }],
      achievements: [{ id: '6512ea46f7a078264a4376e4', name: 'Achievement' }],
    };
    const kv = memoryStore();
    const imports = await runImportPrecompute({ put: kv.put }, {}, neutral.meta.sha256);
    const releasePromise = publishCatalogRelease(
      kv,
      {
        buildNeutralCatalog: async (dataset, mode) => {
          if (dataset === 'editions') {
            return buildNeutralCatalog('editions', mode, { snapshot: neutral, upstream });
          }
          return {
            data: stubData,
            ...(dataset === 'bootstrap' || dataset === 'map-spawns' || dataset === 'achievements'
              ? {}
              : { dataOverlay: neutral.meta }),
          };
        },
        buildCatalogStrings: (lang, refs) =>
          buildCatalogStrings(lang, refs, { snapshot: neutral, upstream }),
      },
      neutral.meta.sha256!
    );
    return { imports, releasePromise, kv, manifestKey: CATALOG_MANIFEST_KEY };
  }
  it('publishes all 49 manifest scopes and 3 English imports for active Season 1 with verified S1 effects', async () => {
    const { gunzipSync } = await import('node:zlib');
    const { imports, releasePromise, kv } = await runAtomicPrecompute(
      {
        seasonalPerks: {
          [s1PerkId]: { id: s1PerkId, effects: [{ effectId: 'insurance_disabled' }] },
        },
      },
      makeSeasonEnvelope(seasonOneId, s1PerkId),
      { [`${s1PerkId} name`]: 'No Insurance', [`${s1PerkId} description`]: 'Insurance disabled' }
    );
    expect(imports.failures).toEqual([]);
    expect(imports.successes).toHaveLength(3);
    const manifest = await releasePromise;
    expect(Object.keys(manifest.entries)).toHaveLength(49);
    const seasonalEditions = JSON.parse(
      gunzipSync(await kv.read(manifest.entries['editions/pvp-season']!.key)).toString()
    );
    expect(seasonalEditions.data.seasonalPerks).toEqual([
      expect.objectContaining({
        id: s1PerkId,
        effects: [{ effectId: 'insurance_disabled' }],
      }),
    ]);
    for (const mode of ['regular', 'pve']) {
      const modeEditions = JSON.parse(
        gunzipSync(await kv.read(manifest.entries[`editions/${mode}`]!.key)).toString()
      );
      expect(modeEditions.data.seasonalPerks).toEqual([]);
    }
  });
  it('publishes all 49 manifest scopes and 3 imports when upstream switches to a valid new season before S2 effects exist', async () => {
    const { gunzipSync } = await import('node:zlib');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { imports, releasePromise, kv } = await runAtomicPrecompute(
        {
          seasonalPerks: {
            [s1PerkId]: { id: s1PerkId, effects: [{ effectId: 'insurance_disabled' }] },
          },
        },
        makeSeasonEnvelope(syntheticNewSeasonId, syntheticNewPerkId),
        {
          [`${syntheticNewPerkId} name`]: 'Synthetic Modifier',
          [`${syntheticNewPerkId} description`]: 'Synthetic Description',
        }
      );
      expect(imports.failures).toEqual([]);
      expect(imports.successes).toHaveLength(3);
      const manifest = await releasePromise;
      expect(Object.keys(manifest.entries)).toHaveLength(49);
      const seasonalEditions = JSON.parse(
        gunzipSync(await kv.read(manifest.entries['editions/pvp-season']!.key)).toString()
      );
      expect(seasonalEditions.data.seasonalPerks).toEqual([
        expect.objectContaining({
          id: syntheticNewPerkId,
          name: `@tt:pvp-season:season:${syntheticNewPerkId} name`,
          effects: [],
        }),
      ]);
      for (const mode of ['regular', 'pve']) {
        const modeEditions = JSON.parse(
          gunzipSync(await kv.read(manifest.entries[`editions/${mode}`]!.key)).toString()
        );
        expect(modeEditions.data.seasonalPerks).toEqual([]);
      }
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
    }
  });
  it('aborts atomic manifest activation when active Season 1 has a stale/corrupt perk ID', async () => {
    const { releasePromise, kv, manifestKey } = await runAtomicPrecompute(
      {
        seasonalPerks: {
          stale_s1_id: { id: 'stale_s1_id', effects: [{ effectId: 'insurance_disabled' }] },
        },
      },
      makeSeasonEnvelope(seasonOneId, s1PerkId),
      { [`${s1PerkId} name`]: 'No Insurance', [`${s1PerkId} description`]: 'Insurance disabled' }
    );
    await expect(releasePromise).rejects.toThrow('Seasonal perk corrections incompatible');
    expect(kv.put).not.toHaveBeenCalledWith(manifestKey, expect.anything(), expect.anything());
  });
  it.each([undefined, 'preview:untar-control', 'malformed-season'])(
    'aborts atomic manifest activation for unknown or provisional upstream season ID: %j',
    async (badSeasonId) => {
      const { releasePromise, kv, manifestKey } = await runAtomicPrecompute(
        {
          seasonalPerks: {
            [s1PerkId]: { id: s1PerkId, effects: [{ effectId: 'insurance_disabled' }] },
          },
        },
        makeSeasonEnvelope(badSeasonId, s1PerkId),
        { [`${s1PerkId} name`]: 'No Insurance', [`${s1PerkId} description`]: 'Insurance disabled' }
      );
      await expect(releasePromise).rejects.toThrow('Invalid upstream seasonal perk catalog');
      expect(kv.put).not.toHaveBeenCalledWith(manifestKey, expect.anything(), expect.anything());
    }
  );
});
