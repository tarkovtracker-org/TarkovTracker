type AbuseService = { fetch(request: Request): Promise<Response> };
const ipRoutes = new Map([
  ['shared-profile-rate', { route: 'profile', start: 'shared-profile:ip:' }],
  ['team-members-rate', { route: 'team', start: 'team-members:ip:' }],
  ['tarkov-dev-account-names-rate', { route: 'names', start: 'names:ip:' }],
]);
export const pagesAbuseService = (event: unknown): AbuseService | undefined => {
  const context = (
    event as { context?: { cloudflare?: { env?: { PAGES_ABUSE?: AbuseService } } } } | undefined
  )?.context;
  return context?.cloudflare?.env?.PAGES_ABUSE;
};
const ipRoute = (prefix: string, key: string) => {
  const policy = ipRoutes.get(prefix);
  return policy && key.startsWith(policy.start) ? policy.route : null;
};
const readDecision = async (response: Response): Promise<boolean> => {
  if (response.status !== 200) throw new Error(`Pages abuse service returned ${response.status}`);
  const data = (await response.json()) as { success?: unknown };
  if (typeof data.success !== 'boolean') throw new Error('Invalid Pages abuse decision');
  return data.success;
};
// Only an explicit native decision is authoritative. A missing service, mismatched
// policy or transport failure must leave the original limiter in control.
export const nativeIpDecision = async (
  service: AbuseService,
  prefix: string,
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean | null> => {
  if (limit !== 120 || windowMs !== 60_000) return null;
  const route = ipRoute(prefix, key);
  if (!route) return null;
  const request = new Request(`https://pages-abuse/${route}`, {
    method: 'POST',
    body: key,
    signal: AbortSignal.timeout(1000),
  });
  return readDecision(await service.fetch(request));
};
