import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
const cli = resolve('scripts/checks/lint-i18n.mjs');
const EN = { greeting: 'Hello {name}', menu: { title: 'Menu' } };
const USAGE = "t('greeting'); t('menu.title');";
function runFixture(
  t,
  { en = EN, locales = { de: {} }, usage = USAGE, raw = {}, exportFiles, uploaded = en } = {}
) {
  const cwd = mkdtempSync(join(tmpdir(), 'i18n-check-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'app/locales'), { recursive: true });
  mkdirSync(join(cwd, 'app/utils'), { recursive: true });
  writeFileSync(
    join(cwd, 'app/utils/locales.ts'),
    "export const SUPPORTED_LOCALES = ['en', 'de'];"
  );
  writeFileSync(join(cwd, 'app/usage.ts'), usage);
  const files = {
    en: JSON.stringify(en),
    ...Object.fromEntries(
      Object.entries(locales).map(([code, messages]) => [code, JSON.stringify(messages)])
    ),
    ...raw,
  };
  for (const [code, content] of Object.entries(files)) {
    writeFileSync(join(cwd, 'app/locales', `${code}.json`), content);
  }
  writeFileSync(join(cwd, 'uploaded.json'), JSON.stringify(uploaded));
  const env = { ...process.env };
  delete env.CROWDIN_LOCALE_FILES;
  if (exportFiles !== undefined) env.CROWDIN_LOCALE_FILES = exportFiles;
  const args =
    exportFiles === undefined
      ? [cli]
      : [resolve('scripts/checks/crowdin-exports.mjs'), 'uploaded.json'];
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env });
}
test('i18n passes partially translated locales', (t) => {
  const result = runFixture(t, { locales: { de: { greeting: 'Hallo {name}' } } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /all locales are valid/);
});
test('i18n reports extra translation keys without blocking English edits', (t) => {
  const result = runFixture(t, { locales: { de: { removed_key: 'Alt' } } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /de\.json: 1 stale.*removed_key/);
});
test('Crowdin fails when the selected file is absent', (t) => {
  const result = runFixture(t, { exportFiles: 'de.json absent.json' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ENOENT.*absent\.json/);
});
test('Crowdin allows messages added by the uploaded source after the branch diverged', (t) => {
  const result = runFixture(t, {
    exportFiles: 'de.json',
    uploaded: { ...EN, new_label: 'New' },
    locales: { de: { new_label: 'Neu' } },
  });
  assert.equal(result.status, 0, result.stderr);
});
test('Crowdin rejects messages retained only by the older branch source', (t) => {
  const result = runFixture(t, {
    exportFiles: 'de.json',
    uploaded: { menu: EN.menu },
    locales: { de: { greeting: 'Hallo {name}' } },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /de\.json: 1 stale.*greeting/);
});
test('Crowdin rejects an old message that became a group in the upload', (t) => {
  const result = runFixture(t, {
    exportFiles: 'de.json',
    uploaded: { greeting: { title: 'Hello' } },
    locales: { de: { greeting: 'Hallo' } },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /de\.json: 1 stale.*greeting/);
});
test('Crowdin checks every changed export and counts only stale messages', (t) => {
  const result = runFixture(t, {
    exportFiles: 'fr.json de.json',
    locales: { fr: { old: 'Ancien' }, de: { menu: { gone: 'Alt' }, removed: { nested: 'Alt' } } },
  });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /de\.json: 2 stale.*menu\.gone.*removed\.nested/);
  assert.match(result.stderr, /fr\.json: 1 stale.*old/);
});
test('Crowdin permits missing translations and stale messages outside the export', (t) => {
  const result = runFixture(t, {
    exportFiles: 'de.json',
    locales: { de: { greeting: 'Hallo {name}' }, fr: { old: 'Ancien' } },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
});
for (const files of ['', 'en.json', '../de.json']) {
  test(`Crowdin rejects invalid export selection "${files}"`, (t) => {
    const result = runFixture(t, { exportFiles: files });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid Crowdin locale/);
  });
}
for (const target of ['deleted', 'renamed']) {
  test(`i18n fails when a supported locale file is ${target}`, (t) => {
    const result = runFixture(t, { locales: target === 'renamed' ? { fr: {} } : {} });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Missing supported locale file\(s\): de\.json/);
  });
}
const failures = [
  ['invalid JSON', { raw: { de: '{"greeting": ' } }, /de\.json: invalid JSON/],
  ['non-object locale root', { locales: { de: [] } }, /de\.json:.*object/],
  ['null message', { locales: { de: { greeting: null } } }, /greeting.*message/],
  ['empty group replacing a message', { locales: { de: { greeting: {} } } }, /greeting.*message/],
  [
    'deeply nested group replacing a message',
    { locales: { de: { greeting: { nested: { message: 'Hallo' } } } } },
    /greeting.*message/,
  ],
  [
    'non-snake_case keys',
    { en: { ...EN, BadKey: 'x' }, usage: `${USAGE} t('BadKey');` },
    /BadKey is not snake_case/,
  ],
  [
    'invalid message syntax',
    { locales: { de: { greeting: 'Hallo {name' } } },
    /greeting has invalid message syntax/,
  ],
  [
    'unescaped linked-message @',
    { locales: { de: { greeting: 'mail@x.de {name}' } } },
    /greeting has invalid message syntax/,
  ],
  [
    'renamed placeholders',
    { locales: { de: { greeting: 'Hallo {nom}' } } },
    /greeting uses unknown placeholder\(s\) \{nom\}/,
  ],
  [
    'hyphenated unknown placeholders',
    { locales: { de: { greeting: 'Hallo {user-name}' } } },
    /unknown placeholder\(s\) \{user-name\}/,
  ],
  [
    'dollar-sign unknown placeholders',
    { locales: { de: { greeting: 'Hallo {name$}' } } },
    /unknown placeholder\(s\) \{name\$\}/,
  ],
  [
    'a message where en has a group',
    { locales: { de: { menu: 'Menü' } } },
    /menu is a message but en has a group/,
  ],
  [
    'unused en keys',
    { en: { ...EN, orphan_key: 'Old' } },
    /orphan_key is not used in app\/; remove it/,
  ],
  [
    'unused en keys whose leaf name appears elsewhere',
    { en: { ...EN, common: { orphan_key: 'Old' } }, usage: `${USAGE} const id = 'orphan_key';` },
    /common\.orphan_key is not used in app\/; remove it/,
  ],
  [
    'unused en keys that prefix a used key',
    { en: { ...EN, menu: { title: 'Menu', title_hint: 'Hint' } }, usage: "t('menu.title_hint');" },
    /menu\.title is not used in app\/; remove it/,
  ],
];
for (const [name, fixture, pattern] of failures) {
  test(`i18n fails on ${name}`, (t) => {
    const result = runFixture(t, fixture);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
  });
}
test('i18n accepts literal braces without treating their text as placeholders', (t) => {
  const result = runFixture(t, { locales: { de: { greeting: "Hallo {name} {'{'}text{'}'}" } } });
  assert.equal(result.status, 0, result.stderr);
});
test('i18n preserves keys referenced by linked English messages', (t) => {
  const result = runFixture(t, {
    en: { greeting: '@:menu.title', menu: { title: 'Menu' } },
    usage: "t('greeting');",
  });
  assert.equal(result.status, 0, result.stderr);
});
test('i18n accepts supported hyphenated and list placeholders', (t) => {
  const result = runFixture(t, {
    en: { greeting: 'Hello {user-name} {0}' },
    locales: { de: { greeting: 'Hallo {0} {user-name}' } },
    usage: "t('greeting');",
  });
  assert.equal(result.status, 0, result.stderr);
});
test('i18n treats keys under a dynamic prefix as used', (t) => {
  const en = { ...EN, status: { open: 'Open', done: 'Done' } };
  const result = runFixture(t, { en, usage: `${USAGE} t(\`status.\${value}\`);` });
  assert.equal(result.status, 0, result.stderr);
});
