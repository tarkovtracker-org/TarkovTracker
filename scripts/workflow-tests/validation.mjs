import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  classifyPaths,
  classifyQueuePaths,
  parseNameStatus,
  collectChanges,
  aggregateResults,
  fullJobs,
} from '../ci/validation-plan.mjs';
import { gitExecutable } from '../ci/validation-tools.mjs';
import { initFixtureGit } from './helpers/git-fixture.mjs';
import { toolingPaths } from './helpers/queue-preview-scope.mjs';
const cli = resolve('scripts/ci/validate-changes.mjs');
const resultCli = resolve('scripts/ci/check-ci-result.mjs');
const reducedDocsJobs = ['lint-format', 'systems-drift', 'security'];
const reducedPreviewJobs = ['lint-format', 'systems-drift', 'security', 'validate'];
const frontendPath = 'app/features/tasks/TaskRow.vue';
const databaseFreeJobs = fullJobs.filter((job) => job !== 'supabase-db');
function assertDatabaseSkipIsStrict(plan) {
  const needs = passingNeeds(plan);
  assert.deepEqual(aggregateResults(plan, needs, 'pull_request', plan), []);
  for (const result of ['success', 'failure', 'cancelled', undefined]) {
    assert.deepEqual(
      aggregateResults(plan, { ...needs, 'supabase-db': { result } }, 'pull_request', plan),
      ['supabase-db: expected skipped, received ' + String(result)]
    );
  }
}
function assertDatabaseSkipIsScoped(plan) {
  const needs = passingNeeds(plan);
  const invalid = ['Missing or invalid validation plan'];
  for (const event of ['push', 'workflow_dispatch', 'merge_group'])
    assert.deepEqual(aggregateResults(plan, needs, event), invalid);
  for (const paths of [[], undefined, [...plan.paths, 'supabase/migrations/example.sql']])
    assert.deepEqual(aggregateResults({ ...plan, paths }, needs, 'pull_request'), invalid);
}
test('PRs whose complete diff cannot affect the database omit Supabase DB', () => {
  for (const paths of [
    [frontendPath, 'app/assets/css/main.css'],
    ['app/stores/tarkov.ts', 'app/server/api/tarkov/items.get.ts'],
    ['app/locales/en.json'],
    [frontendPath, 'README.md', 'supabase/AGENTS.md'],
    ['tests/example.test.ts', 'vitest.config.ts'],
    ['scripts/preview/controller.mjs', 'scripts/workflow-tests/preview.mjs'],
    ['workers/pages-abuse/index.ts', 'public/robots.txt', 'nuxt.config.ts'],
  ]) {
    const plan = classifyPaths(paths, { pullRequest: true });
    assert.equal(plan.full, true, paths.join());
    assert.deepEqual(plan.jobs, databaseFreeJobs, paths.join());
    assertDatabaseSkipIsStrict(plan);
    assertDatabaseSkipIsScoped(plan);
  }
});
test('database inputs, uncertain paths, and forced plans still require Supabase DB', () => {
  for (const paths of [
    [],
    [frontendPath, 'supabase/migrations/example.sql'],
    [frontendPath, 'supabase/config.toml'],
    [frontendPath, 'pnpm-lock.yaml'],
    [frontendPath, 'package.json'],
    [frontendPath, '.nvmrc'],
    [frontendPath, '.github/workflows/ci.yml'],
    [frontendPath, '.github/actions/setup-project/action.yml'],
    [frontendPath, 'scripts/checks/check-supabase-db.sh'],
    [frontendPath, 'scripts/checks/stripe-event-concurrency.mjs'],
    [frontendPath, 'scripts/ci/validation-plan.mjs'],
    [frontendPath, 'scripts/setup/ensure-pnpm.sh'],
    [frontendPath, 'unknown/path'],
    [frontendPath, 'app/pages/../../supabase/config.toml'],
    [frontendPath, null],
    parseNameStatus('R100\0supabase/config.toml\0app/pages/new.vue\0'),
  ]) {
    const plan = classifyPaths(paths, { pullRequest: true });
    assert.deepEqual(plan.jobs, fullJobs, paths.join());
    const needs = passingNeeds(plan);
    assert.deepEqual(
      aggregateResults(plan, { ...needs, 'supabase-db': { result: 'skipped' } }, 'pull_request'),
      ['supabase-db: expected success, received skipped']
    );
  }
  assert.deepEqual(
    classifyPaths([frontendPath], { pullRequest: true, forceFull: true }).jobs,
    fullJobs
  );
  // Reduced documentation plans never gain the full job set through the database rule.
  assert.deepEqual(classifyPaths(['README.md'], { pullRequest: true }).jobs, reducedDocsJobs);
});
test('coverage may be skipped before main but never fail, and main still requires it', () => {
  const plan = classifyPaths(['package.json']);
  const needs = passingNeeds(plan);
  const outcome = (result, event) =>
    aggregateResults(plan, { ...needs, coverage: { result } }, event);
  for (const event of ['pull_request', 'merge_group']) {
    assert.deepEqual(outcome('success', event), []);
    assert.deepEqual(outcome('skipped', event), []);
    for (const result of ['failure', 'cancelled', undefined])
      assert.deepEqual(outcome(result, event), [
        'coverage: expected success, received ' + String(result),
      ]);
    // The allowance is for coverage alone.
    assert.deepEqual(aggregateResults(plan, { ...needs, test: { result: 'skipped' } }, event), [
      'test: expected success, received skipped',
    ]);
  }
  for (const event of ['push', 'workflow_dispatch'])
    assert.deepEqual(outcome('skipped', event), ['coverage: expected success, received skipped']);
});
test('CI efficiency matrix preserves selected jobs and a resolving aggregate', () => {
  const cases = [
    { paths: ['docs/topic.md'], jobs: reducedDocsJobs },
    { paths: ['supabase/AGENTS.md'], jobs: reducedDocsJobs },
    { paths: ['docs/generate.mjs'], jobs: fullJobs },
    { paths: ['docs/config.json'], jobs: fullJobs },
    { paths: ['scripts/docs/generate.mjs'], jobs: fullJobs },
    { paths: ['app/components/Example.vue'], jobs: fullJobs },
    { paths: ['shared/example.ts'], jobs: fullJobs },
    { paths: ['pnpm-lock.yaml'], jobs: fullJobs },
    { paths: ['package.json'], jobs: fullJobs },
    { paths: ['.github/actions/setup-project/action.yml'], jobs: fullJobs },
    { paths: ['.github/workflows/security.yml'], jobs: fullJobs },
    { paths: ['supabase/functions/example/index.ts'], jobs: fullJobs },
    { paths: ['supabase/migrations/example.sql'], jobs: fullJobs },
    { paths: ['tests/example.test.ts'], jobs: fullJobs },
    { paths: ['app/locales/en.json'], jobs: fullJobs },
    { paths: ['app/locales/fr.json'], jobs: reducedPreviewJobs },
    { paths: ['docs/topic.md', 'app/example.ts'], jobs: fullJobs },
    { paths: parseNameStatus('R100\0app/example.ts\0docs/example.md\0'), jobs: fullJobs },
    { paths: parseNameStatus('D\0docs/deleted.md\0'), jobs: reducedDocsJobs },
    { paths: parseNameStatus('D\0shared/deleted.ts\0'), jobs: fullJobs },
    { paths: ['unknown/path'], jobs: fullJobs },
    { paths: [], jobs: fullJobs },
  ];
  for (const { paths, jobs } of cases) {
    const plan = classifyPaths(paths);
    assert.deepEqual(plan.jobs, jobs, paths.join());
    const needs = {
      changes: { result: 'success' },
      ...Object.fromEntries(
        fullJobs.map((job) => [job, { result: jobs.includes(job) ? 'success' : 'skipped' }])
      ),
    };
    assert.deepEqual(aggregateResults(plan, needs), [], paths.join());
    assertSelectedJobFailures(plan, needs);
  }
});
test('only explicit documentation and translation paths receive reduced validation', () => {
  for (const paths of [
    ['README.md'],
    ['docs/topic.markdown'],
    ['.github/CONTRIBUTING.md'],
    ['docs/systems/game-data.md'],
    ['supabase/AGENTS.md', 'supabase/CLAUDE.md'],
    ['workers/api-gateway/AGENTS.md'],
  ]) {
    assert.equal(classifyPaths(paths).full, false, paths.join());
    assert.deepEqual(classifyPaths(paths).jobs, reducedDocsJobs);
  }
  // Translations keep the reduced test selection but gain the preview build.
  for (const paths of [['app/locales/fr.json'], ['README.md', 'app/locales/cs.json']]) {
    assert.equal(classifyPaths(paths).full, false, paths.join());
    assert.deepEqual(classifyPaths(paths).jobs, reducedPreviewJobs);
  }
  for (const path of [
    'DESIGN.md',
    'app/locales/en.json',
    'app/locales/nested/fr.json',
    'app/test.ts',
    'workers/a.ts',
    'supabase/migrations/a.sql',
    'scripts/precompute/run.ts',
    'package.json',
    'pnpm-lock.yaml',
    'vitest.config.ts',
    '.github/workflows/ci.yml',
    'public/llms.txt',
    'public/AGENTS.md',
    'supabase/README.md',
    'workers/api-gateway/NOTAGENTS.md',
    'supabase/AGENTS.md.orig',
    'app/types/generated.d.ts',
    'unknown',
    '../docs/a.md',
    'docs/script.sh',
  ]) {
    assert.equal(classifyPaths([path]).full, true, path);
    assert.deepEqual(classifyPaths([path]).jobs, [
      'fallow',
      'lint-format',
      'typecheck',
      'test',
      'coverage',
      'validate',
      'supabase-db',
      'systems-drift',
      'workers',
      'security',
    ]);
  }
  assert.equal(classifyPaths([]).full, true);
  assert.equal(classifyPaths(['README.md', 'app/a.ts']).full, true);
  assert.equal(classifyPaths(['README.md']).i18n, false);
  assert.equal(classifyPaths(['app/locales/de.json']).i18n, true);
  // The source locale is not a translation: full validation, including i18n, with no reduction.
  assert.equal(classifyPaths(['app/locales/en.json']).i18n, true);
  assert.equal(classifyPaths(['app/locales/en.json']).locales, false);
  assert.equal(classifyPaths(['app/locales/english.json']).locales, true);
  assert.equal(classifyPaths(['README.md'], { forceFull: true }).full, true);
});
test('only change sets that cannot reach the deployed app skip the preview', () => {
  // Reduced validation and no preview: documentation-only change sets.
  for (const paths of [
    ['README.md'],
    ['docs/a.md', '.github/CONTRIBUTING.md'],
    ['docs/renamed-from.md', 'docs/renamed-to.md'],
    ['docs/deleted.md'],
  ]) {
    assert.equal(classifyPaths(paths).previewRequired, false, paths.join());
    assert.ok(!classifyPaths(paths).jobs.includes('validate'), paths.join());
  }
  // Full validation without a preview: automation, tooling, and tests that never ship.
  for (const paths of [
    ['.github/workflows/crowdin.yml'],
    ['scripts/workflow-tests/dispatched-status.mjs'],
    ['scripts/ci/README.md'],
    ['docs/archive/retired-evidence.json'],
    ['tests/test-setup.ts'],
    ['.coderabbit.yaml'],
    ['supabase/README.md'],
    ['README.md', '.github/workflows/crowdin.yml'],
  ]) {
    const plan = classifyPaths(paths);
    assert.equal(plan.previewRequired, false, paths.join());
    assert.equal(plan.full, true, paths.join());
    assert.ok(plan.jobs.includes('validate'), paths.join());
  }
  for (const paths of [
    ['app/locales/fr.json'],
    ['README.md', 'app/locales/fr.json'],
    ['app/locales/en.json'],
    ['nuxt.config.ts'],
    ['wrangler.toml'],
    ['package.json'],
    ['pnpm-lock.yaml'],
    ['app/a.ts'],
    ['README.md', 'app/a.ts'],
    ['scripts/preview/profile.mjs'],
    ['scripts/preview/build-profile.mjs'],
    ['scripts/preview/write-manifest.mjs'],
    ['scripts/preview/README.md'],
    ['public/llms.txt'],
    ['public/AGENTS.md'],
    ['supabase/migrations/a.sql'],
    ['workers/api-gateway/src/index.ts'],
    ['DESIGN.md'],
    ['unknown'],
    ['../docs/a.md'],
    [],
  ]) {
    assert.equal(classifyPaths(paths).previewRequired, true, paths.join());
    assert.ok(classifyPaths(paths).jobs.includes('validate'), paths.join());
  }
  // Forced full runs (pushes, dispatches, unreadable diffs) always build the deployable output.
  assert.equal(classifyPaths(['README.md'], { forceFull: true }).previewRequired, true);
});
test('name-status parser includes both rename paths and deletions without splitting filenames', () => {
  assert.deepEqual(parseNameStatus('R100\0app/a.ts\0docs/a.md\0D\0file with\nnewline.md\0'), [
    'app/a.ts',
    'docs/a.md',
    'file with\nnewline.md',
  ]);
  for (const bad of [
    'M\0',
    'R100\0one\0',
    'M\0app/features/tasks/TaskRow.vue\0M\0supabase/migrations/truncated.sql',
    'invalid\0path\0',
  ])
    assert.throws(() => parseNameStatus(bad));
});
function assertSelectedJobFailures(plan, needs) {
  for (const result of ['failure', 'cancelled', 'skipped', undefined]) {
    for (const job of plan.jobs) {
      assert.ok(
        aggregateResults(plan, { ...needs, [job]: { result } }).length,
        `${job}: ${result}`
      );
    }
  }
}
function assertPreviewPlanShape(plan, needs) {
  assert.ok(aggregateResults({ ...plan, previewRequired: undefined }, needs).length);
  assert.ok(aggregateResults({ ...plan, previewRequired: 'true' }, needs).length);
  if (plan.previewRequired && !plan.full) {
    const stripped = { ...plan, jobs: plan.jobs.filter((job) => job !== 'validate') };
    assert.ok(aggregateResults(stripped, needs).length);
  }
}
test('aggregate fails closed on selected failures, cancellations, unexpected skips and missing data', () => {
  for (const paths of [['app/a.ts'], ['README.md']]) {
    const plan = classifyPaths(paths);
    const needs = {
      changes: { result: 'success' },
      ...Object.fromEntries(
        fullJobs.map((job) => [job, { result: plan.jobs.includes(job) ? 'success' : 'skipped' }])
      ),
    };
    assert.deepEqual(aggregateResults(plan, needs), []);
    assertSelectedJobFailures(plan, needs);
    assert.ok(aggregateResults(plan, { ...needs, changes: { result: 'failure' } }).length);
    // A job unknown to the trusted aggregator fails closed even when it reports success.
    assert.ok(aggregateResults(plan, { ...needs, unknown: { result: 'success' } }).length);
    // The integrated security gate is always selected: scanner errors, cancellation, an
    // unexpected skip, or a missing result fail the aggregate for reduced and full plans alike.
    assert.ok(plan.jobs.includes('security'));
    for (const result of ['failure', 'cancelled', 'skipped', undefined]) {
      const errors = aggregateResults(plan, { ...needs, security: { result } });
      assert.ok(
        errors.some((error) => error.startsWith('security: expected success')),
        result
      );
    }
    const { security: _omitted, ...withoutSecurity } = needs;
    assert.ok(aggregateResults(plan, withoutSecurity).some((error) => /^security:/.test(error)));
    assert.ok(aggregateResults(undefined, needs).length);
    assert.ok(aggregateResults({ ...plan, jobs: [] }, needs).length);
    // A plan must carry a boolean previewRequired and exactly the jobs that decision selects:
    // a preview-required plan without the validate job can never publish a deployable preview.
    assertPreviewPlanShape(plan, needs);
    if (!plan.full)
      assert.ok(aggregateResults(plan, { ...needs, test: { result: 'success' } }).length);
  }
});
function passingNeeds(plan) {
  return {
    changes: { result: 'success' },
    ...Object.fromEntries(
      fullJobs.map((job) => [job, { result: plan.jobs.includes(job) ? 'success' : 'skipped' }])
    ),
  };
}
function assertCoverageOutcomes(plan) {
  const needs = passingNeeds(plan);
  const expected = plan.full ? 'success' : 'skipped';
  const mismatched = ['success', 'failure', 'cancelled', 'skipped', undefined].filter(
    (result) => result !== expected
  );
  // Full validation requires coverage success; reduced validation requires it to skip.
  assert.deepEqual(aggregateResults(plan, needs), []);
  assert.deepEqual(aggregateResults(plan, { ...needs, coverage: { result: expected } }), []);
  for (const result of mismatched) {
    const errors = aggregateResults(plan, { ...needs, coverage: { result } });
    assert.deepEqual(errors, [`coverage: expected ${expected}, received ${String(result)}`]);
  }
}
test('activated coverage gate is required for full plans and reports each failure once', () => {
  const reduced = classifyPaths(['README.md']);
  assertCoverageOutcomes(reduced);
  // Like any planned job, a reduced plan that lists coverage requires it to run and succeed.
  assert.deepEqual(
    aggregateResults(
      { ...reduced, jobs: [...reduced.jobs, 'coverage'] },
      { ...passingNeeds(reduced), coverage: { result: 'skipped' } }
    ),
    ['coverage: expected success, received skipped']
  );
  const plan = classifyPaths(['app/a.ts']);
  assertCoverageOutcomes(plan);
  const needs = passingNeeds(plan);
  delete needs.coverage;
  assert.deepEqual(aggregateResults(plan, needs), [
    'coverage: expected success, received undefined',
  ]);
  const withoutCoverage = { ...plan, jobs: plan.jobs.filter((job) => job !== 'coverage') };
  assert.deepEqual(aggregateResults(withoutCoverage, needs), [
    'Missing or invalid validation plan',
  ]);
});
test('fixture initialization refuses inherited repository paths before invoking Git', () => {
  for (const key of [
    'GIT_DIR',
    'GIT_COMMON_DIR',
    'GIT_WORK_TREE',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
  ]) {
    const previous = process.env[key];
    try {
      process.env[key] = 'outside-fixture';
      assert.throws(
        () => initFixtureGit(() => assert.fail('Git was invoked')),
        new RegExp('Unset ' + key)
      );
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  }
});
test('local classifier includes committed, staged, unstaged and untracked paths; CI ignores dirt', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'validation-git-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync(gitExecutable(), args, { cwd, encoding: 'utf8' }).trim();
  initFixtureGit(git, '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  writeFileSync(join(cwd, 'README.md'), 'base');
  git('add', '.');
  git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  mkdirSync(join(cwd, 'docs'));
  writeFileSync(join(cwd, 'docs/a.md'), 'committed');
  git('add', '.');
  git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'docs');
  writeFileSync(join(cwd, 'staged.ts'), 'staged');
  git('add', 'staged.ts');
  writeFileSync(join(cwd, 'README.md'), 'unstaged');
  writeFileSync(join(cwd, 'untracked.ts'), 'untracked');
  assert.deepEqual(collectChanges({ cwd, base }).paths.sort(), [
    'README.md',
    'docs/a.md',
    'staged.ts',
    'untracked.ts',
  ]);
  assert.deepEqual(collectChanges({ cwd, base, local: false }).paths, ['docs/a.md']);
  assert.ok(collectChanges({ cwd, base: 'missing-ref' }).error);
  const explain = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [cli, '--explain', '--base', base, ...args], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, GITHUB_OUTPUT: '' },
      })
    );
  assert.equal(explain().full, true);
  assert.equal(explain('--mode', 'ci').full, false);
  assert.equal(explain('--mode', 'ci', '--shadow').full, true);
  assert.equal(explain('--mode', 'ci', '--shadow').proposed.full, false);
  assert.equal(explain('--mode', 'ci', '--bad-option').full, true);
  assert.equal(explain('--mode', 'full').full, true);
});
test('queue reductions accept only inert documentation and keep the security aggregate', () => {
  for (const paths of [
    ['README.md'],
    ['docs/added.md', 'docs/deleted.markdown'],
    parseNameStatus('R100\0docs/old.md\0docs/new.md\0'),
  ]) {
    const plan = classifyQueuePaths(paths);
    assert.equal(plan.full, false);
    assert.equal(plan.previewRequired, false);
    assert.deepEqual(plan.jobs, reducedDocsJobs);
    assert.deepEqual(aggregateResults(plan, passingNeeds(plan)), []);
    assertSelectedJobFailures(plan, passingNeeds(plan));
  }
  for (const [paths, previewRequired] of [
    [[], true],
    [Array.from({ length: 300 }, (_, i) => `docs/${i}.md`), true],
    [['AGENTS.md'], false],
    [['docs/AGENTS.md'], false],
    [['.github/CONTRIBUTING.md'], false],
    [['DESIGN.md'], true],
    [['docs/config.json'], false],
    [['docs/a.md', 'app/a.ts'], true],
    [['docs/a.md', 'app/locales/fr.json'], true],
    [['scripts/tool.mjs'], false],
    [['scripts/preview/README.md'], true],
    [['.github/workflows/ci.yml'], true],
    [['pnpm-lock.yaml'], true],
    [['nuxt.config.ts'], true],
    [['public/guide.md'], true],
    [parseNameStatus('R100\0app/a.ts\0docs/a.md\0'), true],
  ]) {
    const plan = classifyQueuePaths(paths);
    assert.equal(plan.full, true, paths.join());
    assert.equal(plan.previewRequired, previewRequired, paths.join());
    assert.deepEqual(plan.jobs, fullJobs);
  }
  assert.equal(
    classifyQueuePaths(Array.from({ length: 299 }, (_, i) => `docs/${i}.md`)).previewRequired,
    false
  );
});
function queueGit(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'queue-docs-git-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync(gitExecutable(), args, { cwd, encoding: 'utf8' }).trim();
  initFixtureGit(git, '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  mkdirSync(join(cwd, 'docs'));
  writeFileSync(join(cwd, 'README.md'), 'base');
  writeFileSync(join(cwd, 'docs/removed.md'), 'removed');
  writeFileSync(join(cwd, 'app.ts'), 'code');
  git('add', '.');
  git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  return { cwd, git, base: git('rev-parse', 'HEAD') };
}
function queueCli(f, head, extra = []) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [cli, '--mode', 'ci', '--explain', '--queue', '--base', f.base, '--head', head, ...extra],
      {
        cwd: f.cwd,
        encoding: 'utf8',
        env: { ...process.env, GITHUB_OUTPUT: '' },
      }
    )
  );
}
test('trusted CI Result verifies a PR database skip against the event revisions', (t) => {
  const f = queueGit(t);
  mkdirSync(join(f.cwd, 'app/features/tasks'), { recursive: true });
  writeFileSync(join(f.cwd, frontendPath), 'changed Vue component');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Vue change');
  const frontendHead = f.git('rev-parse', 'HEAD');
  writeFileSync(join(f.cwd, 'app.ts'), 'changed shared code');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Shared change');
  const mixedHead = f.git('rev-parse', 'HEAD');
  const frontendPlan = classifyPaths([frontendPath], { pullRequest: true });
  const docsPlan = classifyPaths(['docs/guide.md'], { pullRequest: true });
  const eventPath = join(f.cwd, 'event.json');
  const run = (head, plan, event = 'pull_request', cwd = f.cwd) => {
    writeFileSync(
      eventPath,
      JSON.stringify({
        pull_request: { base: { sha: f.base }, head: { sha: head } },
      })
    );
    return spawnSync(process.execPath, [resultCli], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: event,
        GITHUB_EVENT_PATH: eventPath,
        VALIDATION_PLAN: JSON.stringify(plan),
        CI_NEEDS: JSON.stringify(passingNeeds(plan)),
      },
    });
  };
  const allowed = run(frontendHead, frontendPlan);
  assert.equal(allowed.status, 0, allowed.stderr);
  const trusted = queueGit(t);
  trusted.git('remote', 'add', 'origin', f.cwd);
  trusted.git('fetch', '-q', '--depth', '1', 'origin', f.base);
  assert.equal(trusted.git('rev-parse', '--is-shallow-repository'), 'true');
  const fetched = run(frontendHead, frontendPlan, 'pull_request', trusted.cwd);
  assert.equal(fetched.status, 0, fetched.stderr);
  assert.equal(trusted.git('rev-parse', 'HEAD'), trusted.base);
  for (const [head, plan] of [
    [mixedHead, frontendPlan],
    [mixedHead, docsPlan],
    ['', frontendPlan],
  ]) {
    const result = run(head, plan);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /database skip requires matching trusted PR change evidence/i);
  }
  for (const event of ['push', 'workflow_dispatch']) {
    const result = run(frontendHead, docsPlan, event);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /full validation is required/i);
  }
});
test('queue CLI uses the complete exact parent delta, supports additions/deletions and fails closed on stale evidence', (t) => {
  const f = queueGit(t);
  writeFileSync(join(f.cwd, 'docs/added.md'), 'added');
  f.git('rm', '-q', 'docs/removed.md');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'docs integration');
  const head = f.git('rev-parse', 'HEAD');
  assert.deepEqual(
    collectChanges({ cwd: f.cwd, base: f.base, head, local: false, queue: true }).paths.sort(),
    ['docs/added.md', 'docs/removed.md']
  );
  const plan = queueCli(f, head);
  assert.equal(plan.full, false);
  assert.equal(plan.previewRequired, false);
  assert.equal(plan.base, f.base);
  assert.equal(plan.head, head);
  // Negative control: the previous forced-full queue invocation still selects every job/build.
  assert.equal(queueCli(f, head, ['--full']).full, true);
  assert.equal(queueCli(f, head, ['--full']).previewRequired, true);
  assert.equal(queueCli(f, 'missing').full, true);
  assert.equal(queueCli(f, 'HEAD').full, true);
  f.git('checkout', '--detach', '-q', f.base);
  assert.equal(queueCli(f, head).full, true, 'stale checkout must not skip validation');
});
test('frontend CI CLI scopes only ordinary PRs and reuses the queue only with trusted proof', (t) => {
  const f = queueGit(t);
  mkdirSync(join(f.cwd, 'app/features/tasks'), { recursive: true });
  writeFileSync(join(f.cwd, frontendPath), 'changed Vue component');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'app integration');
  const head = f.git('rev-parse', 'HEAD');
  const prCli = (...args) => {
    const output = join(f.cwd, 'github-output');
    writeFileSync(output, '');
    const plan = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, '--mode', 'ci', '--explain', '--base', f.base, '--head', head, ...args],
        { cwd: f.cwd, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output } }
      )
    );
    assert.match(
      readFileSync(output, 'utf8'),
      plan.jobs.includes('supabase-db') ? /^supabase_db=true$/m : /^supabase_db=false$/m
    );
    return plan;
  };
  assert.deepEqual(prCli('--pull-request').jobs, databaseFreeJobs);
  assert.deepEqual(prCli('--full').jobs, fullJobs);
  assert.deepEqual(prCli('--pull-request', '--base', 'missing').jobs, fullJobs);
  assert.deepEqual(prCli('--pull-request', '--bad-option').jobs, fullJobs);
  assert.deepEqual(prCli().jobs, fullJobs);
  const reused = queueCli(f, head, ['--reused']);
  assert.equal(reused.full, false);
  assert.equal(reused.reused, true);
  assert.equal(reused.previewRequired, false);
  assert.deepEqual(reused.jobs, ['lint-format', 'systems-drift', 'security']);
  // Negative controls: without the flag, with an explicit full run, with an unreadable or
  // stale comparison, or outside a queue run, the app change validates in full.
  for (const plan of [
    queueCli(f, head),
    queueCli(f, head, ['--reused', '--full']),
    queueCli(f, 'missing', ['--reused']),
    queueCli(f, 'HEAD', ['--reused']),
  ]) {
    assert.equal(plan.full, true);
    assert.notEqual(plan.reused, true);
    assert.deepEqual(plan.jobs, fullJobs);
  }
  const outsideQueue = JSON.parse(
    execFileSync(
      process.execPath,
      [cli, '--mode', 'ci', '--explain', '--reused', '--base', f.base, '--head', head],
      { cwd: f.cwd, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: '' } }
    )
  );
  assert.equal(outsideQueue.full, true);
  assert.notEqual(outsideQueue.reused, true);
});
test('queue CLI retains mixed candidates and rejects a comparison that hides earlier integration changes', (t) => {
  const f = queueGit(t);
  writeFileSync(join(f.cwd, 'app.ts'), 'changed');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'code integration');
  const middle = f.git('rev-parse', 'HEAD');
  writeFileSync(join(f.cwd, 'docs/a.md'), 'docs');
  f.git('add', '.');
  f.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'later docs');
  const head = f.git('rev-parse', 'HEAD');
  assert.equal(queueCli(f, head).full, true, 'non-parent base cannot hide mixed queue work');
  assert.equal(
    classifyQueuePaths(collectChanges({ cwd: f.cwd, base: f.base, head, local: false }).paths).full,
    true
  );
  assert.equal(
    collectChanges({ cwd: f.cwd, base: f.base, head, queue: true }).error.length > 0,
    true
  );
  assert.equal(queueCli({ ...f, base: middle }, head).full, false);
});
test('queue full CI does not force a deployment for the exact PR 1316 tooling inventory', () => {
  const plan = classifyQueuePaths(toolingPaths);
  assert.equal(plan.previewRequired, false);
  assert.equal(plan.full, true);
  assert.equal(plan.workflows, true);
  assert.deepEqual(plan.jobs, fullJobs);
  assert.deepEqual(aggregateResults(plan, passingNeeds(plan)), []);
  assertSelectedJobFailures(plan, passingNeeds(plan));
  assert.equal(classifyQueuePaths(toolingPaths, { forceFull: true }).previewRequired, true);
});
test('both classifiers retain previews for deployment automation and uncertain or mixed scopes', () => {
  for (const path of [
    '.github/workflows/ci.yml',
    '.github/workflows/preview.yml',
    '.github/workflows/preview-state.yml',
    '.github/workflows/release.yml',
    '.github/workflows/unknown.yml',
    '.github/actions/setup-project/action.yml',
    'scripts/setup/ensure-pnpm.sh',
    'scripts/preview/profile.mjs',
    'scripts/preview/README.md',
    'app/locales/fr.json',
    'public/guide.md',
    'shared/runtime.ts',
    'package.json',
    'nuxt.config.ts',
    'unknown',
    '../docs/a.md',
  ]) {
    for (const classify of [classifyPaths, classifyQueuePaths]) {
      assert.equal(classify([path]).previewRequired, true, path);
      assert.equal(classify([...toolingPaths, path]).previewRequired, true, path);
    }
  }
  for (const paths of [[], Array.from({ length: 300 }, (_, i) => `docs/${i}.md`)])
    assert.equal(classifyQueuePaths(paths).previewRequired, true);
});
