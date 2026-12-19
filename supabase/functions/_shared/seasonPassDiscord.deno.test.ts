import { stub } from 'jsr:@std/testing@1.0.19/mock';
import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.19';
import { drainPassRoles, type PassRoleJob } from './seasonPassDiscord.ts';
function job(id: number): PassRoleJob {
  return {
    discord_id: String(id),
    claim_token: 'lease-' + id,
    user_id: 'buyer-' + id,
    tier: 'timmy',
  };
}
Deno.test('full batches use two RPCs each, bound the burst and drain a partial tail', async () => {
  let calls = 0;
  let active = 0;
  let peak = 0;
  const batches = [25, 25, 3];
  const result = await drainPassRoles({
    claim: () => {
      calls++;
      return Promise.resolve(Array.from({ length: batches.shift() ?? 0 }, (_, i) => job(i)));
    },
    apply: async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
    },
    finish: (outcomes) => {
      calls++;
      assertEquals(
        outcomes.every((row) => row.success),
        true
      );
      return Promise.resolve(0);
    },
  });
  assertEquals(result, { succeeded: 53, failed: 0, more: false });
  assertEquals(calls, 6);
  assertEquals(peak, 5);
});
Deno.test('unlink during grant prompts compensating removal even for a short batch', async () => {
  const grants: (string | null)[] = [];
  const original = job(1);
  const cleanup = { ...original, claim_token: 'replacement', user_id: null, tier: null };
  const result = await drainPassRoles({
    claim: () => Promise.resolve([grants.length ? cleanup : original]),
    apply: (_, tier) => Promise.resolve(void grants.push(tier)),
    finish: ([outcome]) => {
      assertEquals(
        outcome.claim_token,
        grants.length === 1 ? original.claim_token : cleanup.claim_token
      );
      return Promise.resolve(grants.length === 1 ? 1 : 0);
    },
  });
  assertEquals(grants, ['timmy', null]);
  assertEquals(result, { succeeded: 1, failed: 0, more: false });
});
Deno.test(
  'records each member outcome independently and propagates acknowledgement failures',
  async () => {
    const result = await drainPassRoles({
      claim: () => Promise.resolve([job(1), job(2)]),
      apply: (id) => {
        if (id === '1') throw new Error('retry');
        return Promise.resolve();
      },
      finish: (rows) => {
        assertEquals(
          rows.map((r) => r.success),
          [false, true]
        );
        return Promise.resolve(0);
      },
    });
    assertEquals(result, { succeeded: 1, failed: 1, more: false });
    await assertRejects(
      () =>
        drainPassRoles({
          claim: () => Promise.resolve([job(1)]),
          apply: () => Promise.resolve(),
          finish: () => {
            throw new Error('database unavailable');
          },
        }),
      Error,
      'database unavailable'
    );
  }
);
Deno.test('persistent backlog returns a continuation signal at the per-run cap', async () => {
  const result = await drainPassRoles({
    claim: () => Promise.resolve(Array.from({ length: 25 }, (_, i) => job(i))),
    apply: () => Promise.resolve(),
    finish: () => Promise.resolve(0),
  });
  assertEquals(result, { succeeded: 125, failed: 0, more: true });
});
Deno.test(
  'worker rejects incomplete or overlapping role configuration before claiming jobs',
  async () => {
    let handler!: (request: Request) => Promise<Response>;
    const config: Record<string, string> = {
      SUPABASE_URL: 'http://localhost:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'fixture',
      DISCORD_BOT_TOKEN: 'test',
      DISCORD_GUILD_ID: '1',
      DISCORD_SUPPORTER_ROLE_ID: '2',
      DISCORD_SCAV_ROLE_ID: '3',
      DISCORD_CHAD_ROLE_ID: '4',
    };
    let calls = 0;
    const logs: string[] = [];
    using _log = stub(console, 'error', (...args: unknown[]) => {
      logs.push(args.join(' '));
    });
    using _env = stub(Deno.env, 'get', (name) => config[name]);
    using _serve = stub(Deno, 'serve', ((callback: typeof handler) => {
      handler = callback;
      return {};
    }) as typeof Deno.serve);
    using _fetch = stub(globalThis, 'fetch', () => {
      calls++;
      return Promise.resolve(Response.json([]));
    });
    await import('../season-pass-discord-reconcile/index.ts');
    const run = () =>
      handler(
        new Request('http://localhost', {
          method: 'POST',
          headers: { authorization: 'Bearer fixture' },
        })
      );
    assertEquals((await run()).status, 503);
    config.DISCORD_TIMMY_ROLE_ID = '2';
    assertEquals((await run()).status, 503);
    config.DISCORD_TIMMY_ROLE_ID = '5';
    config.DISCORD_GUILD_ID = 'invalid-guild';
    assertEquals((await run()).status, 503);
    assertEquals(calls, 0);
    assertEquals(logs.length, 3);
    assertEquals(logs[0].includes('DISCORD_TIMMY_ROLE_ID'), true);
    assertEquals(logs[1].includes('DISCORD_SUPPORTER_ROLE_ID'), true);
    assertEquals(logs[2].includes('DISCORD_GUILD_ID'), true);
    assertEquals(logs.join('').includes('invalid-guild'), false);
    config.DISCORD_GUILD_ID = '1';
    config.DISCORD_BOT_TOKEN = ' padded-token ';
    assertEquals((await run()).status, 503);
    assertEquals(calls, 0);
    assertEquals(logs[3].includes('DISCORD_BOT_TOKEN'), true);
    assertEquals(logs[3].includes('padded-token'), false);
    config.DISCORD_BOT_TOKEN = 'test';
    assertEquals((await run()).status, 200);
    assertEquals(calls, 1);
  }
);
