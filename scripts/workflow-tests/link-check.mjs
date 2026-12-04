import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const config = readFileSync('.github/lychee.toml', 'utf8');
test('documentation checks resolve GitHub blob links to exact raw files', () => {
  const rule = config.match(/^remap\s*=\s*\['([^']+)'\]$/m)?.[1];
  assert.ok(rule, 'expected a Lychee remap for GitHub blob links');
  const [pattern, replacement] = rule.split(' ');
  const remap = (url) => url.replace(new RegExp(pattern, 'u'), replacement);
  const repo = 'tarkovtracker-org/TarkovTracker-API';
  const blob = 'https://github.com/' + repo + '/blob/';
  const raw = 'https://raw.githubusercontent.com/' + repo + '/';
  assert.equal(remap(blob + 'v0.1.2/src/index.ts#L10'), raw + 'v0.1.2/src/index.ts#L10');
  assert.equal(
    remap(blob + 'refs/heads/release/docs/a%20b.md'),
    raw + 'refs/heads/release/docs/a%20b.md'
  );
  assert.equal(remap(blob + 'main/missing.md'), raw + 'main/missing.md');
  assert.equal(remap(blob + 'main'), blob + 'main');
  const issue = 'https://github.com/' + repo + '/issues/1';
  const otherHost = 'https://example.com/' + repo + '/blob/main/readme.md';
  assert.equal(remap(issue), issue);
  assert.equal(remap(otherHost), otherHost);
});
test('raw blob checks still reject HTTP errors and retain the private overlay exclusion', () => {
  const accepts = config.match(/^accept\s*=\s*\[([^\]]+)\]$/m)?.[1];
  const excludes = config.match(/^exclude\s*=\s*\[([^\]]+)\]$/m)?.[1];
  assert.ok(accepts);
  assert.ok(excludes);
  assert.doesNotMatch(accepts, /\b(?:404|503)\b/u);
  const patterns = [...excludes.matchAll(/'([^']+)'/gu)].map((match) => new RegExp(match[1], 'u'));
  const excluded = (url) => patterns.some((pattern) => pattern.test(url));
  assert.equal(
    excluded('https://github.com/tarkovtracker-org/tarkov-data-overlay/blob/main/README.md'),
    true
  );
  assert.equal(
    excluded(
      'https://raw.githubusercontent.com/tarkovtracker-org/tarkov-data-overlay/main/README.md'
    ),
    true
  );
  assert.equal(
    excluded(
      'https://raw.githubusercontent.com/tarkovtracker-org/TarkovTracker-API/v0.1.2/src/index.ts'
    ),
    false
  );
});
