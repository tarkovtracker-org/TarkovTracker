import {
  closeSync,
  ftruncateSync,
  openSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  writeSync,
  type Dirent,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { sanitizePwaCacheVersion } from '../../app/utils/pwaCachingPolicy';
import { stripBareNodeImports } from '../../app/utils/stripBareNodeImports';
// These shared chunks are large and only used by settings, account and setup.
// Keep their imports and preloads intact when a route actually needs them.
export function deferSettingsPrefetch(
  manifest: Record<string, { name?: string; prefetch?: boolean }>
) {
  const targets = new Set(['settings', 'DataManagementCard', 'setup']);
  const missing = new Set(targets);
  for (const chunk of Object.values(manifest)) {
    if (!chunk.name || !targets.has(chunk.name)) continue;
    chunk.prefetch = false;
    missing.delete(chunk.name);
  }
  if (missing.size) {
    process.emitWarning(`Check Nuxt prefetch rules for missing chunks: ${[...missing].join(', ')}`);
  }
}
function outputEntries(directory: string): Dirent[] {
  try {
    return readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}
function stripOutputFile(path: string) {
  try {
    const source = readFileSync(path, 'utf8');
    const next = stripBareNodeImports(source);
    if (next !== source) writeFileSync(path, next);
  } catch {
    // The path may have vanished since the directory was read.
  }
}
function walkOutput(directory: string) {
  for (const entry of outputEntries(directory)) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walkOutput(path);
    else if (/\.(m?js|cjs)$/.test(entry.name)) stripOutputFile(path);
  }
}
export function cleanCloudflareOutput(preset: unknown, directory: string) {
  if (String(preset || '').includes('cloudflare')) walkOutput(directory);
}
export const SW_CACHE_VERSION_PLACEHOLDER = '__TT_SW_CACHE_VERSION__';
export const SW_PRECACHE_ASSETS_PLACEHOLDER = '/*__TT_SW_PRECACHE_ASSETS__*/ []';
function isEnoent(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}
function extractAssetFromTag(tag: string): string | null {
  if (/\brel=["']prefetch["']/i.test(tag)) return null;
  const match = tag.match(/(?:src|href)="(\/_nuxt\/[^"?#]+)"/);
  return match && match[1] ? match[1] : null;
}
function parseShellAssets(html: string): string[] {
  const tags = html.match(/<(?:link|script)\b[^>]*>/gi) ?? [];
  const urls = tags.map(extractAssetFromTag).filter((url): url is string => Boolean(url));
  return [...new Set(urls)];
}
function extractShellAssetUrls(publicDir: string): string[] {
  return parseShellAssets(readFileSync(resolve(publicDir, 'index.html'), 'utf8'));
}
function openServiceWorkerFd(swPath: string): number {
  try {
    return openSync(swPath, 'r+');
  } catch (error) {
    if (isEnoent(error)) {
      throw new Error(`[PWA] Missing Service Worker output: ${swPath}`, { cause: error });
    }
    throw error;
  }
}
function replaceServiceWorkerPlaceholders(
  fd: number,
  swPath: string,
  safeVersion: string,
  assets: string[]
): string {
  const source = readFileSync(fd, 'utf8');
  if (!source.includes(SW_CACHE_VERSION_PLACEHOLDER)) {
    throw new Error(`[PWA] Missing cache version placeholder in ${swPath}`);
  }
  if (!source.includes(SW_PRECACHE_ASSETS_PLACEHOLDER)) {
    throw new Error(`[PWA] Missing precache assets placeholder in ${swPath}`);
  }
  return source
    .replaceAll(SW_CACHE_VERSION_PLACEHOLDER, safeVersion)
    .replaceAll(SW_PRECACHE_ASSETS_PLACEHOLDER, JSON.stringify(assets));
}
function writeAllSync(fd: number, text: string) {
  const buffer = Buffer.from(text, 'utf8');
  let offset = 0;
  while (offset < buffer.length) {
    const written = writeSync(fd, buffer, offset, buffer.length - offset, offset);
    if (written <= 0) throw new Error('[PWA] Failed to write complete Service Worker output.');
    offset += written;
  }
}
export function stampServiceWorkerVersion(publicDir: string, version: string) {
  const safeVersion = sanitizePwaCacheVersion(version);
  if (!safeVersion) throw new Error('[PWA] Cannot stamp empty Service Worker version.');
  const assets = extractShellAssetUrls(publicDir);
  const swPath = resolve(publicDir, 'sw.js');
  const fd = openServiceWorkerFd(swPath);
  try {
    const stamped = replaceServiceWorkerPlaceholders(fd, swPath, safeVersion, assets);
    ftruncateSync(fd, 0);
    writeAllSync(fd, stamped);
  } finally {
    closeSync(fd);
  }
}
type AutoImport = { as?: string; from?: string; name: string };
const blockedBySource = Object.entries({
  '/app/utils/perf': ['meta'],
  '/app/utils/constants': ['string'],
  '/app/utils/mapTime': ['string'],
  '/app/utils/skillHelpers': ['string'],
  '/app/stores/useApp': ['actions', 'getters'],
  '/app/stores/useTarkov': ['actions'],
  '@nuxt/ui/dist/runtime/composables/useResizable': ['options'],
});
function isBlocked({ from, name, as }: AutoImport) {
  const source = from ?? '';
  return blockedBySource.some(
    ([pattern, names]) =>
      source.includes(pattern) && (names.includes(name) || names.includes(as ?? name))
  );
}
export function filterAutoImports(imports: AutoImport[]) {
  for (let index = imports.length - 1; index >= 0; index--) {
    const imported = imports[index];
    if (imported && isBlocked(imported)) imports.splice(index, 1);
  }
}
