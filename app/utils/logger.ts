type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type ClientLogPayload = {
  args: unknown[];
  href: string | null;
  level: LogLevel;
  timestamp: string;
};
type Logger = {
  debug: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
};
const levelPriority: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};
const FALLBACK_LOG_LEVEL: LogLevel =
  import.meta.env.MODE === 'test' ? 'warn' : import.meta.env.DEV ? 'info' : 'warn';
const MAX_LOG_ARG_LENGTH = 2000;
let cachedClientLogSinkUrl: string | null = null;
let cachedLogLevel: LogLevel | null = null;
function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && value in levelPriority;
}
const keepLogArg = (arg: unknown): unknown => arg;
const LOG_ARG_NORMALIZERS: Partial<Record<string, (arg: unknown) => unknown>> = {
  bigint: (arg) => (arg as bigint).toString(),
  boolean: keepLogArg,
  function: (arg) => `[Function ${(arg as { name: string }).name || 'anonymous'}]`,
  number: keepLogArg,
  string: (arg) => {
    const text = arg as string;
    return text.length > MAX_LOG_ARG_LENGTH ? `${text.slice(0, MAX_LOG_ARG_LENGTH)}...` : text;
  },
  undefined: keepLogArg,
};
/** Round-trips JSON-safe values; JSON over the length limit is sent as a cut string. */
const serializeLogObject = (arg: unknown): unknown => {
  try {
    const serialized = JSON.stringify(arg);
    if (typeof serialized !== 'string') {
      return String(arg);
    }
    if (serialized.length > MAX_LOG_ARG_LENGTH) {
      return `${serialized.slice(0, MAX_LOG_ARG_LENGTH)}...`;
    }
    return JSON.parse(serialized);
  } catch {
    return String(arg);
  }
};
const normalizeLogError = (error: Error) => ({
  message: error.message,
  name: error.name,
  stack: typeof error.stack === 'string' ? error.stack.slice(0, MAX_LOG_ARG_LENGTH) : undefined,
});
function normalizeLogArg(arg: unknown): unknown {
  if (arg instanceof Error) return normalizeLogError(arg);
  if (arg === null) return arg;
  const normalize = LOG_ARG_NORMALIZERS[typeof arg] ?? serializeLogObject;
  return normalize(arg);
}
const resolveClientLogSinkUrl = (): string => {
  if (cachedClientLogSinkUrl !== null) {
    return cachedClientLogSinkUrl;
  }
  const nuxtApp = tryUseNuxtApp();
  const runtimeSink = nuxtApp?.$config?.public?.clientLogSinkUrl;
  const normalizedSink = typeof runtimeSink === 'string' ? runtimeSink.trim() : '';
  cachedClientLogSinkUrl = normalizedSink;
  return cachedClientLogSinkUrl;
};
const resolveLogLevel = (): LogLevel => {
  if (cachedLogLevel !== null) return cachedLogLevel;
  const nuxtApp = tryUseNuxtApp();
  const runtimeLevel = nuxtApp?.$config?.public?.logLevel;
  const envLevel = import.meta.env.NUXT_PUBLIC_LOG_LEVEL;
  const runtimeLevelString = typeof runtimeLevel === 'string' ? runtimeLevel.trim() : undefined;
  const rawLevel = runtimeLevelString ? runtimeLevelString : envLevel;
  const normalizedLevel = typeof rawLevel === 'string' ? rawLevel.toLowerCase() : undefined;
  cachedLogLevel = isLogLevel(normalizedLevel) ? normalizedLevel : FALLBACK_LOG_LEVEL;
  return cachedLogLevel;
};
const shouldClientLog = (level: LogLevel): boolean =>
  levelPriority[level] >= levelPriority[resolveLogLevel()];
const CLIENT_LOG_MAX_PER_SESSION = 30;
const CLIENT_LOG_MAX_PER_MINUTE = 5;
const CLIENT_LOG_WINDOW_MS = 60_000;
let clientLogSessionCount = 0;
let clientLogWindowTimestamps: number[] = [];
const canSendClientLog = (): boolean => {
  if (clientLogSessionCount >= CLIENT_LOG_MAX_PER_SESSION) {
    return false;
  }
  const now = Date.now();
  clientLogWindowTimestamps = clientLogWindowTimestamps.filter(
    (ts) => now - ts < CLIENT_LOG_WINDOW_MS
  );
  if (clientLogWindowTimestamps.length >= CLIENT_LOG_MAX_PER_MINUTE) {
    return false;
  }
  clientLogWindowTimestamps.push(now);
  clientLogSessionCount++;
  return true;
};
const canSendToClientSink = (level: LogLevel): boolean => {
  // Nitro folds `typeof window` to a constant, and esbuild warns when it leads a logical chain.
  if (typeof window === 'undefined') return false;
  return import.meta.env.MODE !== 'test' && shouldClientLog(level);
};
const buildClientLogPayload = (level: LogLevel, args: unknown[]): ClientLogPayload => ({
  args: args.map((arg) => normalizeLogArg(arg)),
  href: window.location.href || null,
  level,
  timestamp: new Date().toISOString(),
});
const canUseSendBeacon = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function';
const postClientLog = (sinkUrl: string, body: string): void => {
  if (canUseSendBeacon()) {
    const blob = new Blob([body], { type: 'application/json' });
    navigator.sendBeacon(sinkUrl, blob);
    return;
  }
  void fetch(sinkUrl, {
    body,
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    method: 'POST',
  }).catch(() => undefined);
};
const sendClientLog = (level: LogLevel, args: unknown[]): void => {
  if (!canSendToClientSink(level)) {
    return;
  }
  const sinkUrl = resolveClientLogSinkUrl();
  if (!sinkUrl || !canSendClientLog()) {
    return;
  }
  postClientLog(sinkUrl, JSON.stringify(buildClientLogPayload(level, args)));
};
export const logger: Logger = {
  debug: (...args: unknown[]) => {
    if (shouldClientLog('debug')) console.debug(...args);
  },
  error: (...args: unknown[]) => {
    console.error(...args);
    sendClientLog('error', args);
  },
  info: (...args: unknown[]) => {
    if (shouldClientLog('info')) console.info(...args);
  },
  warn: (...args: unknown[]) => {
    if (shouldClientLog('warn')) console.warn(...args);
    sendClientLog('warn', args);
  },
};
