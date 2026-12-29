import { assertEquals } from 'jsr:@std/assert@1.0.19';
import { stub } from 'jsr:@std/testing@1.0.19/mock';
Deno.test('malformed bearer tokens are rejected with 401', async (t) => {
  const env = stub(Deno.env, 'get', (name) =>
    name === 'SUPABASE_URL' ? 'https://supabase.invalid' : 'isolated-test-key'
  );
  try {
    const { authenticateUser } = await import('./auth.ts');
    for (const token of ['garbage', 'not.a.jwt', 'abcd.abcd.abcd']) {
      await t.step(token, async () => {
        const req = new Request('https://functions.invalid/', {
          headers: { Authorization: `Bearer ${token}` },
        });
        assertEquals(await authenticateUser(req), {
          error: 'Invalid authentication token',
          status: 401,
        });
      });
    }
  } finally {
    env.restore();
  }
});
