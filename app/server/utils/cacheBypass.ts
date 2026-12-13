import { getQuery } from 'h3';
import { useRuntimeConfig } from '#imports';
import type { H3Event } from 'h3';
function isTruthyFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return isTruthyFlag(value[0]);
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'y', 'on'].includes(value.toLowerCase());
}
function bypassEnabled(event: H3Event): boolean {
  const { publicCacheBypassEnabled } = useRuntimeConfig(event);
  return (
    String(publicCacheBypassEnabled) === 'true' || process.env.NUXT_CACHE_BYPASS_ENABLED === 'true'
  );
}
export function shouldBypassCache(event: H3Event): boolean {
  if (!bypassEnabled(event)) return false;
  const headers = event.node?.req?.headers;
  if (isTruthyFlag(headers?.['x-bypass-cache'] ?? headers?.['x-cache-bypass'])) return true;
  const query = getQuery(event);
  return [query?.nocache, query?.cacheBust].some(isTruthyFlag);
}
