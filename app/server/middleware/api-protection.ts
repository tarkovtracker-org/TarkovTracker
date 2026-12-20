import {
  createError,
  defineEventHandler,
  getRequestHeader,
  getRequestURL,
  setResponseHeader,
  setResponseStatus,
} from 'h3';
import ipaddr from 'ipaddr.js';
import { useRuntimeConfig } from '#imports';
import { createLogger } from '@/server/utils/logger';
import { getClientAddress } from '@/server/utils/requestIdentity';
import type { H3Event } from 'h3';
const logger = createLogger('ApiProtection');
interface ApiProtectionSettings {
  allowedHosts?: string;
  trustedIpRanges?: string;
  requireAuth?: boolean;
  publicRoutes?: string;
  trustProxy?: boolean;
}
export interface ApiProtectionConfig {
  apiProtection?: ApiProtectionSettings;
  public?: {
    appUrl?: string;
  };
}
type IpAddress = ipaddr.IPv4 | ipaddr.IPv6;
type AuthUser = { id: string; email?: string };
type SupabaseAuthConfig = { supabaseUrl?: unknown; supabaseAnonKey?: unknown };
type ApiProtectionPolicy = {
  isDevelopment: boolean;
  allowedHosts: string[];
  trustedIpRanges: string[];
  trustProxy: boolean | undefined;
  requireAuth: boolean;
  publicRoutes: string[];
};
type RequestLogContext = { pathname: string; clientIp: string | null };
const DEFAULT_PUBLIC_ROUTES: readonly string[] = [
  '/api/tarkov/*',
  '/api/tarkov-dev/profile',
  '/api/tarkov-dev/account-names',
  '/api/changelog',
  '/api/contributors',
  '/api/profile/*',
  '/api/streamer/*',
];
const DEFAULT_PRODUCTION_HOSTS: readonly string[] = ['tarkovtracker.org', 'www.tarkovtracker.org'];
const MAX_PREFIX_LENGTH = { ipv4: 32, ipv6: 128 } as const;
const AUTH_VALIDATION_TIMEOUT_MS = 5000;
function parseCommaSeparated(value: string | undefined): string[] {
  return (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
function routeMatchesPattern(route: string, pattern: string): boolean {
  if (pattern.endsWith('/*')) {
    const prefix = pattern.slice(0, -1); // Remove the '*', keep the '/'
    return route.startsWith(prefix) || route === pattern.slice(0, -2);
  }
  return route === pattern;
}
function isPublicRoute(pathname: string, publicRoutes: string[]): boolean {
  return publicRoutes.some((pattern) => routeMatchesPattern(pathname, pattern));
}
// These browser endpoints are public by design and enforce their own rate limits.
const INVARIANT_PUBLIC_ROUTES = ['/api/security/tarkov-verify', '/api/tarkov-dev/account-names'];
function isAlwaysProtectedRoute(_pathname: string): boolean {
  return false;
}
// `ip` or `ip/prefix`; more than one slash or an empty address never matches.
function splitIpRange(range: string): { rangeIp: string; prefix: string | undefined } | null {
  const [rangeIp, prefix, ...extra] = range.split('/');
  return extra.length > 0 || !rangeIp ? null : { rangeIp, prefix };
}
// Exact entries normalize both sides, so IPv4-mapped IPv6 matches the plain IPv4 address.
function matchesExactIp(addr: IpAddress, rangeIp: string): boolean {
  const rangeAddr = ipaddr.process(rangeIp);
  return addr.toString() === rangeAddr.toString();
}
function matchesSameFamily(addr: IpAddress, rangeAddr: IpAddress, prefixLength: number): boolean {
  if (addr.kind() !== rangeAddr.kind()) {
    return false;
  }
  return addr.kind() === 'ipv4'
    ? (addr as ipaddr.IPv4).match(rangeAddr as ipaddr.IPv4, prefixLength)
    : (addr as ipaddr.IPv6).match(rangeAddr as ipaddr.IPv6, prefixLength);
}
// CIDR entries keep the range address as written (no IPv4-mapped normalization).
function matchesCidrRange(addr: IpAddress, rangeIp: string, prefix: string): boolean {
  if (!/^\d+$/.test(prefix)) {
    return false;
  }
  const rangeAddr = ipaddr.parse(rangeIp);
  const cidr = parseInt(prefix, 10);
  if (cidr < 0 || cidr > MAX_PREFIX_LENGTH[rangeAddr.kind()]) {
    return false;
  }
  return matchesSameFamily(addr, rangeAddr, cidr);
}
function ipInRange(clientIp: string, range: string): boolean {
  try {
    const addr = ipaddr.process(clientIp);
    const parts = splitIpRange(range);
    if (!parts) {
      return false;
    }
    return parts.prefix
      ? matchesCidrRange(addr, parts.rangeIp, parts.prefix)
      : matchesExactIp(addr, parts.rangeIp);
  } catch (err) {
    logger.error('Failed to parse IP', { err, clientIp, range });
    return false;
  }
}
function isIpTrusted(clientIp: string | null, trustedRanges: string[]): boolean {
  if (trustedRanges.length === 0) {
    return true;
  }
  if (!clientIp) {
    return false;
  }
  return trustedRanges.some((range) => ipInRange(clientIp, range));
}
function isHostAllowed(
  hostHeader: string | undefined,
  allowedHosts: string[],
  isDevelopment: boolean
): boolean {
  if (isDevelopment) {
    if (!hostHeader) return true;
    const host = hostHeader.split(':')[0];
    if (host === 'localhost' || host === '127.0.0.1') return true;
  }
  if (allowedHosts.length === 0) {
    return isDevelopment;
  }
  if (!hostHeader) {
    return false;
  }
  const host = (hostHeader.split(':')[0] ?? '').toLowerCase();
  return allowedHosts.some((allowed) => {
    const allowedLower = allowed.toLowerCase();
    return host === allowedLower || host.endsWith('.' + allowedLower);
  });
}
function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '::1' || hostname.startsWith('127.');
}
function resolveAppUrlHosts(appUrl: string | undefined, isDevelopment: boolean): string[] {
  if (!appUrl || appUrl.trim().length === 0) {
    return [];
  }
  try {
    const hostname = new URL(appUrl).hostname.toLowerCase();
    const hosts = [hostname];
    if (hostname.endsWith('.pages.dev')) {
      const hostnameParts = hostname.split('.');
      if (hostnameParts.length > 3) {
        hosts.push(hostnameParts.slice(1).join('.'));
      }
    }
    const uniqueHosts = [...new Set(hosts)];
    if (isDevelopment) {
      return uniqueHosts;
    }
    return uniqueHosts.filter((host) => !isLoopbackHost(host));
  } catch {
    return [];
  }
}
function hasBearerToken(authHeader: string | undefined): authHeader is string {
  return authHeader?.startsWith('Bearer ') === true;
}
function logAuthValidationError(error: unknown): void {
  if (error instanceof Error && error.name === 'AbortError') {
    logger.warn(`Auth validation timed out after ${AUTH_VALIDATION_TIMEOUT_MS}ms`);
    return;
  }
  logger.error('Auth validation error', { error });
}
async function readAuthUser(response: Response): Promise<AuthUser | null> {
  if (!response.ok) {
    logger.warn('Auth validation failed', { status: response.status });
    return null;
  }
  const user = (await response.json()) as AuthUser | null;
  return user?.id ? user : null;
}
// The timeout covers both the Supabase request and reading its body.
async function fetchAuthUser(
  authHeader: string,
  supabaseUrl: string,
  supabaseAnonKey: string
): Promise<AuthUser | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AUTH_VALIDATION_TIMEOUT_MS);
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: authHeader,
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
    });
    return await readAuthUser(response);
  } catch (error) {
    logAuthValidationError(error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
async function validateAuthToken(
  authHeader: string | undefined,
  supabaseUrl: string,
  supabaseAnonKey: string
): Promise<AuthUser | null> {
  if (!hasBearerToken(authHeader)) {
    return null;
  }
  if (!supabaseUrl || !supabaseAnonKey) {
    logger.error('Supabase configuration missing for auth validation');
    return null;
  }
  return fetchAuthUser(authHeader, supabaseUrl, supabaseAnonKey);
}
function logSecurityEvent(
  level: 'warn' | 'info',
  message: string,
  details: Record<string, unknown>
): void {
  const logData = {
    timestamp: new Date().toISOString(),
    ...details,
  };
  if (level === 'warn') {
    logger.warn(message, logData);
  } else {
    logger.info(message, logData);
  }
}
function applyCorsHeaders(
  event: H3Event,
  effectiveAllowedHosts: string[],
  isDevelopment: boolean,
  pathname: string,
  clientIp: string | null
): void {
  const origin = getRequestHeader(event, 'origin');
  if (!origin) {
    return;
  }
  try {
    const originUrl = new URL(origin);
    const originHost = originUrl.hostname;
    const isOriginAllowed =
      effectiveAllowedHosts.some((allowed) => {
        const allowedLower = allowed.toLowerCase();
        return originHost === allowedLower || originHost.endsWith('.' + allowedLower);
      }) ||
      (isDevelopment && (originHost === 'localhost' || originHost === '127.0.0.1'));
    if (!isOriginAllowed) {
      return;
    }
    setResponseHeader(event, 'Access-Control-Allow-Origin', origin);
    setResponseHeader(event, 'Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    setResponseHeader(event, 'Access-Control-Allow-Headers', 'Content-Type, Authorization');
    setResponseHeader(event, 'Access-Control-Allow-Credentials', 'true');
    setResponseHeader(event, 'Access-Control-Max-Age', 86400);
  } catch (error) {
    logSecurityEvent('warn', 'Invalid CORS origin header', {
      pathname,
      origin,
      clientIp: clientIp || 'unknown',
      errorMessage: error instanceof Error ? error.message : String(error),
    });
  }
}
// Configured public routes replace the defaults; the invariant browser endpoints stay public.
function resolvePublicRoutes(publicRoutesSetting: string | undefined): string[] {
  const configured = publicRoutesSetting?.trim();
  const routes = configured ? parseCommaSeparated(configured) : DEFAULT_PUBLIC_ROUTES;
  return [...routes, ...INVARIANT_PUBLIC_ROUTES];
}
function resolveAllowedHosts(
  configuredHosts: string[],
  appUrl: string | undefined,
  isDevelopment: boolean
): string[] {
  const fallbackHosts =
    configuredHosts.length === 0 && !isDevelopment ? DEFAULT_PRODUCTION_HOSTS : [];
  const hosts = [
    ...configuredHosts,
    ...fallbackHosts,
    ...resolveAppUrlHosts(appUrl, isDevelopment),
  ];
  return [...new Set(hosts.map((host) => host.toLowerCase()))];
}
let lastPolicy: { inputs: unknown[]; policy: ApiProtectionPolicy } | undefined;
function resolveApiProtectionPolicy(config: ApiProtectionConfig): ApiProtectionPolicy {
  const isDevelopment = process.env.NODE_ENV === 'development';
  const settings: ApiProtectionSettings = config.apiProtection || {};
  const inputs = [
    isDevelopment,
    config.public?.appUrl,
    settings.allowedHosts,
    settings.trustedIpRanges,
    settings.requireAuth,
    settings.publicRoutes,
    settings.trustProxy,
  ];
  const previous = lastPolicy;
  if (previous && inputs.every((value, i) => value === previous.inputs[i])) return previous.policy;
  const policy = buildPolicy(settings, config.public?.appUrl, isDevelopment);
  lastPolicy = { inputs, policy };
  return policy;
}
function buildPolicy(
  settings: ApiProtectionSettings,
  appUrl: string | undefined,
  isDevelopment: boolean
): ApiProtectionPolicy {
  const configuredHosts = parseCommaSeparated(settings.allowedHosts);
  const trustedIpRanges = parseCommaSeparated(settings.trustedIpRanges);
  const requireAuth = settings.requireAuth !== false;
  const publicRoutes = resolvePublicRoutes(settings.publicRoutes);
  return {
    isDevelopment,
    allowedHosts: resolveAllowedHosts(configuredHosts, appUrl, isDevelopment),
    trustedIpRanges,
    trustProxy: settings.trustProxy,
    requireAuth,
    publicRoutes,
  };
}
function assertHostAllowed(event: H3Event, pathname: string, policy: ApiProtectionPolicy): void {
  const hostHeader = getRequestHeader(event, 'host');
  if (isHostAllowed(hostHeader, policy.allowedHosts, policy.isDevelopment)) {
    return;
  }
  logSecurityEvent('warn', 'Blocked request - invalid host', {
    pathname,
    host: hostHeader || 'none',
    allowedHosts: policy.allowedHosts,
  });
  throw createError({
    statusCode: 403,
    statusMessage: 'Forbidden',
    message: 'Access denied - invalid host',
  });
}
// An empty trusted-range list trusts every client (see isIpTrusted).
function assertClientIpTrusted(request: RequestLogContext, trustedIpRanges: string[]): void {
  if (isIpTrusted(request.clientIp, trustedIpRanges)) {
    return;
  }
  logSecurityEvent('warn', 'Blocked request - untrusted IP', {
    pathname: request.pathname,
    clientIp: request.clientIp || 'unknown',
    trustedRanges: trustedIpRanges,
  });
  throw createError({
    statusCode: 403,
    statusMessage: 'Forbidden',
    message: 'Access denied - untrusted source',
  });
}
function requiresAuthentication(pathname: string, policy: ApiProtectionPolicy): boolean {
  const isPublic =
    !isAlwaysProtectedRoute(pathname) && isPublicRoute(pathname, policy.publicRoutes);
  return policy.requireAuth && !isPublic;
}
async function authenticateRequest(
  event: H3Event,
  config: SupabaseAuthConfig,
  request: RequestLogContext
): Promise<AuthUser> {
  const authHeader = getRequestHeader(event, 'authorization');
  const supabaseUrl = config.supabaseUrl as string;
  const supabaseAnonKey = config.supabaseAnonKey as string;
  const user = await validateAuthToken(authHeader, supabaseUrl, supabaseAnonKey);
  if (user) {
    return user;
  }
  logSecurityEvent('warn', 'Blocked request - authentication required', {
    pathname: request.pathname,
    hasAuthHeader: !!authHeader,
    clientIp: request.clientIp || 'unknown',
  });
  throw createError({
    statusCode: 401,
    statusMessage: 'Unauthorized',
    message: 'Authentication required',
  });
}
export default defineEventHandler(async (event) => {
  const pathname = getRequestURL(event).pathname;
  if (!pathname.startsWith('/api/')) {
    return;
  }
  const config = useRuntimeConfig(event);
  const policy = resolveApiProtectionPolicy(config as ApiProtectionConfig);
  assertHostAllowed(event, pathname, policy);
  const request = { pathname, clientIp: getClientAddress(event, policy.trustProxy) };
  assertClientIpTrusted(request, policy.trustedIpRanges);
  applyCorsHeaders(event, policy.allowedHosts, policy.isDevelopment, pathname, request.clientIp);
  if (event.method === 'OPTIONS') {
    setResponseStatus(event, 204);
    return '';
  }
  if (requiresAuthentication(pathname, policy)) {
    const user = await authenticateRequest(event, config, request);
    event.context.auth = { user };
  }
});
