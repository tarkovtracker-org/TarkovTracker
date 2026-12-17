// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
const script = fileURLToPath(new URL('./check-systems-drift.mjs', import.meta.url));
const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const spec = (...lines) =>
  [
    '# Tarkov data',
    '| `/api/tarkov/bootstrap` | Bootstrap data |',
    '| `/api/tarkov/items` | Item data |',
    'Files: `app/server/api/tarkov/*.get.ts` and `app/server/utils/precomputedTarkov.ts`.',
    ...lines,
  ].join('\n');
const KV_LINE = 'The KV binding name is `TARKOV_DATA`.';
const valid = {
  'docs/systems/game-data.md': spec(KV_LINE),
  'app/server/api/tarkov/bootstrap.get.ts': 'export {};\n',
  'app/server/api/tarkov/items.get.ts': 'export {};\n',
  'app/server/utils/precomputedTarkov.ts': "export const PRECOMPUTED_KV_BINDING = 'TARKOV_DATA';\n",
  'wrangler.toml': '[vars]\nNAME = "app"\n[[kv_namespaces]]\nbinding = "TARKOV_DATA"\nid = "1"\n',
  'app/locales/en.json': '{}\n',
  'app/locales/de.json': '{}\n',
};
/** Writes the valid fixture with overrides; a null override removes that file. */
function runCheck(overrides = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'systems-drift-')));
  roots.push(root);
  for (const [path, content] of Object.entries({ ...valid, ...overrides })) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  const clean = (text) => text.replaceAll(root, '<root>');
  return { status: result.status, stdout: clean(result.stdout), stderr: clean(result.stderr) };
}
const at = (...parts) => join('<root>', ...parts);
const PRECOMPUTED = 'app/server/utils/precomputedTarkov.ts';
const PASSED = 'systems:check — all drift checks passed.\n';
const PASS = { status: 0, stdout: PASSED, stderr: '' };
const warned = (...lines) =>
  ['Warnings (non-fatal):', ...lines.map((line) => `  - ${line}`), '', ''].join('\n');
const drift = (...lines) =>
  [
    'Systems spec drift detected:',
    ...lines.map((line) => `  - ${line}`),
    '',
    `${lines.length} error(s). Fix the doc or the code in the same PR.`,
    '',
  ].join('\n');
const failed = (...lines) => ({ status: 1, stdout: '', stderr: drift(...lines) });
const missingPath = (path) =>
  `Systems spec references path "${path}" but it does not exist on disk.`;
const missingHandler = (name) =>
  `Systems spec documents endpoint "/api/tarkov/${name}" but no handler file app/server/api/tarkov/${name}.get.ts exists.`;
const undocumented = (names) =>
  `Handler(s) exist without a systems spec endpoint entry: ${names}. Add them to the endpoint table if they are part of the Tarkov.dev data integration.`;
const wranglerDrift =
  'Systems spec documents KV binding "TARKOV_DATA" but wrangler.toml does not declare it inside a [[kv_namespaces]] block.';
const notFound = {
  status: 1,
  stdout: '',
  stderr: `systems spec not found in ${at('docs', 'systems')}\n`,
};
describe('check-systems-drift CLI', () => {
  it('passes a consistent spec', () => {
    expect(runCheck()).toEqual(PASS);
  });
  it.each([
    ['no spec folder', { 'docs/systems/game-data.md': null }],
    [
      'a spec folder without markdown',
      { 'docs/systems/game-data.md': null, 'docs/systems/a.txt': '' },
    ],
    ['a spec path that is a file', { 'docs/systems/game-data.md': null, 'docs/systems': '' }],
  ])('reports a missing spec for %s', (_name, overrides) => {
    expect(runCheck(overrides)).toEqual(notFound);
  });
  it('joins every markdown spec before checking', () => {
    const overrides = {
      'docs/systems/game-data.md': spec(),
      'docs/systems/overlay.md': KV_LINE,
    };
    expect(runCheck(overrides)).toEqual(PASS);
  });
  it('requires a documented endpoint table', () => {
    const md = ['Files: `app/server/utils/precomputedTarkov.ts`.', KV_LINE].join('\n');
    expect(runCheck({ 'docs/systems/game-data.md': md })).toEqual(
      failed(
        'No /api/tarkov/* endpoints found in the systems spec endpoint table. The endpoint section is required.'
      )
    );
  });
  it('warns about undocumented handlers without failing', () => {
    const overrides = {
      'app/server/api/tarkov/prestige.get.ts': '',
      'app/server/api/tarkov/x.ts': '',
    };
    expect(runCheck(overrides)).toEqual({
      status: 0,
      stdout: PASSED,
      stderr: warned(undocumented('prestige')),
    });
  });
  it('reports documented endpoints without handlers after the warnings', () => {
    const overrides = {
      'docs/systems/game-data.md': spec(
        KV_LINE,
        '| `/api/tarkov/maps` |',
        '| `/api/tarkov/maps` |'
      ),
      'app/server/api/tarkov/hideout.get.ts': '',
      'app/server/api/tarkov/prestige.get.ts': '',
    };
    expect(runCheck(overrides)).toEqual({
      status: 1,
      stdout: '',
      stderr: warned(undocumented('hideout, prestige')) + drift(missingHandler('maps')),
    });
  });
  it.each([
    ['is missing', {}, 'does not exist.'],
    ['is a file', { 'app/server/api/tarkov': '' }, 'is not a directory.'],
  ])('reports a handler folder that %s', (_name, overrides, problem) => {
    const files = {
      'app/server/api/tarkov/bootstrap.get.ts': null,
      'app/server/api/tarkov/items.get.ts': null,
      ...overrides,
    };
    expect(runCheck(files)).toEqual(
      failed(
        `Cannot list Tarkov handlers: ${at('app', 'server', 'api', 'tarkov')} ${problem}`,
        missingHandler('bootstrap'),
        missingHandler('items'),
        missingPath('app/server/api/tarkov/*.get.ts')
      )
    );
  });
  it('requires documented implementation paths', () => {
    const md = ['| `/api/tarkov/bootstrap` |', '| `/api/tarkov/items` |', KV_LINE].join('\n');
    expect(runCheck({ 'docs/systems/game-data.md': md })).toEqual(
      failed(
        'No implementation file paths found in the systems spec. The implementation paths section is required.'
      )
    );
  });
  it('checks only file-like inline paths, once each, outside fenced blocks', () => {
    const md = spec(
      KV_LINE,
      '`app/missing.ts` `app/missing.ts` `app/dir.ts` `app/server/api/tarkov/*.post.ts`',
      '`app/server/utils` `README.md` `https://example.test/a.json` `app/some file.ts`',
      '`tasks[*].name` `app/server/api/tarkov/items.get.ts` `app/locales/*.json`',
      '```mermaid',
      'A[`app/fenced.ts`]',
      '```'
    );
    const overrides = { 'docs/systems/game-data.md': md, 'app/dir.ts/keep.txt': '' };
    expect(runCheck(overrides)).toEqual(
      failed(
        missingPath('app/missing.ts'),
        missingPath('app/dir.ts'),
        missingPath('app/server/api/tarkov/*.post.ts')
      )
    );
  });
  it('requires a documented KV binding name', () => {
    expect(
      runCheck({ 'docs/systems/game-data.md': spec('The KV binding is TARKOV_DATA.') })
    ).toEqual(
      failed(
        'Could not find a KV binding name declaration in the systems spec. The KV binding section is required.'
      )
    );
  });
  it('stops the KV check when wrangler.toml is missing', () => {
    const overrides = { 'wrangler.toml': null, 'app/server/utils/precomputedTarkov.ts': '' };
    expect(runCheck(overrides)).toEqual(
      failed(`Cannot verify KV binding: ${at('wrangler.toml')} does not exist.`)
    );
  });
  it.each([
    ['in an environment KV block', '[[env.preview.kv_namespaces]]\nbinding = "TARKOV_DATA"\n'],
    [
      'after a repeated KV header',
      '[[kv_namespaces]]\nid = "1"\n[[kv_namespaces]]\nbinding="TARKOV_DATA"',
    ],
    ['in a KV block with CRLF lines', '[[kv_namespaces]]\r\n  binding = "TARKOV_DATA"\r\n'],
  ])('accepts the binding %s', (_name, wrangler) => {
    expect(runCheck({ 'wrangler.toml': wrangler })).toEqual(PASS);
  });
  it.each([
    ['before any table', 'binding = "TARKOV_DATA"\n[[kv_namespaces]]\nid = "1"\n'],
    [
      'in another resource block',
      '[[r2_buckets]]\nbinding = "TARKOV_DATA"\n[[kv_namespaces]]\nid = "1"',
    ],
    ['after the KV block ends', '[[kv_namespaces]]\nid = "1"\n[vars]\nbinding = "TARKOV_DATA"\n'],
    ['in a commented line', '[[kv_namespaces]]\n  # binding = "TARKOV_DATA"\nid = "1"\n'],
    ['with another name', '[[kv_namespaces]]\nbinding = "TARKOV_DATA_V2"\n'],
  ])('rejects the binding %s', (_name, wrangler) => {
    expect(runCheck({ 'wrangler.toml': wrangler })).toEqual(failed(wranglerDrift));
  });
  it('reports a missing precomputed module in the path and KV checks', () => {
    expect(runCheck({ [PRECOMPUTED]: null })).toEqual(
      failed(
        missingPath(PRECOMPUTED),
        `Cannot verify KV binding: ${at(...PRECOMPUTED.split('/'))} does not exist.`
      )
    );
  });
  it('requires the precomputed constant to match the documented binding', () => {
    const mismatch = 'export const PRECOMPUTED_KV_BINDING = "OTHER";\n';
    expect(runCheck({ [PRECOMPUTED]: mismatch })).toEqual(
      failed(
        'Systems spec documents KV binding "TARKOV_DATA" but precomputedTarkov.ts does not set PRECOMPUTED_KV_BINDING to that value.'
      )
    );
    const doubleQuoted = 'const PRECOMPUTED_KV_BINDING="TARKOV_DATA";\n';
    expect(runCheck({ [PRECOMPUTED]: doubleQuoted })).toEqual(PASS);
  });
  const noLocales = { 'app/locales/en.json': null, 'app/locales/de.json': null };
  it.each([
    ['is missing', noLocales, 'does not exist.'],
    ['is a file', { ...noLocales, 'app/locales': '' }, 'is not a directory.'],
  ])('reports a locale folder that %s', (_name, overrides, problem) => {
    expect(runCheck(overrides)).toEqual(
      failed(`Cannot verify supported languages: ${at('app', 'locales')} ${problem}`)
    );
  });
  it('compares a documented language list with the locale files', () => {
    const overrides = {
      'docs/systems/game-data.md': spec(
        KV_LINE,
        '### Supported languages',
        '`en`, `de`, `fr`, `pt-BR`'
      ),
      'app/locales/ru.json': '{}\n',
      'app/locales/notes.md': '',
    };
    expect(runCheck(overrides)).toEqual(
      failed(
        'Systems spec lists supported language "fr" but no locale file app/locales/fr.json exists.',
        'Locale files exist without a systems spec language entry: ru. Add them to the supported languages list or remove them from app/locales/.'
      )
    );
  });
  it.each([
    ['a matching list', '### Supported languages\n`de` and `en`\n## Other\n`fr`'],
    ['a list without codes', 'Supported languages: every Crowdin locale.'],
  ])('accepts %s', (_name, section) => {
    const result = runCheck({ 'docs/systems/game-data.md': spec(KV_LINE, section) });
    expect(result).toEqual(PASS);
  });
});
