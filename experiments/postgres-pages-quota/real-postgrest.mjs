import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const path = resolve('app', specifier.slice(2) + (specifier.endsWith('.ts') ? '' : '.ts'));
      return nextResolve(pathToFileURL(path).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { createLocalPostgrestLimiter } = await import('./local-postgrest-limiter.ts');

const { consumeSharedRateLimitWithReset, createSharedCacheHandle } = await import(
  pathToFileURL(resolve('app/server/utils/sharedEdgeStore.ts')).href
);
const origin = process.env.PAGES_LAB_ORIGIN;
const fixtureSecret = process.env.PAGES_LAB_FIXTURE_SECRET;
assert.equal(new URL(origin).hostname, '127.0.0.1');
assert.equal(fixtureSecret.length, 64);

const jwtHeader = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
const claims = Buffer.from(
  JSON.stringify({
    role: 'pages_lab_limiter',
    exp: Math.floor(Date.now() / 1000) + 600,
  })
).toString('base64url');
const input = jwtHeader + '.' + claims;
const signature = createHmac('sha256', fixtureSecret).update(input).digest('base64url');
const auth = 'Bearer ' + input + '.' + signature;
const headers = {
  'content-profile': 'public',
  'content-type': 'application/json',
};
const anon = await fetch(origin + '/rpc/consume_pages_quota', {
  method: 'POST',
  headers,
  body: JSON.stringify({
    p_scope: 'progress-diagnostics-rate',
    p_subject_key: 'a'.repeat(64),
    p_limit: 2,
    p_window_seconds: 60,
  }),
});
assert.ok([401, 403, 404].includes(anon.status), 'anonymous role unexpectedly reached consume');
await anon.body?.cancel();
const prune = await fetch(origin + '/rpc/prune_expired', {
  method: 'POST',
  headers: { ...headers, authorization: auth },
  body: '{"p_batch":1}',
});
assert.ok([401, 403, 404].includes(prune.status), 'quota caller unexpectedly reached pruning');
await prune.body?.cancel();

const errors = [];
const rows = [];
const bodies = [];
const transport = async (url, init) => {
  bodies.push(JSON.parse(init.body));
  const response = await fetch(url, init);
  if (response.ok) rows.push((await response.clone().json())[0]);
  return response;
};
const limiter = await createLocalPostgrestLimiter({
  origin,
  authorization: auth,
  hmacKey: randomBytes(32),
  transport,
});
const handle = createSharedCacheHandle('https://example.invalid', limiter);
const syntheticSubject = 'progress-diagnostics:ip:192.0.2.5';
const start = Date.now();
const check = () =>
  consumeSharedRateLimitWithReset(
    handle,
    'progress-diagnostics-rate',
    syntheticSubject,
    2,
    60_000,
    (error) => errors.push(error)
  );
const a = await check();
const b = await check();
const c = await check();
assert.equal(a.allowed, true);
assert.equal(b.allowed, true);
assert.deepEqual(c, { allowed: false, resetAt: a.resetAt });
assert.ok(a.resetAt >= start + 59_000 && a.resetAt <= Date.now() + 60_000);
assert.equal(b.resetAt, a.resetAt);
assert.deepEqual(
  rows.map((r) => r.remaining),
  [1, 0, 0]
);
assert.equal(errors.length, 0);
assert.equal(bodies.length, 3);
assert.equal(new Set(bodies.map((x) => x.p_subject_key)).size, 1);
assert.match(bodies[0].p_subject_key, /^[0-9a-f]{64}$/);
assert.ok(!JSON.stringify(bodies).includes('192.0.2.5'));
console.log(
  'Verified real Pages facade → loopback PostgREST → PostgreSQL: anon and pruning denied; 2 allowed then denied, rolling reset intact; raw identity absent.'
);
