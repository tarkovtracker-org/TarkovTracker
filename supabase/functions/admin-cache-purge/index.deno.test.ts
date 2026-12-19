import { assertEquals, assertExists } from 'jsr:@std/assert@1.0.19';
import { stub } from 'jsr:@std/testing@1.0.19/mock';
import { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { buildTarkovCacheUrls } from './cache-targets.ts';
const userId = '00000000-0000-0000-0000-000000001491';
const json = (value: unknown, status = 200) => Response.json(value, { status });
Deno.test('admin-cache-purge reports the cache and audit outcomes', async (t) => {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  let isAdmin = true;
  let purgeSucceeds = true;
  let audit: 'saved' | 'error' | 'reject' = 'saved';
  let appUrl = 'https://app.invalid';
  let expectedPayload: Record<string, unknown> | undefined = { purge_everything: true };
  const files: string[] = [];
  let expectedAction = 'cache_purge';
  const operations: string[] = [];
  const env = stub(Deno.env, 'get', (key) => {
    if (key === 'SUPABASE_URL') return 'https://supabase.invalid';
    if (key === 'APP_URL') return appUrl;
    return 'isolated-test-value';
  });
  const serve = stub(Deno, 'serve', ((callback: typeof handler) => {
    handler = callback;
    return {};
  }) as typeof Deno.serve);
  const fetchMock = stub(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    switch (url.href) {
      case 'https://supabase.invalid/auth/v1/user':
        operations.push('authenticate');
        return json({ id: userId });
      case 'https://api.cloudflare.com/client/v4/zones/isolated-test-value/purge_cache': {
        operations.push('purge');
        const payload = await req.json();
        if (expectedPayload) assertEquals(payload, expectedPayload);
        else {
          assertEquals(Array.isArray(payload.files) && payload.files.length > 0, true);
          files.push(...payload.files);
        }
        return json({ success: purgeSucceeds, result: { id: 'mock-purge' } });
      }
      case 'https://supabase.invalid/rest/v1/admin_audit_log': {
        operations.push('audit');
        const record = await req.json();
        assertEquals(record.admin_user_id, userId);
        assertEquals(record.action, expectedAction);
        assertEquals(record.details.success, purgeSucceeds);
        return audit === 'error'
          ? json({ message: 'private audit detail' }, 503)
          : new Response(null, { status: 201 });
      }
    }
    if (url.origin === 'https://supabase.invalid' && url.pathname === '/rest/v1/user_system') {
      operations.push('authorize');
      assertEquals(url.searchParams.get('user_id'), `eq.${userId}`);
      return json({ is_admin: isAdmin });
    }
    throw new Error(`Unexpected request to ${url.href}`);
  });
  const originalFrom = SupabaseClient.prototype.from;
  const from = stub(SupabaseClient.prototype, 'from', function (
    this: SupabaseClient,
    relation: string
  ) {
    // PostgREST converts transport errors into an error result by default.
    if (relation === 'admin_audit_log' && audit === 'reject') {
      return {
        insert: () => {
          operations.push('audit');
          return Promise.reject(new Error('private audit detail'));
        },
      };
    }
    return originalFrom.call(this, relation);
  } as typeof originalFrom);
  const errorLog = stub(console, 'error', () => {});
  const warnLog = stub(console, 'warn', () => {});
  const token =
    [
      { alg: 'HS256', typ: 'JWT' },
      { sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 },
    ]
      .map((part) => btoa(JSON.stringify(part)).replace(/=+$/, ''))
      .join('.') + '.c2lnbmF0dXJl';
  const request = (authenticated = true, body = JSON.stringify({ purgeType: 'all' })) =>
    new Request('https://function.invalid', {
      method: 'POST',
      headers: authenticated ? { authorization: `Bearer ${token}` } : {},
      body,
    });
  try {
    await import('./index.ts');
    assertExists(handler);
    const invoke = handler;
    await t.step('requires authentication and admin status before side effects', async () => {
      assertEquals((await invoke(request(false))).status, 401);
      assertEquals(operations.splice(0), []);
      isAdmin = false;
      assertEquals((await invoke(request())).status, 403);
      assertEquals(operations.splice(0), ['authenticate', 'authorize']);
      isAdmin = true;
    });
    await t.step('keeps camelCase precedence and legacy purge names', async () => {
      for (const body of [{ purge_type: 'all' }, { purgeType: 'all', purge_type: 'invalid' }]) {
        assertEquals((await invoke(request(true, JSON.stringify(body)))).status, 200);
        assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
      }
      assertEquals(
        (await invoke(request(true, '{"purgeType":"invalid","purge_type":"all"}'))).status,
        400
      );
      assertEquals(operations.splice(0), ['authenticate', 'authorize']);
    });
    await t.step('defaults malformed, primitive and empty JSON bodies to Tarkov URLs', async () => {
      expectedPayload = undefined;
      const targets = buildTarkovCacheUrls([appUrl, 'https://www.app.invalid']);
      for (const body of [
        '',
        '{',
        'null',
        'false',
        '1',
        '"text"',
        '[]',
        '{}',
        '{"purgeType":"","purge_type":false}',
      ]) {
        const response = await invoke(request(true, body));
        assertEquals(response.status, 200);
        assertEquals((await response.json()).purgeType, 'tarkov-data');
        assertEquals(files.splice(0), targets);
        const calls = operations.splice(0);
        assertEquals(calls.slice(0, 2), ['authenticate', 'authorize']);
        assertEquals(calls.at(-1), 'audit');
        assertEquals(
          calls.slice(2, -1).every((call) => call === 'purge'),
          true
        );
        assertEquals(calls.length > 3, true);
      }
      expectedPayload = { purge_everything: true };
    });
    await t.step('validates APP_URL only for Tarkov purges', async () => {
      for (const value of ['', 'invalid', 'ftp://app.invalid']) {
        appUrl = value;
        assertEquals((await invoke(request(true, '{}'))).status, 500);
        assertEquals(operations.splice(0), ['authenticate', 'authorize']);
        assertEquals((await invoke(request())).status, 200);
        assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
      }
      appUrl = 'https://app.invalid';
    });
    await t.step('dispatches Twitch tag purges and preserves their audit action', async () => {
      expectedPayload = { tags: ['promoted-twitch-config'] };
      expectedAction = 'twitch_config_cache_purge';
      const response = await invoke(request(true, '{"purge_type":"twitch-config"}'));
      assertEquals(response.status, 200);
      assertEquals((await response.json()).purgeType, 'twitch-config');
      assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
      expectedPayload = { purge_everything: true };
      expectedAction = 'cache_purge';
    });
    await t.step('records a successful purge exactly once', async () => {
      const response = await invoke(request());
      assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
      assertEquals(response.status, 200);
      const body = await response.json();
      assertEquals(body.success, true);
      assertEquals(body.auditWriteFailed, undefined);
    });
    for (const failure of ['error', 'reject'] as const) {
      const outcome = failure === 'error' ? 'returns an error' : 'rejects';
      await t.step(`reports a partial failure when the audit insert ${outcome}`, async () => {
        audit = failure;
        const logsBefore = errorLog.calls.length;
        const response = await invoke(request());
        assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
        assertEquals(response.status, 200);
        const body = await response.json();
        assertEquals(body.success, true);
        assertEquals(body.auditWriteFailed, true);
        assertEquals(JSON.stringify(body).includes('private audit detail'), false);
        assertEquals(errorLog.calls.length, logsBefore + 1);
        const [message, error] = errorLog.calls[logsBefore].args;
        assertEquals(message, '[admin-cache-purge] Failed to log audit action:');
        assertEquals(error?.message, 'private audit detail');
      });
    }
    await t.step(
      'keeps the purge error when Cloudflare and the audit write both fail',
      async () => {
        purgeSucceeds = false;
        audit = 'error';
        const response = await invoke(request());
        assertEquals(operations.splice(0), ['authenticate', 'authorize', 'purge', 'audit']);
        assertEquals(response.status, 502);
        assertEquals(await response.json(), {
          error: 'cache_purge_failed',
          code: 'cache_purge_failed',
        });
      }
    );
  } finally {
    warnLog.restore();
    errorLog.restore();
    from.restore();
    fetchMock.restore();
    serve.restore();
    env.restore();
  }
});
