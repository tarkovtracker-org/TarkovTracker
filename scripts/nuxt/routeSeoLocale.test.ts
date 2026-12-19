// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { routeSeoLocalePlugin } from './routeSeoLocale';
const appDir = fileURLToPath(new URL('../../app/', import.meta.url));
const localePath = resolve(appDir, 'locales/en.json');
const importer = resolve(appDir, 'utils/routeSeo.ts');
const localeImport = '../locales/en.json';
describe('production SEO copy', () => {
  const plugin = routeSeoLocalePlugin(appDir);
  it('projects exactly the English SEO namespace and watches the source locale', () => {
    const id = plugin.resolveId(localeImport, importer)!;
    const context = { addWatchFile: vi.fn() };
    const code = plugin.load.call(context, id)!;
    const { seo } = JSON.parse(readFileSync(localePath, 'utf8'));
    expect(JSON.parse(code.slice('export default '.length, -1))).toEqual({ seo });
    expect(context.addWatchFile).toHaveBeenCalledWith(localePath);
  });
  it('leaves other consumers, including i18n, and other locale imports alone', () => {
    expect(plugin.resolveId(localeImport, resolve(appDir, 'i18n.config.ts'))).toBeUndefined();
    expect(plugin.resolveId(localePath)).toBeUndefined();
    expect(plugin.resolveId('../locales/de.json', importer)).toBeUndefined();
    expect(plugin.load.call({ addWatchFile: vi.fn() }, localePath)).toBeUndefined();
  });
});
