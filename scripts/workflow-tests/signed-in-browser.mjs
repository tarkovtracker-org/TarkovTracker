import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { jobBlock, workflowStep } from './helpers/workflow-blocks.mjs';
const read = (path) => readFileSync(path, 'utf8');
test('queue CI requires the signed-in browser outcome before validating its existing job inventory', () => {
  const ci = read('.github/workflows/ci.yml');
  const signedIn = jobBlock(ci, 'signed-in');
  assert.match(signedIn, /^ {4}if: github.event_name == 'merge_group'$/m);
  assert.match(signedIn, /uses: \.\/\.github\/workflows\/signed-in-browser\.yml/);
  const result = jobBlock(ci, 'ci-result');
  assert.match(result, /^ {8}signed-in,$/m);
  assert.match(result, /github.event_name == 'merge_group' && 'success' \|\| 'skipped'/);
  assert.match(result, /\."signed-in"\.result == env\.EXPECTED_SIGNED_IN/);
  assert.match(result, /del\(\.confirmation, \."signed-in"\)/);
  const browserWorkflow = read('.github/workflows/signed-in-browser.yml');
  assert.match(browserWorkflow, /^ {2}group: signed-in-browser-/m);
  const browser = jobBlock(browserWorkflow, 'progress');
  const scope = workflowStep(browser, 'Select signed-in browser checks');
  assert.match(scope, /git diff --quiet/);
  assert.match(scope, /MERGE_GROUP_BASE: \$\{\{ github\.event\.merge_group\.base_sha \}\}/);
  const run = workflowStep(browser, 'Run signed-in checks against disposable Supabase');
  assert.match(run, /steps\.scope\.outputs\.relevant == 'true'/);
  assert.doesNotMatch(browser, /continue-on-error|secrets:/);
});
test('queue browser scope keeps docs fast and runs on shared code, Supabase and unknown revisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'signed-in-scope-'));
  const output = join(dir, 'scope-output');
  const workflow = read('.github/workflows/signed-in-browser.yml');
  const step = workflowStep(jobBlock(workflow, 'progress'), 'Select signed-in browser checks');
  const command = step.split('        run: |\n')[1];
  assert.ok(command);
  const execute = (tool, args, env = process.env) => {
    const result = spawnSync(tool, args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const git = (...args) => execute('git', args);
  const commit = (file) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), 'fixture');
    git('add', file);
    git('-c', 'user.name=CI', '-c', 'user.email=ci@example.invalid', 'commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  const scope = (base, head, event = 'merge_group') => {
    writeFileSync(output, '');
    execute('bash', ['-e', '-c', command], {
      ...process.env,
      GITHUB_EVENT_NAME: event,
      GITHUB_SHA: head,
      GITHUB_OUTPUT: output,
      MERGE_GROUP_BASE: base,
    });
    return readFileSync(output, 'utf8').trim();
  };
  try {
    git('init', '-q');
    const base = commit('README.md');
    const docs = commit('docs/guide.md');
    const shared = commit('shared/progress.ts');
    const migration = commit('supabase/migrations/example.sql');
    const nuxtHooks = commit('scripts/nuxt/buildHooks.ts');
    assert.equal(scope(base, docs), 'relevant=false');
    assert.equal(scope(docs, shared), 'relevant=true');
    assert.equal(scope(shared, migration), 'relevant=true');
    assert.equal(scope(migration, nuxtHooks), 'relevant=true');
    assert.equal(scope('f'.repeat(40), docs), 'relevant=true');
    assert.equal(scope(base, docs, 'pull_request'), 'relevant=true');
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
