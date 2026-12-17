// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanCloudflareOutput,
  deferSettingsPrefetch,
  filterAutoImports,
  stampServiceWorkerVersion,
  SW_CACHE_VERSION_PLACEHOLDER,
  SW_PRECACHE_ASSETS_PLACEHOLDER,
} from './buildHooks';
vi.mock('node:fs', { spy: true });
describe('deferSettingsPrefetch', () => {
  it('warns when chunk names drift without blocking the build', () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    try {
      deferSettingsPrefetch({ 'a.js': { name: 'settings' }, 'b.js': { name: 'setup' } });
      expect(warn).toHaveBeenCalledWith(
        'Check Nuxt prefetch rules for missing chunks: DataManagementCard'
      );
    } finally {
      warn.mockRestore();
    }
  });
  it('only disables speculative loading of settings and import tools', () => {
    const manifest = {
      'a.js': { name: 'settings', prefetch: true, preload: true, imports: ['b.js'] },
      'b.js': { name: 'DataManagementCard', prefetch: true, preload: true },
      'setup.js': { name: 'setup', prefetch: true },
      'c.js': { name: 'tasks', prefetch: true },
      'd.css': { prefetch: true },
    };
    deferSettingsPrefetch(manifest);
    expect(manifest).toEqual({
      'a.js': { name: 'settings', prefetch: false, preload: true, imports: ['b.js'] },
      'b.js': { name: 'DataManagementCard', prefetch: false, preload: true },
      'setup.js': { name: 'setup', prefetch: false },
      'c.js': { name: 'tasks', prefetch: true },
      'd.css': { prefetch: true },
    });
  });
});
describe('cleanCloudflareOutput', () => {
  let root: string;
  const bare = 'import "node:fs";';
  const kept = 'import { join } from "node:path";';
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'nuxt-output-'));
  });
  afterEach(() => rmSync(root, { force: true, recursive: true }));
  it('rewrites only changed JavaScript files throughout Cloudflare output', () => {
    const nested = join(root, 'chunks.js');
    mkdirSync(nested);
    const files = [join(root, 'entry.js'), join(nested, 'chunk.mjs'), join(nested, 'chunk.cjs')];
    for (const file of files) writeFileSync(file, bare + kept);
    const asset = join(nested, 'chunk.js.map');
    writeFileSync(asset, bare);
    const unchanged = join(root, 'unchanged.js');
    writeFileSync(unchanged, kept);
    utimesSync(unchanged, 1000, 1000);
    cleanCloudflareOutput('node-server', root);
    expect(files.map((file) => readFileSync(file, 'utf8'))).toEqual(files.map(() => bare + kept));
    cleanCloudflareOutput('cloudflare-pages', root);
    expect(files.map((file) => readFileSync(file, 'utf8'))).toEqual(files.map(() => kept));
    expect(readFileSync(asset, 'utf8')).toBe(bare);
    expect(statSync(unchanged).mtimeMs).toBe(1000000);
  });
  it('continues cleaning other files after a write failure', () => {
    writeFileSync(join(root, 'a.js'), bare);
    writeFileSync(join(root, 'b.js'), bare);
    vi.mocked(writeFileSync).mockImplementationOnce(() => {
      throw new Error('write failed');
    });
    cleanCloudflareOutput('cloudflare', root);
    const contents = ['a.js', 'b.js'].map((file) => readFileSync(join(root, file), 'utf8'));
    expect(contents.sort()).toEqual(['', bare]);
  });
  it('continues after an output file vanishes and tolerates a missing directory', () => {
    writeFileSync(join(root, 'a.js'), bare);
    writeFileSync(join(root, 'b.js'), bare);
    const read = vi.mocked(readFileSync).getMockImplementation()!;
    vi.mocked(readFileSync).mockImplementationOnce((path, options) => {
      rmSync(String(path));
      return read(path, options);
    });
    cleanCloudflareOutput('cloudflare', root);
    expect(writeFileSync).toHaveBeenCalledWith(expect.any(String), '');
    expect(() => cleanCloudflareOutput('cloudflare', join(root, 'gone'))).not.toThrow();
  });
});
describe('filterAutoImports', () => {
  it('removes matching names or aliases in place and preserves the other entries in order', () => {
    const kept = [
      { name: 'meta', from: '/other/perf' },
      { name: 'getters', from: '/app/stores/useTarkov' },
      { name: 'options' },
      { name: 'keep', as: 'keepAlias', from: '/app/utils/constants' },
    ];
    const imports = [
      ...kept.slice(0, 2),
      { name: 'meta', as: 'renamed', from: '/root/app/utils/perf.ts' },
      { name: 'other', as: 'string', from: '/app/utils/constants' },
      { name: 'string', from: '/app/utils/mapTime' },
      { name: 'string', from: '/app/utils/skillHelpers' },
      { name: 'actions', from: '/app/stores/useApp' },
      { name: 'getters', from: '/app/stores/useApp' },
      { name: 'actions', from: '/app/stores/useTarkov' },
      { name: 'options', from: '/node_modules/@nuxt/ui/dist/runtime/composables/useResizable.js' },
      ...kept.slice(2),
    ];
    filterAutoImports(imports);
    expect(imports).toEqual(kept);
    kept.forEach((entry, index) => expect(imports[index]).toBe(entry));
  });
});
describe('stampServiceWorkerVersion', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'pwa-sw-stamp-'));
  });
  afterEach(() => rmSync(root, { force: true, recursive: true }));
  it('replaces version and shell asset placeholders in sw.js while skipping prefetch tags', () => {
    const swPath = join(root, 'sw.js');
    writeFileSync(
      swPath,
      `const CACHE_VERSION = '${SW_CACHE_VERSION_PLACEHOLDER}';\nconst PRECACHE_ASSETS = ${SW_PRECACHE_ASSETS_PLACEHOLDER};\n`
    );
    writeFileSync(
      join(root, 'index.html'),
      [
        '<link rel="stylesheet" href="/_nuxt/entry.css">',
        '<link rel="modulepreload" href="/_nuxt/chunk.js">',
        '<link rel="prefetch" href="/_nuxt/lazy.js">',
        '<script type="module" src="/_nuxt/entry.js"></script>',
      ].join('')
    );
    stampServiceWorkerVersion(root, '1.92.0!');
    expect(readFileSync(swPath, 'utf8')).toBe(
      `const CACHE_VERSION = '1.92.0';\nconst PRECACHE_ASSETS = ["/_nuxt/entry.css","/_nuxt/chunk.js","/_nuxt/entry.js"];\n`
    );
  });
  it('throws when version is empty, index.html or sw.js is missing, or either placeholder is absent', () => {
    expect(() => stampServiceWorkerVersion(root, '   ')).toThrow('empty Service Worker version');
    expect(() => stampServiceWorkerVersion(root, 'v1.0.0')).toThrow('index.html');
    writeFileSync(join(root, 'index.html'), '<script type="module" src="/_nuxt/a.js"></script>');
    expect(() => stampServiceWorkerVersion(root, 'v1.0.0')).toThrow('Missing Service Worker');
    writeFileSync(join(root, 'sw.js'), "const CACHE_VERSION = 'fixed';\n");
    expect(() => stampServiceWorkerVersion(root, 'v1.0.0')).toThrow('Missing cache version');
    writeFileSync(
      join(root, 'sw.js'),
      `const CACHE_VERSION = '${SW_CACHE_VERSION_PLACEHOLDER}';\n`
    );
    expect(() => stampServiceWorkerVersion(root, 'v1.0.0')).toThrow('Missing precache assets');
  });
  it('loops when writeSync performs short writes until the full sw.js payload is flushed', async () => {
    const { writeSync: actualWriteSync } =
      await vi.importActual<typeof import('node:fs')>('node:fs');
    const swPath = join(root, 'sw.js');
    writeFileSync(
      swPath,
      `const CACHE_VERSION = '${SW_CACHE_VERSION_PLACEHOLDER}';\nconst PRECACHE_ASSETS = ${SW_PRECACHE_ASSETS_PLACEHOLDER};\n`
    );
    writeFileSync(join(root, 'index.html'), '<link rel="stylesheet" href="/_nuxt/entry.css">');
    vi.mocked(writeSync).mockImplementation((fd, buf, off, len, pos) =>
      (actualWriteSync as (...args: unknown[]) => number)(
        fd,
        buf,
        off,
        Math.min(8, Number(len)),
        pos
      )
    );
    try {
      stampServiceWorkerVersion(root, '1.92.0');
    } finally {
      vi.mocked(writeSync).mockImplementation(actualWriteSync);
    }
    expect(readFileSync(swPath, 'utf8')).toBe(
      `const CACHE_VERSION = '1.92.0';\nconst PRECACHE_ASSETS = ["/_nuxt/entry.css"];\n`
    );
  });
});
