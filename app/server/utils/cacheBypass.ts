import { getQuery } from 'h3';
import { useRuntimeConfig } from '#imports';
import type { H3Event } from 'h3';
function isTruthyFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    if (value.length === 0) return false;
    return isTruthyFlag(value[0]);
  }
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'y', 'on'].includes(value.toLowerCase());
}
export function shouldBypassCache(event: H3Event): boolean {
  const config = useRuntimeConfig(event);
  const bypassEnabled =
    config.publicCacheBypassEnabled === true ||
    String(config.publicCacheBypassEnabled) === 'true' ||
    process.env.NUXT_CACHE_BYPASS_ENABLED === 'true';
  if (!bypassEnabled) return false;
  const headerValue =
    event.node?.req?.headers?.['x-bypass-cache'] ?? event.node?.req?.headers?.['x-cache-bypass'];
  if (isTruthyFlag(headerValue)) return true;
  const query = getQuery(event);
  if (isTruthyFlag(query?.nocache)) return true;
  if (isTruthyFlag(query?.cacheBust)) return true;
  return false;
}
