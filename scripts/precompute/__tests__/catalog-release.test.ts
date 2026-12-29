import { gunzipSync } from 'node:zlib';
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG_DATASETS, CATALOG_LANGUAGES, CATALOG_MANIFEST_KEY } from '@/utils/catalogDatasets';
import { catalogReleaseReport, publishCatalogRelease } from '../catalog-release';
import { KV_UPLOAD_CONCURRENCY } from '../upload-queue';
import { CATALOG_SCOPES, catalogManifestProblems } from '../verify-catalog-release';
vi.mock('node:timers/promises', () => {
  const setTimeout = vi.fn(async () => {});
  return { default: { setTimeout }, setTimeout };
});
const ref = '@tt:pve:tasks:objective';
const data = Object.fromEntries(
  [
    'playerLevels',
    'tasks',
    'maps',
    'traders',
    'hideoutStations',
    'items',
    'prestige',
    'editions',
  ].map((key) => [key, [{ id: 'objective', description: ref }]])
);
function builders() {
  return {
    buildNeutralCatalog: vi.fn(async (_dataset: string, _mode: string) => ({
      data,
      dataOverlay: { sha256: 'sha', version: 'v1' },
    })),
    buildCatalogStrings: vi.fn(async () => ({
      data: { strings: { [ref]: 'translated' } },
      dataOverlay: { sha256: 'sha', version: 'v1' },
    })),
  };
}
function memoryStore() {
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
}
describe('neutral catalog publication', () => {
  it('activates a complete immutable release with every mode and selectable language', async () => {
    const kv = memoryStore();
    const { put } = kv;
    const build = builders();
    const manifest = await publishCatalogRelease(kv, build, 'sha');
    expect(Object.keys(manifest.entries)).toHaveLength(
      3 * (CATALOG_DATASETS.length + 1) + CATALOG_LANGUAGES.length
    );
    expect(build.buildNeutralCatalog.mock.calls.map(([dataset, mode]) => [dataset, mode])).toEqual(
      ['regular', 'pve', 'pvp-season'].flatMap((mode) =>
        CATALOG_DATASETS.map((dataset) => [dataset, mode])
      )
    );
    expect(build.buildCatalogStrings).toHaveBeenCalledWith('tr', new Set([ref]));
    expect(put.mock.calls.at(-1)).toEqual([
      CATALOG_MANIFEST_KEY,
      JSON.stringify(manifest),
      expect.anything(),
    ]);
    expect(put.mock.calls.at(-1)?.[2]?.expirationTtl).toBeLessThan(
      put.mock.calls[0]?.[2]?.expirationTtl ?? 0
    );
    const staged = new Map(put.mock.calls.map(([key, value]) => [key, value]));
    for (const { key, bytes } of Object.values(manifest.entries)) {
      expect(gunzipSync(staged.get(key)!).byteLength).toBe(bytes);
    }
  });
  it.each(['unique', 'wrong-parent', 'duplicate', 'duplicate-row', 'retired'])(
    'publishes populated ledgers only for an unambiguous objective: %s',
    async (placement) => {
      const ledger = emptyTaskIdAliases();
      const task = '0123456789abcdef01234567';
      const objective = '0123456789abcdef01234568';
      ledger.modes.regular = {
        tasks: { placeholder_task: task },
        objectives: { placeholder_task_obj0: { id: objective, taskId: task } },
      };
      const kv = memoryStore();
      const build = builders();
      const promise = publishCatalogRelease(
        kv,
        {
          ...build,
          buildNeutralCatalog: async (dataset, mode) => {
            const payload = await build.buildNeutralCatalog(dataset, mode);
            if (dataset === 'tasks-core')
              return {
                ...payload,
                data: { ...data, taskIdAliases: ledger, tasks: [{ id: task, description: ref }] },
              };
            if (dataset === 'tasks-objectives' && mode === 'regular')
              return {
                ...payload,
                data: {
                  tasks: [
                    {
                      id: task,
                      objectives: placement !== 'wrong-parent' ? [{ id: objective }] : [],
                    },
                    {
                      id: 'unrelated',
                      objectives: ['duplicate', 'duplicate-row', 'wrong-parent'].includes(placement)
                        ? [{ id: objective }]
                        : [],
                    },
                    ...(placement === 'duplicate-row' ? [{ id: 'unrelated', objectives: [] }] : []),
                    ...(placement === 'retired'
                      ? [{ id: 'another', objectives: [{ id: 'placeholder_task_obj0' }] }]
                      : []),
                  ],
                },
              };
            return payload;
          },
        },
        'sha'
      );
      if (placement === 'unique') {
        await expect(promise).resolves.toHaveProperty('entries');
        expect(kv.put.mock.calls.at(-1)?.[0]).toBe(CATALOG_MANIFEST_KEY);
      } else {
        await expect(promise).rejects.toThrow('Invalid task objective aliases for regular');
        expect(kv.put).not.toHaveBeenCalledWith(
          CATALOG_MANIFEST_KEY,
          expect.anything(),
          expect.anything()
        );
      }
    }
  );
  it('publishes ordered comparison inputs without unrelated objective fields', async () => {
    const kv = memoryStore();
    const build = builders();
    const tasks = [
      { id: 'first', objectives: { a: { id: 'shared', count: 0, description: ref }, b: null } },
      { id: 'second', objectives: [{ id: 'shared', count: 4 }, { id: 'unspecified' }] },
    ];
    const manifest = await publishCatalogRelease(
      kv,
      {
        ...build,
        buildNeutralCatalog: async (dataset, mode) => {
          const payload = await build.buildNeutralCatalog(dataset, mode);
          return dataset === 'tasks-objectives' ? { ...payload, data: { tasks } } : payload;
        },
      },
      'sha'
    );
    const entry = manifest.entries['tasks-objectives/pve/counts']!;
    expect(JSON.parse(gunzipSync(await kv.read(entry.key)).toString())).toEqual({
      data: {
        tasks: [
          { id: 'first', objectives: [{ id: 'shared', count: 0 }] },
          { id: 'second', objectives: [{ id: 'shared', count: 4 }, { id: 'unspecified' }] },
        ],
      },
      dataOverlay: { sha256: 'sha', version: 'v1' },
    });
  });
  it.each(['regular', 'pve', 'pvp-season'])(
    'publishes the other catalogs and fails the run when the %s market cannot be built',
    async (failing) => {
      const kv = memoryStore();
      const build = builders();
      const healthy = build.buildNeutralCatalog.getMockImplementation()!;
      build.buildNeutralCatalog.mockImplementation(async (dataset, mode) => {
        if (dataset === 'market' && mode === failing) throw new Error('barters are empty');
        return healthy(dataset, mode);
      });
      const report = await catalogReleaseReport(kv, build, 'sha');
      expect(report.catalogReleaseError).toBe(`market/${failing}: barters are empty`);
      const scopes = Object.keys(report.catalogRelease!.entries);
      expect(scopes).not.toContain(`market/${failing}`);
      expect(scopes).toHaveLength(CATALOG_SCOPES.length - 1);
      expect(kv.put.mock.calls.at(-1)?.[0]).toBe(CATALOG_MANIFEST_KEY);
      expect(catalogManifestProblems({}, report.catalogRelease, 'sha')).toContain(
        'Manifest does not contain the exact complete catalog scope set'
      );
    }
  );
  it('builds each market from the hideout catalog published for the same mode', async () => {
    const build = builders();
    const healthy = build.buildNeutralCatalog.getMockImplementation()!;
    const hideouts = new Map<string, unknown>();
    const received = new Map<string, unknown>();
    await publishCatalogRelease(
      memoryStore(),
      {
        ...build,
        buildNeutralCatalog: async (dataset, mode, options) => {
          const payload = { ...(await healthy(dataset, mode)) };
          if (dataset === 'hideout') hideouts.set(mode, payload);
          if (dataset === 'market') received.set(mode, options?.hideout);
          return payload;
        },
      },
      'sha'
    );
    expect([...received.keys()]).toEqual(['regular', 'pve', 'pvp-season']);
    for (const [mode, hideout] of received) expect(hideout).toBe(hideouts.get(mode));
  });
  it('stops building when a required upload failed before the market was staged', async () => {
    const kv = memoryStore();
    const build = builders();
    const healthy = build.buildNeutralCatalog.getMockImplementation()!;
    const write = kv.put.getMockImplementation()!;
    let failed = false;
    kv.put.mockImplementation(async (key, body) => {
      if (!key.includes('/achievements/')) return write(key, body);
      failed = true;
      throw new Error('KV write refused');
    });
    build.buildNeutralCatalog.mockImplementation(async (dataset, mode) => {
      if (dataset === 'market') {
        await vi.waitFor(() => expect(failed).toBe(true));
        await new Promise((resolve) => setImmediate(resolve));
      }
      return healthy(dataset, mode);
    });
    const report = await catalogReleaseReport(kv, build, 'sha');
    expect(report).toEqual({ catalogRelease: undefined, catalogReleaseError: 'KV write refused' });
    expect(build.buildNeutralCatalog.mock.calls.map(([, mode]) => mode)).not.toContain('pve');
  });
  it('rejects oversized uncompressed catalog data before any KV write', async () => {
    const kv = memoryStore();
    const build = builders();
    const oversized = { ...data, playerLevels: Array.from({ length: 18000 }, (_, i) => i) };
    await expect(
      publishCatalogRelease(
        kv,
        {
          ...build,
          buildNeutralCatalog: async () => ({
            data: oversized,
            dataOverlay: { sha256: 'sha', version: 'v1' },
          }),
        },
        'sha'
      )
    ).rejects.toThrow('Uncompressed catalog exceeds limit for bootstrap/regular');
    expect(kv.put).not.toHaveBeenCalled();
  });
  it('preserves the prior release when a locale is incomplete', async () => {
    const kv = memoryStore();
    const { put } = kv;
    const build = builders();
    await expect(
      publishCatalogRelease(
        kv,
        {
          ...build,
          buildCatalogStrings: async () => ({
            data: { strings: {} },
            dataOverlay: { sha256: 'sha', version: 'v1' },
          }),
        },
        'sha'
      )
    ).rejects.toThrow('Missing translation');
    expect(put).not.toHaveBeenCalledWith(
      CATALOG_MANIFEST_KEY,
      expect.anything(),
      expect.anything()
    );
  });
  it('waits for stale objects and the prior active pointer to converge without writing twice', async () => {
    const kv = memoryStore();
    const seen = new Set<string>();
    const read = async (key: string) => {
      if (seen.has(key)) return kv.read(key);
      seen.add(key);
      return new ArrayBuffer(0);
    };
    const manifest = await publishCatalogRelease({ ...kv, read }, builders(), 'sha');
    expect(seen.size).toBe(Object.keys(manifest.entries).length + 1);
    expect(kv.put).toHaveBeenCalledTimes(seen.size);
  });
  it('overlaps uploads up to the concurrency limit and still writes the manifest last', async () => {
    const kv = memoryStore();
    let inFlight = 0;
    let peak = 0;
    const store = {
      put: vi.fn(async (...args: Parameters<typeof kv.put>) => {
        if (args[0] !== CATALOG_MANIFEST_KEY) peak = Math.max(peak, ++inFlight);
        await kv.put(...args);
      }),
      read: async (key: string) => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        if (key !== CATALOG_MANIFEST_KEY) inFlight--;
        return kv.read(key);
      },
    };
    const manifest = await publishCatalogRelease(store, builders(), 'sha');
    expect(peak).toBe(KV_UPLOAD_CONCURRENCY);
    expect(store.put.mock.calls.at(-1)?.[0]).toBe(CATALOG_MANIFEST_KEY);
    expect(store.put).toHaveBeenCalledTimes(Object.keys(manifest.entries).length + 1);
    expect(Object.keys(manifest.entries)).toEqual([
      ...['regular', 'pve', 'pvp-season'].flatMap((mode) =>
        CATALOG_DATASETS.flatMap((dataset) =>
          dataset === 'tasks-objectives'
            ? [`${dataset}/${mode}`, `${dataset}/${mode}/counts`]
            : [`${dataset}/${mode}`]
        )
      ),
      ...CATALOG_LANGUAGES.map((lang) => `strings/${lang}`),
    ]);
  });
  it('skips queued uploads and reports the build error when a later build fails', async () => {
    const kv = memoryStore();
    const build = builders();
    let calls = 0;
    const store = {
      put: kv.put,
      read: async (key: string) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return kv.read(key);
      },
    };
    await expect(
      publishCatalogRelease(
        store,
        {
          ...build,
          buildNeutralCatalog: async (dataset, mode) => {
            if (++calls > 10) throw new Error('build failed');
            return build.buildNeutralCatalog(dataset, mode);
          },
        },
        'sha'
      )
    ).rejects.toThrow('build failed');
    // Ten objects were queued; only those already started were uploaded.
    expect(kv.put.mock.calls.length).toBeLessThan(10);
    expect(kv.put).not.toHaveBeenCalledWith(
      CATALOG_MANIFEST_KEY,
      expect.anything(),
      expect.anything()
    );
  });
  it('keeps the build error when an in-flight upload also fails', async () => {
    const kv = memoryStore();
    const build = builders();
    let calls = 0;
    const store = {
      put: kv.put,
      read: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return new ArrayBuffer(0);
      },
    };
    await expect(
      publishCatalogRelease(
        store,
        {
          ...build,
          buildNeutralCatalog: async (dataset, mode) => {
            if (++calls > 2) throw new Error('build failed');
            return build.buildNeutralCatalog(dataset, mode);
          },
        },
        'sha'
      )
    ).rejects.toThrow('build failed');
  });
  it('stops building after an upload fails and reports the upload error', async () => {
    const kv = memoryStore();
    const build = builders();
    const store = { ...kv, read: async () => new ArrayBuffer(0) };
    await expect(
      publishCatalogRelease(
        store,
        {
          ...build,
          buildNeutralCatalog: async (dataset, mode) => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            return build.buildNeutralCatalog(dataset, mode);
          },
        },
        'sha'
      )
    ).rejects.toThrow('KV readback differs for bootstrap/regular');
    expect(build.buildNeutralCatalog.mock.calls.length).toBeLessThan(3 * CATALOG_DATASETS.length);
    expect(build.buildCatalogStrings).not.toHaveBeenCalled();
  });
  it('reports that the pointer was written if it cannot be confirmed', async () => {
    const kv = memoryStore();
    const read = (key: string) =>
      key === CATALOG_MANIFEST_KEY ? Promise.resolve(new ArrayBuffer(0)) : kv.read(key);
    await expect(publishCatalogRelease({ ...kv, read }, builders(), 'sha')).rejects.toThrow(
      'pointer was already written'
    );
  });
  it('leaves the active release alone when staged data fails readback', async () => {
    const kv = { ...memoryStore(), read: async () => new ArrayBuffer(0) };
    await expect(publishCatalogRelease(kv, builders(), 'sha')).rejects.toThrow(
      'KV readback differs'
    );
    expect(kv.put).not.toHaveBeenCalledWith(
      CATALOG_MANIFEST_KEY,
      expect.anything(),
      expect.anything()
    );
  });
  it('reports a staging failure to the workflow without activating a partial manifest', async () => {
    const kv = { ...memoryStore(), read: async () => new ArrayBuffer(0) };
    const report = await catalogReleaseReport(kv, builders(), 'sha');
    expect(report).toEqual({
      catalogRelease: undefined,
      catalogReleaseError: 'KV readback differs for bootstrap/regular',
    });
    // Only the uploads already in flight run; queued uploads stop after the first failure.
    expect(kv.put.mock.calls.length).toBeGreaterThan(0);
    expect(kv.put.mock.calls.length).toBeLessThanOrEqual(KV_UPLOAD_CONCURRENCY);
    expect(kv.put).not.toHaveBeenCalledWith(
      CATALOG_MANIFEST_KEY,
      expect.anything(),
      expect.anything()
    );
  });
  it('rejects data from another overlay release before writing it', async () => {
    const kv = memoryStore();
    await expect(publishCatalogRelease(kv, builders(), 'other')).rejects.toThrow(
      'Unexpected overlay in tasks-core'
    );
    expect(kv.put).toHaveBeenCalledTimes(1);
  });
});
