type Limiter = { limit(input: { key: string }): Promise<{ success: boolean }> };
type Env = Record<'PROFILE' | 'TEAM' | 'NAMES', Limiter>;
const selectLimiter = (path: string, env: Env): Limiter | undefined => {
  switch (path) {
    case '/profile':
      return env.PROFILE;
    case '/team':
      return env.TEAM;
    case '/names':
      return env.NAMES;
  }
};
const validKey = (key: string) => key.length > 0 && key.length <= 256;
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const limiter = selectLimiter(new URL(request.url).pathname, env);
    if (!limiter || request.method !== 'POST') return new Response(null, { status: 404 });
    const key = await request.text();
    if (!validKey(key)) return new Response(null, { status: 400 });
    const { success } = await limiter.limit({ key });
    return Response.json({ success });
  },
};
