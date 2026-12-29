import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.19';
import { stub } from 'jsr:@std/testing@1.0.19/mock';
import { AuthClient } from 'npm:@supabase/supabase-js@2';
const jwtPart = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const requestFor = (token: string) =>
  new Request('https://functions.invalid/', { headers: { Authorization: `Bearer ${token}` } });
Deno.test('malformed bearer tokens are rejected with 401 without contacting auth', async (t) => {
  const env = stub(Deno.env, 'get', (name) =>
    name === 'SUPABASE_URL' ? 'https://supabase.invalid' : 'isolated-test-key'
  );
  const { authenticateUser } = await import('./auth.ts');
  env.restore();
  const header = jwtPart({ alg: 'HS256' });
  const payload = jwtPart({ sub: 'unverified', exp: 4_000_000_000 });
  const getClaims = stub(AuthClient.prototype, 'getClaims', () =>
    Promise.reject(new Error('Malformed tokens must not reach the verifier'))
  );
  try {
    for (const token of [
      'garbage',
      'not.a.jwt',
      'abcd.abcd.abcd',
      `${header}.${jwtPart(null)}.c2ln`,
      `${jwtPart({ alg: 42 })}.${payload}.c2ln`,
      `${header}.${payload}.a`,
    ]) {
      await t.step(token, async () => {
        assertEquals(await authenticateUser(requestFor(token)), {
          error: 'Invalid authentication token',
          status: 401,
        });
      });
    }
    assertEquals(getClaims.calls.length, 0);
  } finally {
    getClaims.restore();
  }
  const unavailable = stub(AuthClient.prototype, 'getClaims', () =>
    Promise.reject(new Error('Auth verifier unavailable'))
  );
  try {
    await assertRejects(
      () => authenticateUser(requestFor(`${header}.${payload}.c2ln`)),
      Error,
      'Auth verifier unavailable'
    );
    assertEquals(unavailable.calls.length, 1);
  } finally {
    unavailable.restore();
  }
});
