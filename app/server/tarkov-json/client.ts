import { $fetch } from 'ofetch';
import { useRuntimeConfig } from '#imports';
import { isJsonRecord } from '@/server/tarkov-json/records';
import { createLogger } from '@/server/utils/logger';
import { TARKOVTRACKER_USER_AGENT } from '@/server/utils/userAgent';
import type { ValidGameMode } from '@/server/utils/tarkov-cache-config';
const logger = createLogger('TarkovJson');
export type TarkovJsonLogger = Pick<typeof logger, 'error' | 'warn'>;
const TARKOV_JSON_BASE_URL = 'https://json.tarkov.dev';
// ponytail: budget kept under Cloudflare's 100s origin limit so a slow upstream
// fails fast (502 the client retries) instead of a 524. Worst case per route:
// 2 legs (base + lang/en) x (MAX_RETRIES x TIMEOUT + backoff) + overlay ~= 55s.
export const DEFAULT_TIMEOUT_MS = 12000;
export const DEFAULT_MAX_RETRIES = 2;
export type TarkovJsonEndpoint =
  'barters' | 'crafts' | 'hideout' | 'items' | 'maps' | 'season' | 'tasks' | 'traders';
export type TarkovJsonEnvelope<T = unknown> = {
  data: T;
  translations?: string[];
};
type TarkovJsonRequest = {
  headers: Record<string, string>;
  timeout: number;
  retry: number;
};
type TarkovJsonFetcherRequest = <T = unknown>(
  url: string,
  request: TarkovJsonRequest
) => Promise<T>;
type TarkovJsonDependencies = {
  fetcher?: TarkovJsonFetcherRequest;
  logger?: TarkovJsonLogger;
  sleep?: (ms: number) => Promise<void>;
};
export type TarkovJsonOptions = {
  gameMode?: ValidGameMode;
  lang?: string;
  neutral?: boolean;
  baseUrl?: string;
  maxRetries?: number;
  timeoutMs?: number;
  deps?: TarkovJsonDependencies;
};
export const buildPath = (
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions,
  lang?: string
) => {
  const gameMode = options.gameMode ?? 'regular';
  return `${gameMode}/${endpoint}${lang ? `_${lang}` : ''}`;
};
function validateEnvelope<T>(payload: unknown, path: string): TarkovJsonEnvelope<T> {
  if (!isJsonRecord(payload) || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: missing data`);
  }
  if (payload.data === null || payload.data === undefined) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: missing data`);
  }
  const translations = payload.translations;
  if (translations !== undefined && !Array.isArray(translations)) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: translations is not an array`);
  }
  return payload as TarkovJsonEnvelope<T>;
}
function normalizeBaseUrl(value: string | undefined): string {
  const baseUrl = value?.trim().replace(/\/+$/, '');
  return baseUrl || TARKOV_JSON_BASE_URL;
}
function getRuntimeBaseUrl(): string | undefined {
  try {
    const runtimeConfig = useRuntimeConfig();
    return typeof runtimeConfig.tarkovJsonBaseUrl === 'string'
      ? runtimeConfig.tarkovJsonBaseUrl
      : undefined;
  } catch {
    return undefined;
  }
}
function resolveBaseUrl(options: TarkovJsonOptions): string {
  return normalizeBaseUrl(options.baseUrl || getRuntimeBaseUrl());
}
export async function fetchEnvelope<T>(
  path: string,
  options: TarkovJsonOptions
): Promise<TarkovJsonEnvelope<T>> {
  const fetcher = options.deps?.fetcher ?? ($fetch as TarkovJsonFetcherRequest);
  const fetcherLogger = resolveLogger(options);
  const sleep =
    options.deps?.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const maxRetries = Number.isFinite(options.maxRetries)
    ? Math.max(1, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES))
    : DEFAULT_MAX_RETRIES;
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.max(1000, Math.floor(options.timeoutMs ?? DEFAULT_TIMEOUT_MS))
    : DEFAULT_TIMEOUT_MS;
  const url = `${resolveBaseUrl(options)}/${path}`;
  const cacheKey = `${url}|${timeoutMs}|${maxRetries}`;
  const existing = inFlightEnvelopeFetches.get(cacheKey);
  if (existing) {
    return validateEnvelope<T>(await existing, path);
  }
  const fetchPromise = fetchEnvelopePayload(url, path, {
    fetcher,
    fetcherLogger,
    maxRetries,
    sleep,
    timeoutMs,
  });
  inFlightEnvelopeFetches.set(cacheKey, fetchPromise);
  try {
    return validateEnvelope<T>(await fetchPromise, path);
  } finally {
    if (inFlightEnvelopeFetches.get(cacheKey) === fetchPromise) {
      inFlightEnvelopeFetches.delete(cacheKey);
    }
  }
}
const inFlightEnvelopeFetches = new Map<string, Promise<unknown>>();
async function fetchEnvelopePayload(
  url: string,
  path: string,
  options: {
    fetcher: TarkovJsonFetcherRequest;
    fetcherLogger: TarkovJsonLogger;
    maxRetries: number;
    sleep: (ms: number) => Promise<void>;
    timeoutMs: number;
  }
): Promise<unknown> {
  const { fetcher, fetcherLogger, maxRetries, sleep, timeoutMs } = options;
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fetcher<unknown>(url, {
        headers: { Accept: 'application/json', 'User-Agent': TARKOVTRACKER_USER_AGENT },
        timeout: timeoutMs,
        retry: 0,
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const isLastAttempt = attempt === maxRetries;
      if (isLastAttempt) {
        fetcherLogger.error(`[TarkovJson] All ${maxRetries} attempts failed`, {
          error: lastError,
          path,
        });
      } else {
        const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        fetcherLogger.warn(
          `[TarkovJson] Attempt ${attempt}/${maxRetries} failed, retrying in ${delayMs}ms`,
          { error: lastError, path }
        );
        await sleep(delayMs);
      }
      continue;
    }
  }
  throw lastError || new Error(`Failed to fetch ${path}`);
}
export const resolveLogger = (options: TarkovJsonOptions): TarkovJsonLogger =>
  options.deps?.logger ?? logger;
