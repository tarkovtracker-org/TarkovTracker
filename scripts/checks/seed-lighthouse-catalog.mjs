import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { getPlatformProxy } from 'wrangler';
import { fetchResponse, sha256 } from './dependency-evidence.mjs';
const api = 'https://tarkovtracker.org/api/tarkov/';
const manifestKey = 'neutral-catalog-v1-manifest';
// Cold English PvP sessions on /, /tasks, and /hideout, plus the bootstrap readiness probe.
const requiredScopes = [
  'bootstrap/regular',
  'tasks-core/regular',
  'tasks-objectives/regular',
  'tasks-objectives/pve/counts', // PvP/PvE comparison in the default session.
  'tasks-rewards/regular',
  'hideout/regular',
  'items-lite/regular',
  'prestige/regular',
  'editions/regular',
  'strings/en',
];
const get = (path) => fetchResponse(new URL(path, api), { redirect: 'error' });
function snapshotPath(scope) {
  const countsView = /^tasks-objectives\/([a-z-]+)\/counts$/.exec(scope);
  if (countsView) return `tasks-objectives?gameMode=${countsView[1]}&view=counts`;
  const parts = /^([a-z-]+)\/([a-z-]+)$/.exec(scope);
  if (!parts) throw new Error(`Invalid Lighthouse catalog scope: ${scope}`);
  const [, dataset, value] = parts;
  const param = dataset === 'strings' ? 'lang' : 'gameMode';
  return `${dataset}?${param}=${value}`;
}
async function snapshot(scope, entry, release) {
  const response = await get(snapshotPath(scope));
  const body = Buffer.from(await response.arrayBuffer());
  const digest = sha256(body);
  const matchesRelease = [
    response.headers.get('X-Cache-Status') === 'PRECOMPUTE',
    response.headers.get('X-Catalog-Release') === String(release),
    entry.key === `neutral-catalog-v1/${scope}/${digest}`,
    entry.bytes === body.length,
  ].every(Boolean);
  if (!matchesRelease) {
    throw new Error(`Lighthouse catalog ${scope} did not match release ${release}`);
  }
  return { key: entry.key, value: Uint8Array.from(gzipSync(body)).buffer };
}
const statePath = process.argv[2];
if (!statePath) throw new Error('Specify a persistence directory for the local Wrangler KV store.');
const manifest = await (await get('overlay-status')).json();
if (!Number.isSafeInteger(manifest?.completedAt) || manifest.completedAt <= 0) {
  throw new Error('Lighthouse requires an active catalog release.');
}
const entries = requiredScopes.map((scope) => {
  const entry = manifest.entries?.[scope];
  if (!entry)
    throw new Error(`Lighthouse catalog release ${manifest.completedAt} is missing ${scope}`);
  return [scope, entry];
});
const pairs = [];
for (let start = 0; start < entries.length; start += 6) {
  const batch = entries.slice(start, start + 6);
  pairs.push(
    ...(await Promise.all(
      batch.map(([scope, entry]) => snapshot(scope, entry, manifest.completedAt))
    ))
  );
}
const { env, dispose } = await getPlatformProxy({
  configPath: 'wrangler.toml',
  persist: { path: join(statePath, 'v3') },
  remoteBindings: false,
});
try {
  for (const { key, value } of pairs) await env.TARKOV_DATA.put(key, value);
  const localManifest = { ...manifest, entries: Object.fromEntries(entries) };
  await env.TARKOV_DATA.put(manifestKey, JSON.stringify(localManifest));
} finally {
  await dispose();
}
console.log(`Seeded ${entries.length} Lighthouse catalogs from release ${manifest.completedAt}.`);
