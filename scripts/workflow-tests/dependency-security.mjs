import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { reviewFailures } from '../checks/dependency-artifacts.mjs';
import {
  comparisonDigest,
  dependencyFingerprint,
  fetchJson,
  githubPages,
  lockedIntegrity,
  reviewedComposition,
} from '../checks/dependency-evidence.mjs';
import { compositionBase } from '../checks/dependency-pr-base.mjs';
import { eventBase, queueComposition, socketHead } from '../checks/dependency-security.mjs';
import { evaluateSocket, socketWarnings } from '../checks/dependency-socket.mjs';
import { compareRuntime } from '../checks/review-release-source.mjs';
const cliLoader = new URL('./helpers/dependency-cli-loader.mjs', import.meta.url).href;
const NOW = Date.parse('2026-11-02T00:00:00Z');
const head = 'a'.repeat(40);
const dates = { reviewedAt: '2026-11-01T00:00:00Z', expires: '2026-11-03T00:00:00Z' };
const cleanSummary = '|PR #1 Alerts|✅|No new dependency alerts|';
const projectSummary =
  '|Report|Status|Message|\n|---|---|---|\n|Project report|✅|[View full report](https://socket.dev/dashboard/org/org/sbom/123)|\n\nClick through to the see the full socket security project report page for this commit to see information about every dependency in this project.';
const checks = () =>
  ['Socket Security: Project Report', 'Socket Security: Pull Request Alerts'].map(
    (name, index) => ({
      id: index + 1,
      name,
      head_sha: head,
      status: 'completed',
      conclusion: 'success',
      completed_at: '2026-11-01T23:00:00Z',
      app: { id: 156372, slug: 'socket-security' },
      output: {
        title: index ? 'Success' : 'Project Report: Success',
        summary: index ? cleanSummary : projectSummary,
        text: '',
      },
    })
  );
const warning = { type: 'Low adoption', package: '@isaacs/matcher@1.0.3' };
const detail =
  '<details open><summary><strong>Low adoption</strong>: npm <code>@isaacs/matcher</code></summary><a href="https://socket.dev/npm/package/@isaacs/matcher/overview/1.0.3">Package</a></details>';
const warned = () => {
  const runs = checks();
  runs[1].output = {
    title: 'Complete with warnings',
    summary: 'Found 1 project alert',
    text: detail,
  };
  return runs;
};
test('Socket all-alerts-resolved reports require their exact clean summary and details', () => {
  const runs = checks();
  runs[1].output = {
    title: 'Pull Request #1696 Alerts: Success',
    summary:
      "|Report|Status|Message|\n|---|---|---|\n|PR #1696 Alerts|✅|No new dependency alerts|\n\nPull request alerts notify when new issues are detected between the diff of the pull request and it's target branch.",
    text:
      '**All alerts resolved.** Learn more about [Socket for GitHub](https://socket.dev?utm_medium=gh).\n\n' +
      'This PR previously contained dependency changes with security issues that have been resolved, removed, or ignored.\n\n' +
      '[View full report](https://socket.dev/dashboard/org/tarkovtracker/diff-scan/aaeacc45-c3e1-4f37-ad03-ee0363721cfd?tab=alerts&action=error%2Cwarn)',
  };
  assert.deepEqual(evaluateSocket(runs, head, [], NOW), []);
  for (const change of [
    { title: 'Pull Request #1695 Alerts: Success' },
    { summary: '|PR #1696 Alerts|⚠️|Found 1 project alert|' },
    { text: runs[1].output.text + '\n' + detail },
    { text: runs[1].output.text.replace('/diff-scan/', '/settings/') },
  ]) {
    const altered = structuredClone(runs);
    Object.assign(altered[1].output, change);
    assert.throws(() => evaluateSocket(altered, head, [], NOW));
  }
});
test('a real Socket app clean verdict passes, while missing evidence fails closed', () => {
  assert.deepEqual(evaluateSocket(checks(), head, [], NOW), []);
  for (const field of ['head_sha', 'completed_at', 'output', 'app']) {
    const runs = checks();
    delete runs[1][field];
    assert.throws(() => evaluateSocket(runs, head, [], NOW));
  }
  assert.throws(() => evaluateSocket([], head, [], NOW), /Missing/);
  const projectWarning = checks();
  projectWarning[0].output.title = 'Complete with warnings';
  assert.throws(() => evaluateSocket(projectWarning, head, [], NOW), /warning report/);
  const unknownProject = checks();
  unknownProject[0].output.text = 'New unexplained project payload';
  assert.throws(() => evaluateSocket(unknownProject, head, [], NOW), /schema/);
  const unknownClean = checks();
  unknownClean[1].output.text = 'Unparsed payload';
  assert.throws(() => evaluateSocket(unknownClean, head, [], NOW), /clean Socket/);
});
test('same-named spoofed, wrong-head, stale, incomplete and blocking checks cannot pass', () => {
  const mutations = [
    { app: { id: 1, slug: 'socket-security' } },
    { head_sha: 'b'.repeat(40) },
    { completed_at: '2026-10-01T00:00:00Z' },
    { completed_at: '2026-12-01T00:00:00Z' },
    { status: 'in_progress' },
    { conclusion: 'failure' },
    { conclusion: 'skipped' },
  ];
  for (const change of mutations) {
    const runs = checks();
    Object.assign(runs[1], change);
    assert.throws(() => evaluateSocket(runs, head, [], NOW));
  }
  const runs = checks();
  runs.push({ ...runs[1], id: 100, conclusion: 'failure' });
  assert.throws(() => evaluateSocket(runs, head, [], NOW), /blocking/);
});
test('Socket no-net-change reports pass only with their exact attested output', () => {
  const runs = checks();
  runs[1].output = {
    title: 'Pull Request #1464 Alerts: Skipped',
    summary:
      "|Report|Status|Message|\n|---|---|---|\n|PR #1464 Alerts|✅|Pull request contains no net changes to dependencies|\n\nPull request alerts notify when new issues are detected between the diff of the pull request and it's target branch.",
    text: '**No dependency changes detected.** Learn more about [Socket for GitHub](https://socket.dev?utm_medium=gh).\n\n👍 No dependency changes detected in pull request',
  };
  assert.deepEqual(evaluateSocket(runs, head, [], NOW), []);
  for (const field of ['title', 'summary', 'text']) {
    const altered = structuredClone(runs);
    altered[1].output[field] += '\nFound 1 alert';
    assert.throws(() => evaluateSocket(altered, head, [], NOW));
  }
  const mismatched = structuredClone(runs);
  mismatched[1].output.summary = mismatched[1].output.summary.replace('#1464', '#1465');
  assert.throws(() => evaluateSocket(mismatched, head, [], NOW));
  const spoofed = structuredClone(runs);
  spoofed[1].app.id = 1;
  assert.throws(() => evaluateSocket(spoofed, head, [], NOW));
  assert.throws(() => evaluateSocket(runs, 'b'.repeat(40), [], NOW));
});
test('green Socket warnings require exact-package, unexpired, substantive triage', () => {
  assert.deepEqual(socketWarnings(warned()[1]), [warning]);
  const triage = {
    ...warning,
    ...dates,
    reason:
      'Verified the actual published source and required dependency relationship; this is a new upstream matcher without installation hooks.',
  };
  assert.deepEqual(evaluateSocket(warned(), head, [triage], NOW), [warning]);
  for (const change of [
    { package: '@isaacs/matcher@1.0.2' },
    { expires: '2026-11-01' },
    { reason: '' },
    { reason: ' '.repeat(100) },
  ]) {
    assert.throws(
      () => evaluateSocket(warned(), head, [{ ...triage, ...change }], NOW),
      /Unreviewed/
    );
  }
  assert.throws(() => evaluateSocket(warned(), head, [], NOW), /Unreviewed/);
});
test('malformed warning counts, unknown report shapes and non-informational alerts cannot hide in green statuses', () => {
  const zero = checks();
  zero[1].output = { title: 'Success', summary: 'Found 0 project alerts', text: null };
  assert.deepEqual(evaluateSocket(zero, head, [], NOW), []);
  zero[1].output = {
    title: 'Complete with warnings',
    summary: 'Found 0 project alerts',
    text: 'Unparsed finding',
  };
  assert.throws(() => evaluateSocket(zero, head, [], NOW), /zero-alert/);
  const runs = warned();
  runs[1].output.summary = 'Found 2 project alerts';
  assert.throws(() => evaluateSocket(runs, head, [], NOW), /count/);
  runs[1].output.text = '';
  assert.throws(() => evaluateSocket(runs, head, [], NOW));
  runs[1].output = { title: 'Success', summary: 'some unsupported response' };
  assert.throws(() => evaluateSocket(runs, head, [], NOW), /explicit clean/);
  runs[1].output = {
    title: 'warning',
    summary: 'Found 1 project alert',
    text: detail.replace('Low adoption', 'Network access'),
  };
  assert.throws(
    () =>
      evaluateSocket(
        runs,
        head,
        [{ ...warning, type: 'Network access', ...dates, reason: 'x'.repeat(90) }],
        NOW
      ),
    /remediation/
  );
});
test('dependency fingerprints include exact locked bytes and package manager, independent of JSON key order', () => {
  const manifest = { dependencies: { a: '1.0.0' }, packageManager: 'pnpm@11.14.0' };
  const original = dependencyFingerprint(manifest, 'lock');
  assert.equal(
    original,
    dependencyFingerprint(
      { packageManager: manifest.packageManager, dependencies: manifest.dependencies },
      'lock'
    )
  );
  assert.notEqual(original, dependencyFingerprint(manifest, 'other lock'));
  assert.notEqual(
    original,
    dependencyFingerprint({ ...manifest, packageManager: 'pnpm@12' }, 'lock')
  );
  assert.notEqual(
    original,
    dependencyFingerprint({ ...manifest, dependencies: { a: '2.0.0' } }, 'lock')
  );
});
test('early artifact identity comes from the package resolution table, never snapshots or arbitrary tarball URLs', () => {
  const lock =
    "packages:\n  '@scope/pkg@1.0.0':\n    resolution: {integrity: sha512-YQ==}\nsnapshots:\n  '@scope/pkg@1.0.0': {}\n";
  assert.equal(lockedIntegrity(lock, '@scope/pkg@1.0.0'), 'sha512-YQ==');
  assert.throws(() => lockedIntegrity(lock, '@scope/pkg@2.0.0'), /not locked/);
  assert.throws(
    () =>
      lockedIntegrity(
        lock.replace('sha512-YQ==}', 'sha512-YQ==, tarball: https://attacker.invalid/pkg}'),
        '@scope/pkg@1.0.0'
      ),
    /non-registry/
  );
  assert.throws(() => lockedIntegrity(lock + 'packages:\n', '@scope/pkg@1.0.0'), /Ambiguous/);
});
test('queue and merged-main scans use the API-verified member revision, including reviewed fork contributions', async () => {
  const repository = 'owner/repository';
  const queueBase = 'c'.repeat(40);
  const event = {
    merge_group: {
      head_ref: `refs/heads/gh-readonly-queue/main/pr-17-${queueBase}`,
      base_sha: queueBase,
      head_sha: 'd'.repeat(40),
    },
  };
  const pull = {
    state: 'open',
    base: { ref: 'main', repo: { full_name: repository } },
    head: { sha: head, repo: { full_name: 'contributor/fork' } },
  };
  assert.equal(
    await socketHead(event, repository, null, async (path) => {
      assert.equal(path, `repos/${repository}/pulls/17`);
      return pull;
    }),
    head
  );
  await assert.rejects(
    () => socketHead(event, repository, null, async () => ({ ...pull, state: 'closed' })),
    /identity/
  );
  await assert.rejects(
    () => socketHead({ merge_group: { head_ref: 'attacker' } }, repository, null),
    /identity/
  );
  const merged = { ...pull, merged_at: '2026-11-01', merge_commit_sha: 'b'.repeat(40) };
  assert.equal(
    await socketHead({ after: merged.merge_commit_sha }, repository, null, async (path) => {
      assert.equal(path, `repos/${repository}/commits/${merged.merge_commit_sha}/pulls`);
      return [merged];
    }),
    head
  );
  const context = queueComposition({ pull_request: {} }, queueBase);
  assert.ok(context, 'PR merge revisions must permit reviewed composition');
  assert.equal(context.base, queueBase);
  assert.ok(context.candidate.lock.includes('packages:'));
});
test('dispatches and schedules compare against current trusted main without a bootstrap Socket revision', async () => {
  const repository = 'owner/repository';
  const current = 'b'.repeat(40);
  const request = async (path) => {
    assert.equal(path, `repos/${repository}/commits/main`);
    return { sha: current };
  };
  assert.equal(
    await eventBase({ repository: { default_branch: 'main' } }, repository, request),
    current
  );
  assert.equal(await eventBase({}, repository, request), current);
  assert.equal(
    await eventBase({ pull_request: { base: { sha: head } } }, repository, request),
    head
  );
  await assert.rejects(() => eventBase({}, repository, async () => ({})), /trusted main/);
});
test('a queue combines independent reviewed updates without admitting new artifacts, patches, or direct declarations', () => {
  const stanza = (name, version) =>
    `  ${name}@${version}:\n    resolution: {integrity: sha512-${version}}\n`;
  const importer = (name, version) =>
    `      ${name}:\n        specifier: ${version}\n        version: ${version}\n`;
  const input = (a, b) => ({
    manifest: { dependencies: { a, b }, packageManager: 'pnpm@11' },
    lock: `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n${importer('a', a)}${importer('b', b)}packages:\n${stanza('a', a)}${stanza('b', b)}snapshots:\n  a@${a}: {}\n  b@${b}: {}\n`,
  });
  const base = input('2', '1');
  const reviewed = input('1', '2');
  const queue = input('2', '2');
  assert.equal(reviewedComposition(queue, base, reviewed), true);
  assert.equal(reviewedComposition(input('3', '2'), base, reviewed), false);
  assert.equal(
    reviewedComposition({ ...queue, manifest: { ...queue.manifest, engines: {} } }, base, reviewed),
    false
  );
  const left = input('2', '1');
  const right = {
    ...left,
    lock: left.lock
      .replace('sha512-2', 'sha512-other')
      .replace('  a@2: {}', '  a@2:\n    dependencies:\n      b: 1'),
  };
  const mixed = {
    ...left,
    lock: left.lock.replace('  a@2: {}', '  a@2:\n    dependencies:\n      b: 1'),
  };
  assert.equal(reviewedComposition(mixed, left, right), false);
  assert.equal(
    reviewedComposition(
      { ...queue, lock: queue.lock.replace('sha512-2', 'sha512-tampered') },
      base,
      reviewed
    ),
    false
  );
  assert.equal(
    reviewedComposition(
      { ...queue, lock: `patchedDependencies:\n  a@2: new-patch\n${queue.lock}` },
      base,
      reviewed
    ),
    false
  );
  assert.equal(
    reviewedComposition(
      { ...queue, manifest: { ...queue.manifest, dependencies: { a: '3', b: '2' } } },
      base,
      reviewed
    ),
    false
  );
  assert.equal(
    reviewedComposition(
      {
        ...queue,
        lock: `${queue.lock}  a@2:\n    dependencies:\n      hidden: link:../../../hidden\n`,
      },
      base,
      reviewed
    ),
    false
  );
  const redirected = queue.lock.replace('version: 2', 'version: link:../../../hidden');
  assert.equal(reviewedComposition({ ...queue, lock: redirected }, base, reviewed), false);
  const bypasses = [
    redirected.replace('      a:', '# comment\n      a:'),
    redirected.replace('importers:', 'importers: # comment'),
    redirected.replace('importers:', 'importers: {} # comment'),
    redirected.replace('    dependencies:', '     dependencies:'),
    redirected.replace('  .:', '  .: {}'),
    redirected.replace('      a:', '    dependencies:\n      a:'),
    redirected.replace('      a:', '  .:\n    dependencies:\n      a:'),
    queue.lock.replace('packages:', 'packages: # comment'),
    queue.lock.replace('snapshots:', 'snapshots: {}'),
    queue.lock.replace("lockfileVersion: '9.0'\n", ''),
    queue.lock.replace('snapshots:\n', ''),
    `${queue.lock}unknown: {}\n`,
  ];
  for (const lock of bypasses)
    assert.throws(
      () => reviewedComposition({ ...queue, lock }, base, reviewed),
      /lockfile|importer/
    );
});
test('GitHub evidence pagination cannot miss a later blocking advisory', async () => {
  const requests = [];
  const result = await githubPages('advisories?type=reviewed', undefined, async (path) => {
    requests.push(path);
    return path.endsWith('page=1') ? Array(100).fill('first') : ['later blocking advisory'];
  });
  assert.equal(result.length, 101);
  assert.equal(result.at(-1), 'later blocking advisory');
  assert.equal(requests.length, 2);
  await assert.rejects(() => githubPages('test', 'items', async () => ({})), /Malformed/);
});
test('transient evidence requests retry within a bound, while authorization and malformed evidence still fail', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () =>
      ++calls === 1 ? new Response('', { status: 503 }) : Response.json({ verified: true });
    assert.deepEqual(await fetchJson('https://registry.npmjs.org/test'), { verified: true });
    assert.equal(calls, 2);
    calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return new Response('', { status: 403 });
    };
    await assert.rejects(() => fetchJson('https://registry.npmjs.org/test'), /403/);
    assert.equal(calls, 1);
    globalThis.fetch = async () => new Response('not JSON');
    await assert.rejects(() => fetchJson('https://registry.npmjs.org/test'), SyntaxError);
  } finally {
    globalThis.fetch = original;
  }
});
test('artifact review receipts bind dates, registry integrity, source identity and comparison output', () => {
  const comparison = [
    {
      file: 'lib/index.js',
      publishedSha256: 'b'.repeat(64),
      source: 'lib/index.js',
      sourceBlob: head,
      method: 'identical',
    },
  ];
  const review = {
    ...dates,
    integrity: 'sha512-YQ==',
    evidence: 'x'.repeat(90),
    comparison,
    source: {
      repository: 'owner/package',
      commit: head,
      tag: 'v1.0.0',
      comparisonSha256: comparisonDigest(comparison),
    },
  };
  const manifest = { gitHead: head, dist: { integrity: review.integrity } };
  assert.deepEqual(reviewFailures(review, manifest, NOW), []);
  const reordered = comparison
    .toReversed()
    .map((file) => Object.fromEntries(Object.entries(file).reverse()));
  assert.equal(comparisonDigest(reordered), review.source.comparisonSha256);
  assert.deepEqual(reviewFailures({ ...review, comparison: reordered }, manifest, NOW), []);
  const multiple = [...comparison, { ...comparison[0], file: 'lib/other.js' }];
  assert.equal(comparisonDigest(multiple), comparisonDigest(multiple.toReversed()));
  for (const change of [
    { integrity: 'sha512-Yg==' },
    { expires: '2026-11-01' },
    { evidence: '' },
    { evidence: ' '.repeat(100) },
    { comparison: [] },
  ]) {
    assert.ok(reviewFailures({ ...review, ...change }, manifest, NOW).length);
  }
  assert.ok(reviewFailures(review, { ...manifest, gitHead: 'b'.repeat(40) }, NOW).length);
  const incomplete = { ...comparison[0] };
  delete incomplete.source;
  delete incomplete.sourceBlob;
  assert.ok(
    reviewFailures(
      {
        ...review,
        comparison: [incomplete],
        source: { ...review.source, comparisonSha256: comparisonDigest([incomplete]) },
      },
      manifest,
      NOW
    ).length
  );
  assert.ok(
    reviewFailures(review, { ...manifest, scripts: { install: 'node install.js' } }, NOW).length
  );
});
test('the offline source comparison rejects changed published code and names excluded convenience bundles', () => {
  const root = mkdtempSync(join(tmpdir(), 'dependency-source-'));
  try {
    const published = join(root, 'published');
    const source = join(root, 'source');
    for (const path of [join(published, 'lib'), join(published, 'dist'), join(source, 'lib')])
      mkdirSync(path, { recursive: true });
    for (const path of [published, source])
      writeFileSync(join(path, 'lib/index.js'), 'module.exports = 1;');
    writeFileSync(join(published, 'dist/convenience.min.js'), 'minified convenience');
    writeFileSync(
      join(published, 'package.json'),
      JSON.stringify({
        main: 'lib/index.js',
        bin: 'bin/tool',
        exports: { '.': './lib/index.js', './data': './data.json' },
      })
    );
    const proof = compareRuntime(published, source);
    assert.equal(proof.comparisonSha256, comparisonDigest(proof.comparison));
    assert.equal(proof.comparison.length, 1);
    assert.equal(proof.comparison[0].method, 'identical');
    assert.equal(proof.comparison[0].file, 'lib/index.js');
    assert.equal(proof.comparison[0].source, 'lib/index.js');
    assert.deepEqual(proof.notCompared, ['dist/convenience.min.js']);
    assert.deepEqual(proof.entrypointsNotCompared, ['bin/tool', 'data.json']);
    const relativeRun = spawnSync(
      process.execPath,
      [resolve('scripts/checks/review-release-source.mjs'), '.', '../source'],
      { cwd: published, encoding: 'utf8' }
    );
    assert.equal(relativeRun.status, 0, relativeRun.stderr);
    assert.deepEqual(JSON.parse(relativeRun.stdout).notCompared, ['dist/convenience.min.js']);
    writeFileSync(join(published, 'lib/index.js'), 'module.exports = 2;');
    assert.throws(() => compareRuntime(published, source), /Source comparison failed/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('the pre-install CLI runs no pnpm script or installation when the base dependency graph is unchanged', () => {
  const root = mkdtempSync(join(tmpdir(), 'dependency preflight '));
  try {
    const bin = join(root, 'bin');
    mkdirSync(bin);
    const manifest = '{"dependencies":{"a":"1.0.0"}}';
    const lock = 'lockfileVersion: 9';
    writeFileSync(join(root, 'package.json'), manifest);
    writeFileSync(join(root, 'pnpm-lock.yaml'), lock);
    writeFileSync(join(root, 'event.json'), JSON.stringify({ before: head }));
    for (const name of ['pnpm', 'git']) {
      const file = join(bin, `${name}.cjs`);
      const body =
        name === 'pnpm'
          ? `if(process.argv[2]!=='config')process.exit(90);console.log(process.argv[4]==='minimumReleaseAge'?'10080':'[]');`
          : `process.stdout.write(process.argv[2]==='cat-file'?'${head} commit 100':process.argv[3].endsWith(':package.json')?${JSON.stringify(manifest)}:${JSON.stringify(lock)});`;
      writeFileSync(file, body);
    }
    const run = () =>
      spawnSync(
        process.execPath,
        ['--import', cliLoader, resolve('scripts/checks/dependency-security.mjs')],
        {
          cwd: root,
          encoding: 'utf8',
          env: {
            ...process.env,
            GITHUB_TOKEN: '',
            GH_TOKEN: '',
            GITHUB_EVENT_PATH: join(root, 'event.json'),
          },
        }
      );
    const result = run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /dependency graph unchanged/);
    writeFileSync(
      join(bin, 'gh.cjs'),
      `console.error('Unexpected API fallback');process.exit(91);`
    );
    writeFileSync(
      join(bin, 'git.cjs'),
      `process.stdout.write(process.argv[2]==='cat-file'?'${head} commit 100':'invalid JSON');`
    );
    const invalid = run();
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /JSON/);
    assert.doesNotMatch(invalid.stderr, /Unexpected API fallback/);
    writeFileSync(join(bin, 'pnpm.cjs'), "console.error('Policy probe failed');process.exit(92);");
    const failedCommand = run();
    assert.notEqual(failedCommand.status, 0);
    assert.match(failedCommand.stderr, /Policy probe failed/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
describe('authenticated PR dependency composition', () => {
  const repository = 'owner/repository';
  const oldBase = 'a'.repeat(40);
  const parent = 'b'.repeat(40);
  const head = 'c'.repeat(40);
  const candidate = 'd'.repeat(40);
  const identity = { candidate, checkout: candidate };
  function fixture() {
    const event = { number: 17, pull_request: { head: { sha: head }, base: { sha: oldBase } } };
    const responses = {
      [`repos/${repository}/pulls/17`]: {
        state: 'open',
        base: { sha: oldBase, ref: 'main', repo: { full_name: repository } },
        head: { sha: head },
        merge_commit_sha: candidate,
      },
      [`repos/${repository}/git/commits/${candidate}`]: {
        sha: candidate,
        parents: [{ sha: parent }, { sha: head }],
      },
      [`repos/${repository}/commits/main`]: { sha: parent },
    };
    const request = async (path) => {
      assert.ok(Object.hasOwn(responses, path), `Unexpected evidence request: ${path}`);
      return responses[path];
    };
    return { event, responses, request };
  }
  function graph(a, b) {
    const importer = (name, version) =>
      `      ${name}:\n        specifier: ${version}\n        version: ${version}\n`;
    const artifact = (name, version) =>
      `  ${name}@${version}:\n    resolution: {integrity: sha512-${version}}\n`;
    return {
      manifest: { dependencies: { a, b }, packageManager: 'pnpm@11' },
      lock: `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n${importer('a', a)}${importer('b', b)}packages:\n${artifact('a', a)}${artifact('b', b)}snapshots:\n  a@${a}: {}\n  b@${b}: {}\n`,
    };
  }
  test('a PR integration uses its authenticated main parent despite stale event and API base snapshots', async () => {
    const { event, request } = fixture();
    const base = await compositionBase(event, repository, oldBase, identity, request);
    assert.equal(base, parent);
    const inputs = { [oldBase]: graph('1', '1'), [parent]: graph('2', '1') };
    const scanned = graph('1', '2');
    const merged = graph('2', '2');
    assert.equal(reviewedComposition(merged, inputs[oldBase], scanned), false);
    assert.equal(reviewedComposition(merged, inputs[base], scanned), true);
  });
  test('PR identity, checkout, exact merge and current-main evidence fail closed', async () => {
    const paths = {
      pull: `repos/${repository}/pulls/17`,
      commit: `repos/${repository}/git/commits/${candidate}`,
      main: `repos/${repository}/commits/main`,
    };
    const mutations = [
      (f) => {
        f.responses[paths.pull].state = 'closed';
      },
      (f) => {
        f.responses[paths.pull].head.sha = oldBase;
      },
      (f) => {
        f.responses[paths.pull].base.ref = 'untrusted';
      },
      (f) => {
        f.responses[paths.pull].base.repo.full_name = 'attacker/repository';
      },
      (f) => {
        f.responses[paths.pull].merge_commit_sha = oldBase;
      },
      (f) => {
        f.responses[paths.commit].sha = oldBase;
      },
      (f) => {
        f.responses[paths.commit].parents = [];
      },
      (f) => {
        f.responses[paths.commit].parents.pop();
      },
      (f) => {
        f.responses[paths.commit].parents.push({ sha: oldBase });
      },
      (f) => {
        f.responses[paths.commit].parents.reverse();
      },
      (f) => {
        f.responses[paths.commit].parents[0].sha = oldBase;
      },
      (f) => {
        f.responses[paths.commit].parents[1].sha = oldBase;
      },
      (f) => {
        f.responses[paths.main].sha = oldBase;
      },
      (f) => {
        f.responses[paths.main].sha = 'malformed';
      },
      (f) => {
        f.event.number = -1;
      },
      (f) => {
        f.event.pull_request.head.sha = 'malformed';
      },
    ];
    for (const mutate of mutations) {
      const f = fixture();
      mutate(f);
      await assert.rejects(() =>
        compositionBase(f.event, repository, oldBase, identity, f.request)
      );
    }
    const f = fixture();
    for (const invalid of [
      { candidate: 'malformed', checkout: candidate },
      { candidate, checkout: head },
    ]) {
      await assert.rejects(() => compositionBase(f.event, repository, oldBase, invalid, f.request));
    }
    await assert.rejects(
      () =>
        compositionBase(f.event, repository, oldBase, identity, async () => {
          throw new Error('API unavailable');
        }),
      /API unavailable/
    );
  });
  test('queue, push and dispatch composition retain their established immutable base handling', async () => {
    const unexpected = async () => {
      throw new Error('Unexpected PR evidence request');
    };
    for (const event of [{ merge_group: { base_sha: parent } }, { before: parent }, {}]) {
      assert.equal(await compositionBase(event, repository, parent, {}, unexpected), parent);
    }
  });
  function socketChecks() {
    return ['Socket Security: Project Report', 'Socket Security: Pull Request Alerts'].map(
      (name, index) => ({
        id: index + 1,
        name,
        head_sha: head,
        status: 'completed',
        conclusion: 'success',
        completed_at: new Date().toISOString(),
        app: { id: 156372, slug: 'socket-security' },
        output: {
          title: index ? 'Success' : 'Project Report: Success',
          text: '',
          summary: index
            ? '|PR #1 Alerts|✅|No new dependency alerts|'
            : '|Report|Status|Message|\n|---|---|---|\n|Project report|✅|[View full report](https://socket.dev/dashboard/org/org/sbom/123)|\n\nClick through to the see the full socket security project report page for this commit to see information about every dependency in this project.',
        },
      })
    );
  }
  test('the pre-install CLI authenticates the PR parent and still rejects unreviewed artifacts', () => {
    const root = mkdtempSync(join(tmpdir(), 'dependency PR parent '));
    try {
      const { event, responses } = fixture();
      const merged = graph('2', '2');
      const stale = graph('1', '1');
      const scanned = graph('1', '2');
      for (const [sha, input] of [
        [oldBase, stale],
        [parent, graph('2', '1')],
        [head, scanned],
      ]) {
        for (const [file, value] of [
          ['package.json', JSON.stringify(input.manifest)],
          ['pnpm-lock.yaml', input.lock],
        ]) {
          responses[`repos/${repository}/contents/${file}?ref=${sha}`] = {
            encoding: 'base64',
            content: Buffer.from(value).toString('base64'),
          };
        }
      }
      responses[`repos/${repository}/commits/${head}/check-runs?per_page=100&page=1`] = {
        check_runs: socketChecks(),
      };
      writeFileSync(join(root, 'responses.json'), JSON.stringify(responses));
      writeFileSync(join(root, 'event.json'), JSON.stringify(event));
      writeFileSync(join(root, 'package.json'), JSON.stringify(merged.manifest));
      writeFileSync(join(root, 'pnpm-lock.yaml'), merged.lock);
      const scripts = {
        pnpm: "if(process.argv[2]!=='config')process.exit(90);console.log(process.argv[4]==='minimumReleaseAge'?'10080':'[]');",
        git: `const command=process.argv[2];if(command==='rev-parse')process.stdout.write('${candidate}');else if(command==='cat-file')process.stdout.write('${oldBase} commit 100');else if(command==='show')process.stdout.write(process.argv[3].endsWith(':package.json')?${JSON.stringify(JSON.stringify(stale.manifest))}:${JSON.stringify(stale.lock)});else process.exit(91);`,
        gh: "const fs=require('node:fs');const key=process.argv[3];const data=JSON.parse(fs.readFileSync('responses.json','utf8'));if(!Object.hasOwn(data,key))throw new Error('Unexpected request '+key);fs.appendFileSync('requests.log',key+'\\n');console.log(JSON.stringify(data[key]));",
      };
      mkdirSync(join(root, 'bin'));
      for (const [name, body] of Object.entries(scripts)) {
        writeFileSync(join(root, 'bin', `${name}.cjs`), body);
      }
      const run = () =>
        spawnSync(
          process.execPath,
          ['--import', cliLoader, resolve('scripts/checks/dependency-security.mjs')],
          {
            cwd: root,
            encoding: 'utf8',
            env: {
              ...process.env,
              GITHUB_TOKEN: '',
              GH_TOKEN: '',
              GITHUB_ACTIONS: 'false',
              GITHUB_REPOSITORY: repository,
              GITHUB_SHA: candidate,
              GITHUB_EVENT_PATH: join(root, 'event.json'),
            },
          }
        );
      const valid = run();
      assert.equal(valid.status, 0, valid.stdout + valid.stderr);
      assert.match(valid.stdout, /Dependency Security passed/);
      assert.match(
        readFileSync(join(root, 'requests.log'), 'utf8'),
        new RegExp(`contents/package.json\\?ref=${parent}`)
      );
      responses[`repos/${repository}/commits/main`].sha = oldBase;
      writeFileSync(join(root, 'responses.json'), JSON.stringify(responses));
      writeFileSync(join(root, 'package.json'), JSON.stringify(scanned.manifest));
      writeFileSync(join(root, 'pnpm-lock.yaml'), scanned.lock);
      writeFileSync(join(root, 'requests.log'), '');
      const exact = run();
      assert.equal(exact.status, 0, exact.stdout + exact.stderr);
      assert.doesNotMatch(
        readFileSync(join(root, 'requests.log'), 'utf8'),
        /pulls\/17|git\/commits|commits\/main/
      );
      responses[`repos/${repository}/commits/main`].sha = parent;
      writeFileSync(join(root, 'responses.json'), JSON.stringify(responses));
      writeFileSync(join(root, 'package.json'), JSON.stringify(merged.manifest));
      writeFileSync(
        join(root, 'pnpm-lock.yaml'),
        merged.lock.replace('sha512-2', 'sha512-unreviewed')
      );
      const invalid = run();
      assert.notEqual(invalid.status, 0);
      assert.match(invalid.stderr, /outside trusted-base and Socket-reviewed inputs/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
