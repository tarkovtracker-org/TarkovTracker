import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const LOCALE_IMPORT = '../locales/en.json';
const SEO_COPY_ID = '\0tarkovtracker:route-seo-copy';
const normalizePath = (path: string): string => path.replaceAll('\\', '/');
// Keep the full locale for Nuxt i18n and Node's prerender assertions. Only Vite's
// route metadata import gets a plain, narrow module before i18n transforms the JSON.
export const routeSeoLocalePlugin = (appDir: string) => {
  const routeSeoPath = normalizePath(resolve(appDir, 'utils/routeSeo.ts'));
  const localePath = resolve(appDir, 'locales/en.json');
  return {
    name: 'tarkovtracker:route-seo-copy',
    enforce: 'pre' as const,
    apply: 'build' as const,
    resolveId(source: string, importer?: string) {
      if (source !== LOCALE_IMPORT || !importer || normalizePath(importer) !== routeSeoPath) {
        return;
      }
      return SEO_COPY_ID;
    },
    load(this: { addWatchFile(path: string): void }, id: string) {
      if (id !== SEO_COPY_ID) return;
      this.addWatchFile(localePath);
      const { seo }: { seo?: unknown } = JSON.parse(readFileSync(localePath, 'utf8'));
      if (typeof seo !== 'object' || seo === null) {
        throw new Error('[SEO] Expected an seo object in app/locales/en.json');
      }
      return `export default ${JSON.stringify({ seo })};`;
    },
  };
};
