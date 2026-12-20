import { AsyncLocalStorage } from 'node:async_hooks';
import { useRuntimeConfig } from '#imports';
export const serverLogContext = new AsyncLocalStorage<{
  waitUntil(task: Promise<unknown>): void;
}>();
type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type ServerLogPayload = {
  args: unknown[];
  level: LogLevel;
  source: string;
  timestamp: string;
};
const levelPriority: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};
const LOG_PAYLOAD_ARG_MAX_LENGTH = 4000;
const rawLogLevel = process.env.LOG_LEVEL?.toLowerCase();
const configuredLevel: LogLevel | undefined = isLogLevel(rawLogLevel) ? rawLogLevel : undefined;
const isDevelopment = process.env.NODE_ENV === 'development';
const LOG_LEVEL: LogLevel = configuredLevel ?? (isDevelopment ? 'info' : 'warn');
let cachedLogSinkUrl = '';
let hasResolvedSinkUrl = false;
function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && value in levelPriority;
}
function shouldServerLog(level: LogLevel): boolean {
  return levelPriority[level] >= levelPriority[LOG_LEVEL];
}
// This module also runs in the standalone precompute scripts (scripts/precompute), so it must
// not import the client logger, which reads Vite's import.meta.env when it loads.
const keepLogArg = (arg: unknown): unknown => arg;
const LOG_ARG_NORMALIZERS: Partial<Record<string, (arg: unknown) => unknown>> = {
  bigint: (arg) => (arg as bigint).toString(),
  boolean: keepLogArg,
  function: (arg) => `[Function ${(arg as { name: string }).name || 'anonymous'}]`,
  number: keepLogArg,
  string: (arg) => {
    const text = arg as string;
    return text.length > LOG_PAYLOAD_ARG_MAX_LENGTH
      ? `${text.slice(0, LOG_PAYLOAD_ARG_MAX_LENGTH)}...`
      : text;
  },
  undefined: keepLogArg,
};
const roundTripLogObject = (arg: unknown): unknown => {
  try {
    return JSON.parse(JSON.stringify(arg));
  } catch {
    return String(arg);
  }
};
const normalizeLogError = (error: Error) => ({
  message: error.message,
  name: error.name,
  stack: typeof error.stack === 'string' ? error.stack.slice(0, LOG_PAYLOAD_ARG_MAX_LENGTH) : null,
});
function normalizeLogArg(arg: unknown): unknown {
  if (arg instanceof Error) return normalizeLogError(arg);
  if (arg === null) return arg;
  const normalize = LOG_ARG_NORMALIZERS[typeof arg] ?? roundTripLogObject;
  return normalize(arg);
}
function resolveLogSinkUrl(): string {
  if (hasResolvedSinkUrl) {
    return cachedLogSinkUrl;
  }
  hasResolvedSinkUrl = true;
  try {
    const runtimeConfig = useRuntimeConfig();
    const runtimeSink = runtimeConfig?.logSinkUrl;
    if (typeof runtimeSink === 'string' && runtimeSink.trim().length > 0) {
      const normalizedRuntimeSink = normalizeFetchTargetUrl(runtimeSink.trim());
      if (normalizedRuntimeSink) {
        cachedLogSinkUrl = normalizedRuntimeSink;
        return cachedLogSinkUrl;
      }
    }
  } catch {
    cachedLogSinkUrl = '';
  }
  return cachedLogSinkUrl;
}
function normalizeFetchTargetUrl(value: string): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}
function sendServerLog(level: LogLevel, source: string, args: unknown[]): void {
  const sinkUrl = resolveLogSinkUrl();
  if (!sinkUrl) {
    return;
  }
  const payload: ServerLogPayload = {
    args: args.map((arg) => normalizeLogArg(arg)),
    level,
    source,
    timestamp: new Date().toISOString(),
  };
  try {
    const delivery = fetch(sinkUrl, {
      body: JSON.stringify(payload),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(5000),
    }).catch(() => undefined);
    serverLogContext.getStore()?.waitUntil(delivery);
  } catch {
    // Transport or context failures must never affect the response.
  }
}
export const createLogger = (tag: string) => {
  return {
    debug: (...args: unknown[]) => {
      if (shouldServerLog('debug')) {
        console.debug(`[${tag}:debug]`, ...args);
        sendServerLog('debug', tag, args);
      }
    },
    error: (...args: unknown[]) => {
      console.error(`[${tag}]`, ...args);
      sendServerLog('error', tag, args);
    },
    info: (...args: unknown[]) => {
      if (shouldServerLog('info')) {
        console.info(`[${tag}]`, ...args);
        sendServerLog('info', tag, args);
      }
    },
    warn: (...args: unknown[]) => {
      if (shouldServerLog('warn')) {
        console.warn(`[${tag}]`, ...args);
        sendServerLog('warn', tag, args);
      }
    },
  };
};
export const logger = createLogger('Server');
