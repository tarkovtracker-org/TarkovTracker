import { createApp, defineEventHandler, toWebHandler } from 'h3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readCatalogBatch, readNeutralCatalog } from '@/server/utils/serveCatalog';
import { CATALOG_MANIFEST_KEY } from '@/utils/catalogDatasets';
const SCOPE = 'tasks-core/regular';
const KEY = `neutral-catalog-v1/${SCOPE}/immutable-digest`;
const UNAVAILABLE = { statusCode: 503, statusMessage: 'Catalog snapshot unavailable' };
const createStore = (stored: string) => {
  const manifest = {
    completedAt: 321,
    entries: { [SCOPE]: { key: KEY, bytes: new TextEncoder().encode(stored).byteLength } },
  };
  return {
    get: vi.fn(async (requested: string) =>
      requested === CATALOG_MANIFEST_KEY
        ? manifest
        : new Response(stored).body!.pipeThrough(new CompressionStream('gzip'))
    ),
  };
};
// Runs the read inside a real H3 request so URL, query, and context behave as in production.
const readCatalog = async (store: ReturnType<typeof createStore> | null): Promise<unknown> => {
  let outcome: unknown;
  const app = createApp().use(
    defineEventHandler(async (event) => {
      if (store) event.context.cloudflare = { env: { TARKOV_DATA: store } };
      outcome = await readNeutralCatalog(event, 'tasks-core', 'regular').catch(
        (error: unknown) => error
      );
      return 'done';
    })
  );
  await toWebHandler(app)(new Request('https://example.test/'));
  return outcome;
};
describe('readNeutralCatalog', () => {
  afterEach(() => vi.restoreAllMocks());
  it('pins multiple reads to one validated manifest per batch', async () => {
    const store = createStore(JSON.stringify({ data: { tasks: [] } }));
    const app = createApp().use(
      defineEventHandler(async (event) => {
        event.context.cloudflare = { env: { TARKOV_DATA: store } };
        const batch = await readCatalogBatch(event, [SCOPE]);
        if (!batch) throw new Error('Expected a catalog batch');
        await readNeutralCatalog(event, 'tasks-core', 'regular', batch.manifest);
        await readNeutralCatalog(event, 'tasks-core', 'regular', batch.manifest);
        return 'done';
      })
    );
    const response = await toWebHandler(app)(new Request('https://example.test/'));
    expect(response.status).toBe(200);
    expect(store.get.mock.calls.filter(([key]) => key === CATALOG_MANIFEST_KEY)).toHaveLength(1);
  });
  it('returns the snapshot data with its release', async () => {
    const store = createStore(JSON.stringify({ data: { tasks: [{ id: 'task' }] } }));
    await expect(readCatalog(store)).resolves.toEqual({
      data: { tasks: [{ id: 'task' }] },
      release: '321',
    });
    expect(store.get).toHaveBeenCalledWith(KEY, 'stream');
  });
  it.each([
    ['carries no data', JSON.stringify({ meta: true })],
    ['is null', 'null'],
    ['is not JSON', 'not json'],
  ])('reports the snapshot unavailable when the payload %s', async (_label, stored) => {
    await expect(readCatalog(createStore(stored))).resolves.toMatchObject(UNAVAILABLE);
  });
  it('reports the snapshot unavailable without a catalog store', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(readCatalog(null)).resolves.toMatchObject(UNAVAILABLE);
    expect(warn).toHaveBeenCalled();
  });
});
