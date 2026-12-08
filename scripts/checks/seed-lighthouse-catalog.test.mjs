import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sha256 } from './dependency-evidence.mjs';
const { fetchResponse, put, dispose } = vi.hoisted(() => ({
  fetchResponse: vi.fn(),
  put: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('./dependency-evidence.mjs', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchResponse,
}));
vi.mock('wrangler', () => ({
  getPlatformProxy: async () => ({ env: { TARKOV_DATA: { put } }, dispose }),
}));
const manifestKey = 'neutral-catalog-v1-manifest';
const full = '{"data":{"tasks":[{"id":"task","objectives":[]}]},"dataOverlay":{"version":"v1"}}';
const counts = '{"data":{"tasks":[{"id":"task","objectives":[]}]}}';
const fullScope = 'tasks-objectives/regular';
const countsScope = fullScope + '/counts';
const release = 123;
function entry(scope, body) {
  return {
    key: `neutral-catalog-v1/${scope}/${sha256(Buffer.from(body))}`,
    bytes: Buffer.byteLength(body),
  };
}
const snapshots = {
  'bootstrap?gameMode=regular': ['bootstrap/regular', full],
  'tasks-core?gameMode=regular': ['tasks-core/regular', full],
  'tasks-objectives?gameMode=regular': [fullScope, full],
  'tasks-objectives?gameMode=pve&view=counts': ['tasks-objectives/pve/counts', counts],
  'tasks-rewards?gameMode=regular': ['tasks-rewards/regular', full],
  'hideout?gameMode=regular': ['hideout/regular', full],
  'items-lite?gameMode=regular': ['items-lite/regular', full],
  'prestige?gameMode=regular': ['prestige/regular', full],
  'editions?gameMode=regular': ['editions/regular', full],
  'strings?lang=en': ['strings/en', full],
};
const localEntries = Object.fromEntries(
  Object.values(snapshots).map(([scope, body]) => [
    scope,
    { ...entry(scope, body), headers: { 'X-Data-Source': 'fixture' } },
  ])
);
const localManifest = { completedAt: release, overlaySha: 'a'.repeat(40), entries: localEntries };
const extras = {
  'tasks-objectives?gameMode=regular&view=counts': [countsScope, counts],
  'tasks-objectives?gameMode=pve': ['tasks-objectives/pve', full],
  'items?gameMode=regular': ['items/regular', full],
  'strings?lang=fr': ['strings/fr', full],
};
const manifest = {
  ...localManifest,
  entries: {
    ...localEntries,
    ...Object.fromEntries(
      Object.values(extras).map(([scope, body]) => [scope, entry(scope, body)])
    ),
  },
};
function stubCatalogs({ body = counts, candidateRelease = release, source = manifest } = {}) {
  vi.stubGlobal('process', {
    ...process,
    argv: ['node', 'seed-lighthouse-catalog', 'test-state'],
  });
  fetchResponse.mockImplementation(async (url) => {
    if (url.pathname.endsWith('/overlay-status')) return Response.json(source);
    const path = url.pathname.replace('/api/tarkov/', '') + url.search;
    const [scope, fixtureBody] = { ...snapshots, ...extras }[path];
    const comparison = scope === 'tasks-objectives/pve/counts';
    return new Response(comparison ? body : fixtureBody, {
      headers: {
        'X-Cache-Status': 'PRECOMPUTE',
        'X-Catalog-Release': String(comparison ? candidateRelease : release),
      },
    });
  });
}
describe('Lighthouse catalog seed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.resetAllMocks();
  });
  it('fetches and publishes only the audit snapshots with their release metadata', async () => {
    stubCatalogs();
    await import('./seed-lighthouse-catalog.mjs');
    const requests = fetchResponse.mock.calls.map(([url]) => url.pathname + url.search);
    expect(requests.sort()).toEqual(
      ['overlay-status', ...Object.keys(snapshots)].map((path) => '/api/tarkov/' + path).sort()
    );
    expect(put).toHaveBeenCalledTimes(Object.keys(snapshots).length + 1);
    for (const [scope, expected] of Object.values(snapshots)) {
      const seeded = put.mock.calls.find(([storedKey]) => storedKey === localEntries[scope].key);
      expect(seeded).toBeDefined();
      expect(gunzipSync(Buffer.from(seeded[1])).toString()).toBe(expected);
    }
    expect(put).toHaveBeenLastCalledWith(manifestKey, JSON.stringify(localManifest));
    expect(dispose).toHaveBeenCalledOnce();
  });
  it('fails before downloading snapshots when a required scope is missing', async () => {
    const { 'tasks-objectives/pve/counts': _omitted, ...entries } = manifest.entries;
    stubCatalogs({ source: { ...manifest, entries } });
    await expect(import('./seed-lighthouse-catalog.mjs')).rejects.toThrow(
      'Lighthouse catalog release 123 is missing tasks-objectives/pve/counts'
    );
    expect(fetchResponse).toHaveBeenCalledOnce();
    expect(put).not.toHaveBeenCalled();
  });
  it.each([
    { reason: 'digest', body: counts.replace('"task"', '"tusk"') },
    { reason: 'release', candidateRelease: release + 1 },
    {
      reason: 'byte length',
      source: {
        ...manifest,
        entries: {
          ...manifest.entries,
          'tasks-objectives/pve/counts': {
            ...localEntries['tasks-objectives/pve/counts'],
            bytes: Buffer.byteLength(counts) + 1,
          },
        },
      },
    },
  ])('writes nothing when the counts $reason differs', async ({ reason: _reason, ...options }) => {
    stubCatalogs(options);
    await expect(import('./seed-lighthouse-catalog.mjs')).rejects.toThrow(
      'Lighthouse catalog tasks-objectives/pve/counts did not match release 123'
    );
    expect(put).not.toHaveBeenCalled();
  });
});
