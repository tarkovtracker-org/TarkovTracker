import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.19';
import { stub } from 'jsr:@std/testing@1.0.19/mock';
const userId = '00000000-0000-0000-0000-000000000204';
const invalidToken = { error: 'Invalid authentication token', status: 401 };
const invalidHeader = { error: 'Missing or invalid authorization header', status: 401 };
const encode = (value: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const jsonPart = (value: unknown) => encode(JSON.stringify(value));
const request = (authorization?: string) =>
  new Request('https://functions.invalid/', {
    headers: authorization === undefined ? {} : { Authorization: authorization },
  });
Deno.test('Edge authentication rejects malformed tokens without masking verification failures', async (t) => {
  const env = stub(
    Deno.env,
    'get',
    (name) => name === 'SUPABASE_URL' ? 'https://supabase.invalid' : 'isolated-test-key',
  );
  let authCalls = 0;
  let responseStatus = 200;
  let invalidJwks = false;
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const keyId = 'synthetic-signing-key';
  let jwksCalls = 0;
  const fetchMock = stub(globalThis, 'fetch', (input, init) => {
    const req = new Request(input, init);
    if (req.url === 'https://supabase.invalid/auth/v1/user') {
      authCalls++;
      return Promise.resolve(Response.json(
        responseStatus === 200 ? { id: userId } : { message: 'Invalid token' },
        { status: responseStatus },
      ));
    }
    if (req.url === 'https://supabase.invalid/auth/v1/.well-known/jwks.json') {
      jwksCalls++;
      return Promise.resolve(
        Response.json({ keys: invalidJwks ? {} : [{ ...jwk, kid: keyId, alg: 'ES256' }] }),
      );
    }
    return Promise.reject(new Error(`Unexpected test request ${req.url}`));
  });
  try {
    const { authenticateUser } = await import('./auth.ts');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const claims = { sub: userId, exp, email: 'test@example.invalid' };
    const header = jsonPart({ alg: 'HS256', typ: 'JWT' });
    const payload = jsonPart(claims);
    const signature = 'c2lnbmF0dXJl';
    const jwt = (h: string, p: string, s = signature) => `${h}.${p}.${s}`;
    const bearer = (token: string) => request(`Bearer ${token}`);
    await t.step(
      'missing or invalid authorization headers keep their existing response',
      async () => {
        for (
          const value of [
            undefined,
            '',
            'Bearer',
            'Basic garbage',
            `Bearer ${jwt(header, payload)} extra`,
          ]
        ) {
          assertEquals(await authenticateUser(request(value)), invalidHeader);
        }
      },
    );
    const malformed = [
      ['not a JWT', 'garbage'],
      ['malformed JWT', 'not.a.jwt'],
      ['original invalid UTF-8 regression', 'abcd.abcd.abcd'],
      ['invalid UTF-8 in header', jwt('_w', payload)],
      ['invalid UTF-8 in payload', jwt(header, '_w')],
      ['invalid JSON in header', jwt(encode('{'), payload)],
      ['invalid JSON in payload', jwt(header, encode('{'))],
      ['UTF-8 BOM in JSON', jwt(header, encode('\uFEFF{}'))],
      ['null header', jwt(jsonPart(null), payload)],
      ['array header', jwt(jsonPart([]), payload)],
      ['null payload', jwt(header, jsonPart(null))],
      ['array payload', jwt(header, jsonPart([]))],
      ['numeric algorithm', jwt(jsonPart({ alg: 42 }), payload)],
      ['invalid key ID', jwt(jsonPart({ alg: 'ES256', kid: {} }), payload)],
      ['missing algorithm', jwt(jsonPart({}), payload)],
      ['missing signature', jwt(header, payload, '')],
      ['illegal signature characters', jwt(header, payload, 'a+b')],
      ['impossible base64url length', jwt(header, payload, 'a')],
      ['extra segment', `${jwt(header, payload)}.extra`],
    ];
    await t.step('malformed JWTs return 401 without any auth or JWKS request', async () => {
      for (const [label, token] of malformed) {
        assertEquals(await authenticateUser(bearer(token)), invalidToken, label);
      }
      assertEquals(authCalls, 0);
      assertEquals(jwksCalls, 0);
    });
    await t.step('legacy symmetric tokens still require a successful Auth response', async () => {
      const token = jwt(header, payload);
      const result = await authenticateUser(bearer(token));
      if ('error' in result) throw new Error('Expected successful authentication');
      assertEquals(result.user, { id: userId, email: claims.email });
      assertEquals(result.claims, claims);
      assertEquals(authCalls, 1);
      assertEquals(await authenticateUser(bearer(jwt(header, jsonPart({ exp })))), invalidToken);
      assertEquals(authCalls, 2);
      responseStatus = 401;
      assertEquals(await authenticateUser(bearer(token)), invalidToken);
      assertEquals(authCalls, 3);
    });
    await t.step('expired token is rejected before Auth lookup', async () => {
      assertEquals(
        await authenticateUser(bearer(jwt(header, jsonPart({ ...claims, exp: exp - 7200 })))),
        invalidToken,
      );
      assertEquals(authCalls, 3);
    });
    const signedHeader = jsonPart({ alg: 'ES256', kid: keyId });
    const signedInput = `${signedHeader}.${payload}`;
    const signedBytes = new Uint8Array(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        keyPair.privateKey,
        new TextEncoder().encode(signedInput),
      ),
    );
    const signaturePart = (bytes: Uint8Array) =>
      btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(
        /=+$/,
        '',
      );
    await t.step('valid asymmetric token is verified and tampering returns 401', async () => {
      const token = `${signedInput}.${signaturePart(signedBytes)}`;
      const result = await authenticateUser(bearer(token));
      if ('error' in result) throw new Error('Expected successful authentication');
      assertEquals(result.user.id, userId);
      assertEquals(jwksCalls, 1);
      const tampered = new Uint8Array(signedBytes);
      tampered[0] ^= 1;
      assertEquals(
        await authenticateUser(bearer(`${signedInput}.${signaturePart(tampered)}`)),
        invalidToken,
      );
      assertEquals(authCalls, 3);
    });
    await t.step('unsupported asymmetric algorithm is rejected', async () => {
      assertEquals(
        await authenticateUser(bearer(jwt(jsonPart({ alg: 'unsupported', kid: keyId }), payload))),
        invalidToken,
      );
    });
    await t.step('unexpected JWKS errors are not converted to 401', async () => {
      invalidJwks = true;
      const unknownKey = jsonPart({ alg: 'ES256', kid: 'unknown-key' });
      await assertRejects(() => authenticateUser(bearer(jwt(unknownKey, payload))), TypeError);
      assertEquals(jwksCalls, 2);
    });
  } finally {
    fetchMock.restore();
    env.restore();
  }
});
