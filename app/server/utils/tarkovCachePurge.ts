import { readErrorBodySnippet } from '@/server/utils/fetchWithTimeout';
import type { H3Event } from 'h3';
import { normalizeSupabaseUrl } from '~/server/utils/adminSupabase';
import { createLogger } from '~/server/utils/logger';
const logger = createLogger('TarkovCacheMeta');
async function readRows<T>(url: URL, serviceKey: string, signal: AbortSignal): Promise<T[] | null> {
  const response = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/json',
    },
    signal,
  });
  if (!response.ok) {
    logger.error('Non-OK response from Supabase.', {
      url: url.toString(),
      status: response.status,
      body: await readErrorBodySnippet(response),
    });
    return null;
  }
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) {
    logger.error('Expected array response from Supabase.', { url: url.toString() });
    return null;
  }
  return rows as T[];
}
async function readLegacyPurge(supabaseUrl: string, serviceKey: string, signal: AbortSignal) {
  const url = new URL(`${supabaseUrl}/rest/v1/admin_audit_log`);
  url.searchParams.set('select', 'created_at,details');
  url.searchParams.set('action', 'eq.cache_purge');
  url.searchParams.set('order', 'created_at.desc.nullslast');
  url.searchParams.set('details', 'cs.{"success":true}');
  url.searchParams.set('limit', '1');
  const rows = await readRows<{
    created_at?: string | null;
    details?: { success?: boolean } | null;
  }>(url, serviceKey, signal);
  return rows?.find((row) => row?.details?.success === true)?.created_at ?? null;
}
async function readLastPurge(supabaseUrl: string, serviceKey: string, signal: AbortSignal) {
  const url = new URL(`${supabaseUrl}/rest/v1/app_settings`);
  url.searchParams.set('select', 'value');
  url.searchParams.set('key', 'eq.tarkov_cache_purge');
  const rows = await readRows<{ value?: { lastPurgeAt?: unknown } }>(url, serviceKey, signal);
  // Older databases have the settings table but lack the backfilled row.
  if (rows?.length === 0) return readLegacyPurge(supabaseUrl, serviceKey, signal);
  const timestamp = rows?.[0]?.value?.lastPurgeAt;
  return typeof timestamp === 'string' ? timestamp : null;
}
export async function readTarkovCacheMeta(event: H3Event) {
  const config = useRuntimeConfig(event);
  const supabaseUrl = normalizeSupabaseUrl(config.supabaseUrl);
  const serviceKey =
    typeof config.supabaseServiceKey === 'string' ? config.supabaseServiceKey.trim() : '';
  if (!supabaseUrl || !serviceKey) {
    logger.warn('Supabase not configured - skipping cache meta lookup');
    return { data: { lastPurgeAt: null } };
  }
  const timeoutMs = 2500;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return { data: { lastPurgeAt: await readLastPurge(supabaseUrl, serviceKey, signal) } };
  } catch (error) {
    if (signal.aborted) {
      logger.warn(`Cache meta request timed out after ${timeoutMs}ms.`);
      return {
        data: { lastPurgeAt: null },
        error: `Cache meta request timed out after ${timeoutMs}ms.`,
      };
    }
    logger.error('Error reading cache metadata from Supabase.', { error });
    return { data: { lastPurgeAt: null } };
  }
}
