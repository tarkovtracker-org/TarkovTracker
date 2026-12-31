import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { extractZip, listZipEntries, zipEntryErrors } from '../preview/archive.mjs';
import { resolveProfileOutputs } from '../preview/build-profile.mjs';
import {
  ENVIRONMENTS,
  planPreview,
  publishControllerFailure,
  publishResult,
  reconcileMissingPreviewStatuses,
  successMarker,
  verifyForDeploy,
  verifyManifest,
} from '../preview/controller.mjs';
import { deploymentRecordErrors, parseWranglerOutput } from '../preview/deployment.mjs';
import { buildManifest, digestDirectory, manifestShapeErrors } from '../preview/manifest.mjs';
import { dependabotPreviewInput, readinessEligible } from '../preview/ready-policy.mjs';
import { mergeRecordName } from '../preview/merge-record.mjs';
import {
  ARTIFACT_NAME,
  MANIFEST_FILE,
  PAGES_DOMAIN,
  PREVIEW_PROFILE_VERSION,
  isValidPreviewBranch,
  previewAppUrl,
  previewBranchName,
  previewBuildEnv,
  resolveBuildProfile,
} from '../preview/profile.mjs';
import { FULL_VALIDATION_JOBS } from '../preview/queue-reuse.mjs';
import { isForbiddenRequest, waitForDeployment } from '../preview/smoke/readiness.mjs';
import { english, readPreviewSeo } from '../preview/smoke/seo-copy.mjs';
import { countApiCalls } from './helpers/api-count.mjs';
import { toolingPaths } from './helpers/queue-preview-scope.mjs';
import { buildZip } from './helpers/zip.mjs';
const PREVIEW_OPT_IN_START = '2026-09-26T04:12:26Z';
process.env.PREVIEW_OPT_IN_START = PREVIEW_OPT_IN_START;
process.env.REVIEW_ADMISSION_APP_ID = '5328610';
process.env.REVIEW_ADMISSION_BOT_ID = '342940170';
process.env.REVIEW_ADMISSION_INSTALLATION_ID = '171673328';
const sha = (letter) => letter.repeat(40);
const HEAD = sha('a');
const BASE = sha('b');
const MERGE = sha('c');
const TREE = sha('d');
const REPO = { owner: 'tarkovtracker-org', repo: 'TarkovTracker' };
const REPO_NAME = 'tarkovtracker-org/TarkovTracker';
const FORK_NAME = 'someone/TarkovTracker';
const PREVIOUS_PREVIEW_RUN_ID = 444;
const PREVIOUS_PREVIEW_URL = `https://github.com/${REPO_NAME}/actions/runs/${PREVIOUS_PREVIEW_RUN_ID}`;
function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'preview-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/* ------------------------------------------------------------------------------------------ */
/* Profile                                                                                     */
/* ------------------------------------------------------------------------------------------ */
test('preview SEO expects candidate copy even when the trusted checkout has different copy', (t) => {
  const file = join(tempDir(t), 'candidate-en.json');
  const candidate = structuredClone(english);
  candidate.seo.routes.kappa = {
    title: 'Revised Kappa guide',
    description: 'Updated Kappa guide description.',
  };
  writeFileSync(file, JSON.stringify(candidate));
  const seo = readPreviewSeo(file);
  assert.deepEqual(seo.routes.kappa, candidate.seo.routes.kappa);
  assert.notDeepEqual(seo.routes.kappa, english.seo.routes.kappa);
  assert.deepEqual(seo.routes.tasks, english.seo.routes.tasks);
  assert.equal(seo.site_name, english.seo.site_name);
  assert.throws(() => readPreviewSeo(file + '.missing'), { code: 'ENOENT' });
  writeFileSync(file, '{"seo":{}}');
  assert.throws(() => readPreviewSeo(file), /Missing SEO copy/);
});
test('preview branch names are deterministic, alias-safe and never the production branch', () => {
  assert.equal(previewBranchName({ pullRequest: 123 }), 'preview-pr-123');
  const staging = previewBranchName({ branch: 'wip/release-1.80.2-1234567890-1' });
  assert.ok(isValidPreviewBranch(staging), staging);
  assert.ok(staging.length <= 28);
  assert.equal(staging, previewBranchName({ branch: 'wip/release-1.80.2-1234567890-1' }));
  assert.notEqual(staging, previewBranchName({ branch: 'wip/release-1.80.2-1234567890-2' }));
  assert.equal(previewBranchName({ branch: 'locales' }), previewBranchName({ branch: 'locales' }));
  assert.throws(() => previewBranchName({ branch: 'main' }), /non-production/);
  assert.throws(() => previewBranchName({}), /non-production/);
  for (const bad of ['main', 'preview-', 'Preview-PR-1', 'pr-1', 'preview-' + 'x'.repeat(30), ''])
    assert.equal(isValidPreviewBranch(bad), false, bad);
  assert.equal(previewAppUrl('preview-pr-7'), `https://preview-pr-7.${PAGES_DOMAIN}`);
  assert.throws(() => previewAppUrl('main'));
});
test('build profiles keep production for main and use anonymous settings elsewhere', () => {
  assert.deepEqual(resolveBuildProfile({ eventName: 'push', refName: 'main' }), {
    profile: 'production',
  });
  assert.deepEqual(resolveBuildProfile({ eventName: 'workflow_dispatch', refName: 'main' }), {
    profile: 'production',
  });
  const pr = resolveBuildProfile({ eventName: 'pull_request', pullRequest: '42' });
  assert.equal(pr.profile, 'preview');
  assert.equal(pr.previewBranch, 'preview-pr-42');
  assert.equal(pr.appUrl, `https://preview-pr-42.${PAGES_DOMAIN}`);
  const staging = resolveBuildProfile({
    eventName: 'workflow_dispatch',
    refName: 'wip/release-1.2.3-1-1',
  });
  assert.equal(staging.profile, 'preview');
  assert.ok(staging.previewBranch.startsWith('preview-wip-release'));
  const env = previewBuildEnv('preview-pr-42');
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(env.CI, 'true');
  assert.equal(env.APP_URL, `https://preview-pr-42.${PAGES_DOMAIN}`);
  for (const key of [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'NUXT_SUPABASE_SERVICE_KEY',
    'GA_MEASUREMENT_ID',
    'CLARITY_PROJECT_ID',
    'NUXT_PUBLIC_CLIENT_LOG_SINK_URL',
    'NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL',
    'NUXT_LOG_SINK_URL',
    'STRIPE_SECRET_KEY',
    'STRIPE_PORTAL_CONFIGURATION_ID',
    'STRIPE_PRICE_SCAV_MONTHLY',
    'STRIPE_PRICE_CHAD_YEARLY',
    'NUXT_PUBLIC_TURNSTILE_SITE_KEY',
    'NUXT_TURNSTILE_SECRET_KEY',
  ])
    assert.equal(env[key], '', key);
  assert.throws(() => previewBuildEnv('main'));
});
test('the Validate profile step passes production inputs through and clears them for previews', () => {
  const inputs = {
    CLARITY_PROJECT_ID: 'clarity',
    GA_MEASUREMENT_ID: 'G-TEST',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'anon',
    CODECOV_TOKEN: 'codecov',
  };
  const production = resolveProfileOutputs({ ...inputs, EVENT_NAME: 'push', REF_NAME: 'main' });
  assert.equal(production.decision.profile, 'production');
  assert.equal(production.buildEnv.APP_URL, 'https://tarkovtracker.org');
  assert.equal(production.buildEnv.SUPABASE_URL, inputs.SUPABASE_URL);
  assert.equal(production.buildEnv.GA_MEASUREMENT_ID, 'G-TEST');
  const preview = resolveProfileOutputs({ ...inputs, EVENT_NAME: 'pull_request', PR_NUMBER: '7' });
  assert.equal(preview.decision.profile, 'preview');
  assert.equal(preview.buildEnv.APP_URL, `https://preview-pr-7.${PAGES_DOMAIN}`);
  for (const key of Object.keys(inputs)) assert.equal(preview.buildEnv[key], '', key);
  const staging = resolveProfileOutputs({
    ...inputs,
    EVENT_NAME: 'workflow_dispatch',
    REF_NAME: 'wip/release-1.2.3-1-1',
  });
  assert.equal(staging.decision.profile, 'preview');
  assert.equal(staging.buildEnv.SUPABASE_ANON_KEY, '');
  assert.throws(() => resolveProfileOutputs({ EVENT_NAME: 'pull_request', PR_NUMBER: '' }));
});
test('queue CI dispatches, deploys and reports only its live integration revision', async (t) => {
  const branch = 'gh-readonly-queue/main/pr-42-example';
  const previewBranch = previewBranchName({ branch });
  const f = fakeGithub(t, {
    run: { event: 'merge_group', head_branch: branch, pull_requests: [] },
    commits: { [HEAD]: { tree: { sha: TREE }, parents: [{ sha: BASE }, { sha: MERGE }] } },
    manifest: {
      pullRequest: null,
      headSha: HEAD,
      baseSha: BASE,
      checkedOutSha: HEAD,
      previewBranch,
      appUrl: previewAppUrl(previewBranch),
    },
  });
  const core = fakeCore();
  const args = { github: f.github, core, workspace: tempDir(t) };
  const automatic = await planPreview({ ...args, context: workflowRunContext(f.state.run) });
  assert.equal(automatic.action, 'request');
  assert.equal(f.state.dispatches.length, 1);
  assert.equal(f.state.dispatches[0].inputs.run_id, String(f.state.run.id));
  const decision = await planPreview({
    ...args,
    workspace: tempDir(t),
    context: workflowDispatchContext(),
    inputs: f.state.dispatches[0].inputs,
  });
  assert.equal(decision.action, 'deploy');
  assert.equal(decision.runEvent, 'merge_group');
  assert.equal(decision.baseSha, BASE);
  await verifyForDeploy({
    ...args,
    context: workflowDispatchContext(),
    queue: true,
    decision,
    destination: tempDir(t),
  });
  assert.equal(
    await publishResult({
      ...args,
      context: workflowDispatchContext(),
      queue: true,
      decision,
      outcomes: { deploy: 'success', smoke: 'success' },
    }),
    'success'
  );
  assert.equal(f.state.statuses.at(-1).sha, HEAD);
  f.state.queueSha = MERGE;
  await assert.rejects(
    verifyForDeploy({
      ...args,
      context: workflowDispatchContext(),
      queue: true,
      decision,
      destination: tempDir(t),
    }),
    /Queue revision moved/
  );
});
function queueFixture(t) {
  const branch = 'gh-readonly-queue/main/pr-42-example';
  const previewBranch = previewBranchName({ branch });
  return fakeGithub(t, {
    run: { event: 'merge_group', head_branch: branch, pull_requests: [] },
    commits: { [HEAD]: { tree: { sha: TREE }, parents: [{ sha: BASE }] } },
    manifest: {
      pullRequest: null,
      headSha: HEAD,
      baseSha: BASE,
      checkedOutSha: HEAD,
      previewBranch,
      appUrl: previewAppUrl(previewBranch),
    },
  });
}
test('obsolete queue candidates produce a failure decision without dispatching', async (t) => {
  for (const status of [404, 422]) {
    const f = queueFixture(t);
    f.state.queueRefError = Object.assign(new Error('Not Found'), { status });
    const decision = await planPreview({
      github: f.github,
      core: fakeCore(),
      workspace: tempDir(t),
      context: workflowRunContext(f.state.run),
    });
    assert.equal(decision.action, 'fail');
    assert.equal(decision.state, 'failure');
    assert.match(decision.description, /Queue ref is no longer available/);
    assert.equal(f.state.dispatches.length, 0);
    assert.equal(f.state.statuses.at(-1).state, 'failure');
  }
  const f = queueFixture(t);
  f.state.mainSha = MERGE;
  const decision = await planPreview({
    github: f.github,
    core: fakeCore(),
    workspace: tempDir(t),
    context: workflowRunContext(f.state.run),
  });
  assert.equal(decision.action, 'fail');
  assert.match(decision.description, /Queue base is no longer current main/);
});
test('queue API outages remain errors rather than obsolete candidates', async (t) => {
  const f = queueFixture(t);
  f.state.queueRefError = Object.assign(new Error('Service unavailable'), { status: 503 });
  await assert.rejects(
    planPreview({
      github: f.github,
      core: fakeCore(),
      workspace: tempDir(t),
      context: workflowRunContext(f.state.run),
    }),
    /Service unavailable/
  );
});
test('deleted or rebased queue entries cannot upload or publish success', async (t) => {
  for (const change of ['deleted', 'rebased']) {
    const f = queueFixture(t);
    const args = {
      github: f.github,
      core: fakeCore(),
      context: workflowDispatchContext(),
      queue: true,
    };
    const decision = await planPreview({
      ...args,
      workspace: tempDir(t),
      inputs: { run_id: '900', queue: 'true' },
    });
    assert.equal(decision.action, 'deploy');
    if (change === 'deleted')
      f.state.queueRefError = Object.assign(new Error('Not Found'), { status: 404 });
    else f.state.mainSha = MERGE;
    // A queue entry never gets the PR-head base-movement report, even while it owns the result.
    f.state.previewStatuses = [interimStatus(workflowDispatchContext().runId, 20)];
    await assert.rejects(
      verifyForDeploy({ ...args, decision, destination: tempDir(t) }),
      /obsolete/
    );
    assert.equal(
      await publishResult({
        ...args,
        decision,
        outcomes: { deploy: 'success', smoke: 'success' },
      }),
      'obsolete'
    );
    assert.equal(
      f.state.statuses.some((status) => ['success', 'failure'].includes(status.state)),
      false
    );
  }
});
/* ------------------------------------------------------------------------------------------ */
/* Archive                                                                                     */
/* ------------------------------------------------------------------------------------------ */
test('archive extraction accepts regular files and rejects every unsafe entry shape', (t) => {
  const dir = tempDir(t);
  const good = buildZip([
    { name: 'dist/' },
    { name: 'dist/index.html', data: '<html></html>', method: 8 },
    { name: 'dist/_nuxt/app.js', data: 'console.log(1)' },
  ]);
  assert.equal(extractZip(good, dir), 3);
  assert.equal(readFileSync(join(dir, 'dist/index.html'), 'utf8'), '<html></html>');
  const cases = [
    [{ name: 'link', data: 'target', mode: 0o120777 }, /symbolic link/],
    [{ name: '../escape.txt', data: 'x' }, /traversal/],
    [{ name: 'dist/../../escape.txt', data: 'x' }, /traversal/],
    [{ name: '/abs.txt', data: 'x' }, /absolute/],
    [{ name: 'dist\\win.txt', data: 'x' }, /malformed/],
    [{ name: 'dist/./dot.txt', data: 'x' }, /traversal/],
    [{ name: 'dist/fifo', data: '', mode: 0o010644 }, /special file/],
    [{ name: 'dist/enc.txt', data: 'x', flags: 1 }, /encrypted/],
    [{ name: 'dist/bad.txt', data: 'x', method: 12 }, /unsupported compression/],
  ];
  for (const [entry, pattern] of cases) {
    const archive = buildZip([entry]);
    assert.ok(zipEntryErrors(listZipEntries(archive)).length, entry.name);
    assert.throws(() => extractZip(archive, tempDir(t)), pattern, entry.name);
  }
  const duplicate = buildZip([
    { name: 'a.txt', data: '1' },
    { name: 'a.txt', data: '2' },
  ]);
  assert.throws(() => extractZip(duplicate, tempDir(t)), /duplicate/);
  const corrupt = buildZip([{ name: 'a.txt', data: 'payload', crc: 1 }]);
  assert.throws(() => extractZip(corrupt, tempDir(t)), /checksum/);
  assert.throws(() => extractZip(Buffer.from('not a zip'), tempDir(t)), /central directory/);
});
/* ------------------------------------------------------------------------------------------ */
/* Manifest                                                                                    */
/* ------------------------------------------------------------------------------------------ */
function writeDist(dir, files = { 'index.html': '<html>ok</html>', '_nuxt/app.js': 'x' }) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}
function manifestFor(dir, overrides = {}) {
  return buildManifest({
    repository: REPO_NAME,
    pullRequest: 42,
    headSha: HEAD,
    baseSha: BASE,
    checkedOutSha: MERGE,
    treeSha: TREE,
    runId: 900,
    runAttempt: 1,
    previewBranch: 'preview-pr-42',
    appUrl: previewAppUrl('preview-pr-42'),
    digest: digestDirectory(dir),
    ...overrides,
  });
}
test('digest excludes the manifest, rejects symlinks and the manifest shape is validated', (t) => {
  const dir = tempDir(t);
  writeDist(dir);
  const digest = digestDirectory(dir);
  writeFileSync(join(dir, MANIFEST_FILE), '{}');
  assert.equal(digestDirectory(dir), digest);
  writeFileSync(join(dir, '_nuxt/app.js'), 'changed');
  assert.notEqual(digestDirectory(dir), digest);
  symlinkSync('index.html', join(dir, 'link.html'));
  assert.throws(() => digestDirectory(dir), /Symbolic link/);
  rmSync(join(dir, 'link.html'));
  const manifest = manifestFor(dir);
  assert.deepEqual(manifestShapeErrors(manifest), []);
  assert.equal(manifest.version, 1);
  assert.equal(manifest.buildProfileVersion, PREVIEW_PROFILE_VERSION);
  for (const [field, value, pattern] of [
    ['version', 2, /version/],
    ['profile', 'production', /not a preview/],
    ['buildProfileVersion', 99, /profile version/],
    ['headSha', 'short', /headSha/],
    ['baseSha', 'nope', /baseSha/],
    ['digest', 'abc', /digest/],
    ['previewBranch', 'main', /preview branch/],
    ['appUrl', 'https://tarkovtracker.org', /appUrl/],
    ['pullRequest', 'x', /pullRequest/],
    ['runAttempt', '1', /run identity/],
  ]) {
    assert.ok(
      manifestShapeErrors({ ...manifest, [field]: value }).some((error) => pattern.test(error)),
      field
    );
  }
  assert.deepEqual(manifestShapeErrors({ ...manifest, pullRequest: null, baseSha: null }), []);
});
/* ------------------------------------------------------------------------------------------ */
/* Fake GitHub                                                                                 */
/* ------------------------------------------------------------------------------------------ */
function pullFixture(overrides = {}) {
  return {
    number: 42,
    state: 'open',
    draft: false,
    user: { id: 123, type: 'User' },
    head: { sha: HEAD, ref: 'feature', repo: { full_name: REPO_NAME } },
    base: { sha: BASE, ref: 'main' },
    merge_commit_sha: MERGE,
    ...overrides,
  };
}
function runFixture(overrides = {}) {
  return {
    id: 900,
    path: '.github/workflows/ci.yml',
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    head_sha: HEAD,
    head_branch: 'feature',
    head_repository: { full_name: REPO_NAME },
    head_commit: { tree_id: TREE },
    run_attempt: 1,
    updated_at: new Date(Date.now() - 120000).toISOString(),
    pull_requests: [{ number: 42, head: { sha: HEAD }, base: { sha: BASE } }],
    ...overrides,
  };
}
function previousPreviewRun(overrides = {}) {
  return {
    id: PREVIOUS_PREVIEW_RUN_ID,
    path: '.github/workflows/preview.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_repository: { full_name: REPO_NAME },
    repository: { full_name: REPO_NAME },
    status: 'completed',
    conclusion: 'success',
    ...overrides,
  };
}
function fakeCheck() {
  return {
    id: 1,
    app: { id: 15368 },
    head_sha: HEAD,
    status: 'completed',
    conclusion: 'success',
  };
}
function fakeState(options) {
  const state = fakeMutableState(options);
  state.check = fakeCheck();
  state.dispatchStatus = { id: 5, context: 'CI Result', state: 'success' };
  state.archive = null;
  state.statuses = [];
  state.pullListQueries = [];
  return state;
}
function firstOption(value, fallback) {
  return value !== undefined ? value : fallback;
}
function fakeMutableState(options) {
  return {
    pull: pullFixture(options.pull),
    pullLookups: 0,
    readyMergeAfter: options.readyMergeAfter ?? null,
    mergeTree: options.mergeTree ?? TREE,
    commits: firstOption(options.commits, {}),
    mainComparison: options.mainComparison,
    mainSha: options.mainSha ?? BASE,
    run: runFixture(options.run),
    previewStatuses: firstOption(options.previewStatuses, []),
    files: firstOption(options.files, [{ filename: 'app/a.ts' }]),
    artifacts: firstOption(options.artifacts, [{ id: 77, name: ARTIFACT_NAME, expired: false }]),
    previousRun: previousPreviewRun(options.previousRun),
    previousJobs: firstOption(options.previousJobs, [
      { name: 'Publish preview result', conclusion: 'success' },
    ]),
    previousArtifacts: firstOption(options.previousArtifacts, [
      { name: `preview-deployment-${HEAD}`, expired: false },
    ]),
    failPublish: firstOption(options.failPublish, false),
    failDispatch: firstOption(options.failDispatch, false),
    comments: firstOption(options.comments, []),
    requesterRole: firstOption(options.requesterRole, 'maintain'),
    dispatches: [],
  };
}
/** In-memory GitHub API with recorded status writes and mutable evidence. */
function fakeGithub(t, options = {}) {
  const dir = tempDir(t);
  writeDist(dir);
  const manifest = manifestFor(dir, options.manifest);
  const state = fakeState(options);
  const zipEntries = () => [
    { name: 'index.html', data: readFileSync(join(dir, 'index.html')) },
    { name: '_nuxt/app.js', data: readFileSync(join(dir, '_nuxt/app.js')), method: 8 },
    { name: MANIFEST_FILE, data: JSON.stringify(options.rawManifest ?? manifest) },
  ];
  const rest = {
    pulls: pullEndpoints(state),
    ...repoEndpoints(state),
    ...actionEndpoints(state, zipEntries, options),
  };
  const paginate = (endpoint, params) => paginatedEndpoints(state, endpoint, params, options);
  return {
    github: { rest, paginate, graphql: previewGraphql(state) },
    state,
    manifest,
    dir,
  };
}
function pullEndpoints(state) {
  return {
    get: async () => {
      state.pullLookups += 1;
      if (state.pullLookups === state.readyMergeAfter)
        state.pull = { ...state.pull, merge_commit_sha: MERGE };
      return { data: state.pull };
    },
    listFiles: 'listFiles',
    list: 'pulls',
  };
}
function fakeCommits(state) {
  const merge = state.pull.merge_commit_sha;
  const current = {
    tree: { sha: state.mergeTree },
    parents: [{ sha: state.pull.base.sha }, { sha: state.pull.head.sha }],
  };
  return {
    [state.run.head_sha]: { tree: { sha: TREE } },
    ...(merge ? { [merge]: current } : {}),
    ...state.commits,
  };
}
function queueRefResponse(state) {
  if (state.queueRefError) throw state.queueRefError;
  return { data: { object: { sha: state.queueSha ?? state.run.head_sha } } };
}
function repoEndpoints(state) {
  return {
    git: {
      getCommit: async ({ commit_sha }) => {
        const commit = fakeCommits(state)[commit_sha];
        if (commit instanceof Error) throw commit;
        if (!commit)
          throw Object.assign(new Error(`unknown Git commit ${commit_sha}`), { status: 404 });
        return { data: commit };
      },
      getRef: async ({ ref }) => {
        if (ref === `heads/${state.run.head_branch}` && state.run.event === 'merge_group') {
          return queueRefResponse(state);
        }
        assert.equal(ref, 'heads/main');
        return { data: { object: { sha: state.mainSha } } };
      },
    },
    repos: {
      compareCommits: async ({ base, head }) => {
        if (state.mainComparison) {
          assert.deepEqual({ base, head }, { base: BASE, head: state.mainSha });
        }
        if (head === state.mainSha)
          return {
            data: state.mainComparison ?? { status: 'diverged' },
          };
        return {
          data: {
            ...queueDocsComparison(),
            files: state.files.map((file) => ({ status: 'modified', ...file })),
          },
        };
      },
      getCollaboratorPermissionLevel: async () => ({ data: { role_name: state.requesterRole } }),
      listPullRequestsAssociatedWithCommit: 'associated',
      listCommitStatusesForRef: 'statuses',
      createCommitStatus: async (input) => {
        if (state.failPublish) throw new Error('status API unavailable');
        state.statuses.push(input);
        return { data: {} };
      },
    },
    checks: { listForRef: 'checks' },
    issues: { listComments: 'comments' },
  };
}
function actionEndpoints(state, zipEntries, options) {
  return {
    actions: {
      getWorkflowRun: async ({ run_id }) => {
        if (run_id === state.run.id) return { data: state.run };
        if (run_id === state.previousRun.id) return { data: state.previousRun };
        throw Object.assign(new Error('Not found'), { status: 404 });
      },
      listWorkflowRuns: async () => ({
        data: { workflow_runs: options.noRuns ? [] : (options.latestRuns ?? [state.run]) },
      }),
      createWorkflowDispatch: async (input) => {
        if (state.failDispatch) throw new Error('dispatch rejected');
        state.dispatches.push(input);
        return { data: {} };
      },
      listArtifactsForRepo: async ({ name }) => ({
        data: { artifacts: (options.mergeProofs ?? []).filter((item) => item.name === name) },
      }),
      listWorkflowRunArtifacts: 'artifacts',
      listJobsForWorkflowRun: 'jobs',
      listJobsForWorkflowRunAttempt: 'ciJobs',
      downloadArtifact: async () => {
        const zip = state.archive ?? buildZip(zipEntries());
        // Octokit returns an exact ArrayBuffer, not Node's pooled backing store.
        return { data: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) };
      },
    },
  };
}
/** `pulls.list` honours the `owner:branch` head filter the way GitHub does. */
function listPulls(state, params) {
  state.pullListQueries.push(params);
  if (!params.head) return [state.pull];
  const owner = state.pull.head.repo?.full_name.split('/')[0];
  return params.head === `${owner}:${state.pull.head.ref}` ? [state.pull] : [];
}
function dispatchStatuses(state, params) {
  const active = params.ref === HEAD && state.run.event === 'workflow_dispatch';
  return active ? [state.dispatchStatus] : [];
}
async function paginatedEndpoints(state, endpoint, params, options) {
  if (params.workflow_id === 'preview.yml') {
    assert.ok(['queued', 'in_progress', 'waiting', 'pending', 'requested'].includes(params.status));
    return (options.previewRuns ?? []).filter((run) => run.status === params.status);
  }
  const paged = {
    associated: () => options.associated ?? [state.pull],
    checks: () => [state.check],
    statuses: () => [
      ...dispatchStatuses(state, params),
      ...(params.ref === state.pull.head.sha ? state.previewStatuses : []),
    ],
    artifacts: () =>
      params.run_id === state.previousRun.id ? state.previousArtifacts : state.artifacts,
    jobs: () => state.previousJobs,
    ciJobs: () =>
      options.ciJobs ?? [
        {
          name: 'CI Result',
          run_id: state.run.id,
          run_attempt: state.run.run_attempt,
          head_sha: state.run.head_sha,
          status: 'completed',
          conclusion: 'success',
        },
      ],
    listFiles: () => state.files,
    pulls: () => listPulls(state, params),
    comments: () => state.comments,
  };
  if (!paged[endpoint]) throw new Error(`unexpected endpoint ${endpoint}`);
  return paged[endpoint]();
}
function commentEditTimesGraphql(state) {
  return async (_query, { cursor }) => {
    const comments = state.comments;
    const start = cursor === null ? 0 : Number(cursor);
    const page = comments.slice(start, start + 100);
    const end = start + page.length;
    return {
      repository: {
        pullRequest: {
          comments: {
            nodes: page.map(({ id, lastEditedAt }) => ({
              fullDatabaseId: String(id),
              lastEditedAt: lastEditedAt ?? null,
            })),
            pageInfo: {
              hasNextPage: end < comments.length,
              endCursor: end < comments.length ? String(end) : null,
            },
          },
        },
      },
    };
  };
}
function fakeCore() {
  const core = {
    outputs: {},
    setOutput: (name, value) => (core.outputs[name] = value),
    infos: [],
    warnings: [],
    failed: null,
    info: (message) => core.infos.push(message),
    warning: (message) => core.warnings.push(message),
    setFailed: (message) => (core.failed = message),
    summary: {
      addHeading: () => core.summary,
      addTable: () => core.summary,
      addRaw: () => core.summary,
      write: async () => {},
    },
  };
  return core;
}
function workflowRunContext(run = runFixture(), action = 'completed') {
  return {
    eventName: 'workflow_run',
    ref: 'refs/heads/main',
    repo: REPO,
    payload: { action, workflow_run: run, repository: { id: 1, full_name: REPO_NAME } },
    serverUrl: 'https://github.com',
    runId: 555,
  };
}
function pullTargetContext(pull, action) {
  return {
    eventName: 'pull_request_target',
    ref: 'refs/heads/main',
    repo: REPO,
    payload: { action, pull_request: pull, repository: { id: 1, full_name: REPO_NAME } },
    serverUrl: 'https://github.com',
    runId: 555,
  };
}
function workflowDispatchContext() {
  return {
    eventName: 'workflow_dispatch',
    ref: 'refs/heads/main',
    repo: REPO,
    payload: { repository: { id: 1, full_name: REPO_NAME } },
    serverUrl: 'https://github.com',
    runId: 556,
  };
}
function previewRequestComment(id = 1, body = '/preview') {
  return {
    id,
    body,
    user: { login: 'maintainer', type: 'User' },
    author_association: 'MEMBER',
    created_at: PREVIEW_OPT_IN_START,
    updated_at: PREVIEW_OPT_IN_START,
  };
}
function scheduleContext() {
  return { ...workflowDispatchContext(), eventName: 'schedule' };
}
/** Mimics actions/github-script's proxied context: `repo` is a computed read that spread drops. */
class ScriptContext {
  constructor(payload) {
    this.payload = payload;
    this.eventName = 'schedule';
    this.serverUrl = 'https://github.com';
    this.runId = 556;
  }
  get repo() {
    const repository = this.payload.repository;
    return { owner: repository.owner.login, repo: repository.name };
  }
}
async function plan(t, context, options = {}) {
  const fake = fakeGithub(t, options);
  const core = fakeCore();
  const decision = await planPreview({
    github: fake.github,
    context,
    core,
    inputs: options.inputs,
    workspace: tempDir(t),
  });
  return { ...fake, core, decision };
}
const statusStates = (statuses) =>
  statuses.map((status) => `${status.sha.slice(0, 1)}:${status.state}`);
/* ------------------------------------------------------------------------------------------ */
/* Controller: planning                                                                        */
/* ------------------------------------------------------------------------------------------ */
test('a validated ready same-repository pull requests a preview without a command', async (t) => {
  const { decision, state, manifest } = await plan(t, workflowRunContext());
  assert.equal(decision.action, 'request');
  assert.equal(decision.state, 'pending');
  assert.equal(decision.previewAuthorization, 'readiness');
  assert.equal(state.dispatches.length, 1);
  assert.equal(decision.environment, ENVIRONMENTS.internal);
  assert.equal(decision.fork, false);
  assert.equal(decision.digest, manifest.digest);
  assert.equal(decision.previewBranch, 'preview-pr-42');
  assert.equal(decision.runAttempt, 1);
  assert.equal(decision.mergeSha, MERGE);
  // The PR reports one required status on its validated head; GitHub regenerates test merges.
  assert.deepEqual(statusStates(state.statuses), ['a:pending']);
  assert.ok(state.statuses.every((status) => status.context === 'Preview Result'));
  assert.match(state.statuses[0].target_url, /actions\/runs\/555$/);
});
test('ready and reopen reuse passed CI; readiness provenance survives the dispatch boundary', async (t) => {
  for (const action of ['ready_for_review', 'reopened']) {
    const requested = await plan(t, pullTargetContext(pullFixture(), action));
    assert.equal(requested.decision.action, 'request');
    const inputs = requested.state.dispatches[0].inputs;
    assert.deepEqual(inputs, {
      run_id: '900',
      queue: 'false',
      authorization: 'readiness',
      ci_attempt: '1',
    });
    const deployed = await plan(t, workflowDispatchContext(), { inputs });
    assert.equal(deployed.decision.previewAuthorization, 'readiness');
    assert.equal(deployed.decision.action, 'deploy');
    await verifyForDeploy({
      ...deployed,
      context: workflowDispatchContext(),
      destination: join(tempDir(t), 'ready'),
    });
    assert.equal(deployed.core.outputs.smoke_ref, BASE);
  }
});
test('reopen refreshes a standing command for same-repository and protected fork previews', async (t) => {
  for (const full_name of [REPO_NAME, FORK_NAME]) {
    const pull = pullFixture({ head: { sha: HEAD, ref: 'feature', repo: { full_name } } });
    const run = runFixture({ head_repository: { full_name }, head_branch: 'feature' });
    const result = await plan(t, pullTargetContext(pull, 'reopened'), {
      pull,
      run,
      comments: [previewRequestComment()],
    });
    assert.equal(result.decision.action, 'request');
    assert.equal(result.state.dispatches[0].inputs.request_comment_id, '1');
    assert.equal(result.decision.environment, ENVIRONMENTS.internal);
    assert.equal(result.decision.fork, full_name === FORK_NAME);
  }
});
test(
  'benchmark readiness lifecycle against verified main',
  { skip: !process.env.PREVIEW_BASELINE_ROOT },
  async (t) => {
    const baseline = await import(
      pathToFileURL(join(process.env.PREVIEW_BASELINE_ROOT, 'scripts/preview/controller.mjs'))
    );
    for (const [label, planner] of [
      ['main', baseline.planPreview],
      ['candidate', planPreview],
    ]) {
      const times = [];
      let dispatches;
      let apiCalls;
      for (let sample = 0; sample < 20; sample += 1) {
        const f = fakeGithub(t);
        const counts = countApiCalls(f.github);
        const start = performance.now();
        await planner({
          github: f.github,
          context: pullTargetContext(pullFixture(), 'ready_for_review'),
          core: fakeCore(),
          workspace: tempDir(t),
        });
        times.push(performance.now() - start);
        dispatches = f.state.dispatches.length;
        apiCalls = counts.total;
      }
      times.sort((a, b) => a - b);
      console.log(
        JSON.stringify({
          benchmark: 'ready-with-passed-CI',
          version: label,
          samples: 20,
          commands: 0,
          previewDispatches: dispatches,
          extraCiBuildRequests: 0,
          apiCallsPerEvent: apiCalls,
          medianControllerMs: Number(times[10].toFixed(3)),
          p95ControllerMs: Number(times[18].toFixed(3)),
        })
      );
    }
  }
);
test('readiness dispatch cannot bypass stop, draft, fork or missing attempt provenance', async (t) => {
  const inputs = { run_id: '900', authorization: 'readiness', ci_attempt: '1' };
  for (const options of [
    { comments: [previewRequestComment(2, '/preview stop')] },
    { comments: [previewRequestComment(2)] },
    { comments: [previewRequestComment(2, '/preview stop'), previewRequestComment(3)] },
    { pull: { draft: true } },
    { pull: { head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } } } },
    { inputs: { ...inputs, ci_attempt: '' } },
    { inputs: { ...inputs, ci_attempt: '2' } },
  ]) {
    const result = await plan(t, workflowDispatchContext(), { inputs, ...options });
    assert.notEqual(result.decision.action, 'deploy');
  }
});
const readyInputs = { run_id: '900', authorization: 'readiness', ci_attempt: '1' };
function advanceMain(state) {
  state.mainSha = sha('e');
  state.mainComparison = queueDocsComparison();
}
test('automatic readiness keeps a verified preview when main advances before planning', async (t) => {
  const options = { mainSha: sha('e'), mainComparison: queueDocsComparison() };
  const request = await plan(t, workflowRunContext(), options);
  assert.equal(request.decision.action, 'request', request.decision.description);
  const f = await plan(t, workflowDispatchContext(), { ...options, inputs: readyInputs });
  assert.equal(f.decision.action, 'deploy', f.decision.description);
  await verifyForDeploy({ ...f, context: workflowDispatchContext(), destination: tempDir(t) });
});
function replacedMergeOptions() {
  const next = sha('9');
  return {
    mainSha: sha('e'),
    mainComparison: queueDocsComparison(),
    pull: { merge_commit_sha: next },
    commits: {
      [MERGE]: { tree: { sha: TREE }, parents: [{ sha: BASE }, { sha: HEAD }] },
      [next]: { tree: { sha: sha('8') }, parents: [{ sha: sha('e') }, { sha: HEAD }] },
    },
    mergeProofs: [
      {
        name: `preview-merge-900-1-42-${MERGE}`,
        expired: false,
        workflow_run: { id: PREVIOUS_PREVIEW_RUN_ID },
      },
    ],
    previousRun: { path: '.github/workflows/preview-state.yml', event: 'workflow_run' },
  };
}
test('only local PR CI can record the observed merge for a draft', async (t) => {
  const { github, state } = fakeGithub(t, { pull: { draft: true } });
  const context = workflowRunContext(runFixture(), 'requested');
  assert.equal(await mergeRecordName(github, context), replacedMergeOptions().mergeProofs[0].name);
  for (const change of [
    { head_repository: { full_name: FORK_NAME } },
    { event: 'workflow_dispatch' },
    { head_sha: sha('9') },
    { pull_requests: [] },
  ]) {
    assert.equal(await mergeRecordName(github, workflowRunContext(runFixture(change))), null);
  }
  state.pull.merge_commit_sha = null;
  assert.equal(await mergeRecordName(github, context), null);
});
test('replaced merge needs trusted evidence, ancestry, matching tree and readiness', async (t) => {
  const options = replacedMergeOptions();
  const [proof] = options.mergeProofs;
  for (const change of [
    { mergeProofs: [] },
    { mergeProofs: [{ ...proof, expired: true }] },
    { mergeProofs: [{ ...proof, name: proof.name.replace('900-1', '900-2') }] },
    { previousRun: { ...options.previousRun, event: 'pull_request' } },
    { previousRun: { ...options.previousRun, head_branch: 'feature' } },
    { previousRun: { ...options.previousRun, conclusion: 'failure' } },
    { previousRun: { ...options.previousRun, path: '.github/workflows/ci.yml' } },
    { mainComparison: { ...queueDocsComparison(), behind_by: 1 } },
    { manifest: { treeSha: sha('7') } },
    { comments: [previewRequestComment()] },
  ]) {
    const f = await plan(t, workflowRunContext(), { ...options, ...change });
    assert.equal(f.decision.action, 'fail', JSON.stringify(change));
    assert.equal(f.state.dispatches.length, 0);
  }
});
test('ready after draft CI uses the recorded merge even after GitHub replaces the ref', async (t) => {
  const options = replacedMergeOptions();
  const ready = await plan(
    t,
    pullTargetContext(pullFixture(options.pull), 'ready_for_review'),
    options
  );
  assert.equal(ready.decision.action, 'request', ready.decision.description);
  const context = workflowDispatchContext();
  const f = await plan(t, context, { ...options, inputs: readyInputs });
  assert.equal(f.decision.action, 'deploy', f.decision.description);
  assert.equal(f.decision.mergeSha, MERGE);
  await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  assert.equal(f.core.outputs.smoke_ref, BASE);
  assert.equal(await lateResult(f, context, fakeCore()), 'success');
});
test('readiness refuses a smoke ref other than the verified first parent', async (t) => {
  const context = workflowDispatchContext();
  const f = await plan(t, context, { inputs: readyInputs });
  f.state.mainSha = sha('9');
  f.state.commits[MERGE] = { tree: { sha: TREE }, parents: [{ sha: sha('9') }, { sha: HEAD }] };
  await assert.rejects(
    verifyForDeploy({ ...f, context, destination: tempDir(t) }),
    /test merge changed/
  );
  assert.deepEqual(f.core.outputs, {});
});
test('readiness rejects incomplete or inconsistent ancestry proof for an old base', async (t) => {
  for (const mismatch of [
    { status: 'diverged' },
    { behind_by: 1 },
    { merge_base_commit: undefined },
    { base_commit: { sha: sha('7') } },
  ]) {
    const f = await plan(t, workflowRunContext(), {
      mainSha: sha('e'),
      mainComparison: { ...queueDocsComparison(), ...mismatch },
    });
    assert.equal(f.decision.action, 'fail');
    assert.match(f.decision.description, /treeSha/);
    assert.equal(f.state.dispatches.length, 0);
  }
});
test('automatic readiness pins the tested merge through upload and smoke after main advances', async (t) => {
  const context = workflowDispatchContext();
  const f = await plan(t, context, { inputs: readyInputs });
  assert.equal(f.decision.action, 'deploy');
  advanceMain(f.state);
  f.state.commits[MERGE] = { tree: { sha: TREE }, parents: [{ sha: BASE }, { sha: HEAD }] };
  f.state.pull.merge_commit_sha = sha('9');
  // The PR API may still report an intermediate revision after a second merge.
  f.state.pull.base.sha = sha('7');
  f.state.mergeTree = sha('8');
  const manifest = await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  assert.equal(manifest.checkedOutSha, MERGE);
  assert.equal(manifest.treeSha, TREE);
  assert.equal(f.core.outputs.smoke_ref, BASE);
  assert.equal(await lateResult(f, context, fakeCore()), 'success');
});
test('Dependabot readiness requires the bot, its branch, and an uncontrolled same-repo PR', () => {
  const repo = workflowDispatchContext().repo;
  const user = { id: 49699333, type: 'Bot' };
  const head = { sha: HEAD, ref: 'dependabot/npm_and_yarn/group', repo: { full_name: REPO_NAME } };
  const pull = pullFixture({ user, head });
  assert.equal(readinessEligible(pull, repo), true);
  for (const change of [
    { user: { ...user, id: 99 } },
    { user: { ...user, type: 'User' } },
    { head: { ...head, ref: 'dependabot-lookalike/group' } },
    { head: { ...head, repo: { full_name: FORK_NAME } } },
    { draft: true },
  ]) {
    assert.equal(readinessEligible({ ...pull, ...change }, repo), false);
  }
  assert.equal(readinessEligible(pull, repo, { enabled: false }), false);
});
test('Dependabot binds a live enable and cannot cross a stop or borrow a later enable', async (t) => {
  const context = workflowDispatchContext();
  const comments = [previewRequestComment(1), previewRequestComment(2)];
  const fake = fakeGithub(t, { comments });
  const binding = () => dependabotPreviewInput(fake.github, context.repo, 42);
  const field = await binding();
  assert.equal(field, 'request_comment_id=1');
  const inputs = { run_id: '900', ci_attempt: '1', ...Object.fromEntries([field.split('=')]) };
  const pull = { user: { id: 49699333, type: 'Bot' } };
  const f = await plan(t, context, { inputs, comments, pull });
  assert.equal(f.decision.previewAuthorization, 'request');
  assert.equal(f.decision.action, 'deploy');
  f.state.comments.push(previewRequestComment(3, '/preview stop'));
  await assert.rejects(verifyForDeploy({ ...f, context, destination: tempDir(t) }), /revoked/);
  fake.state.comments = [...comments.slice(0, 2), previewRequestComment(3, '/preview stop')];
  await assert.rejects(binding(), /stopped/);
  fake.state.comments.push(previewRequestComment(4));
  assert.equal(await binding(), 'request_comment_id=4');
  const stale = await plan(t, context, { inputs, comments: fake.state.comments, pull });
  assert.equal(stale.decision.action, 'fail');
  assert.match(stale.decision.description, /revoked or superseded/);
  fake.state.comments = [];
  assert.equal(await binding(), 'authorization=readiness');
});
test('Dependabot pins verified PR CI across main movement without a second dispatcher', async (t) => {
  const branch = 'dependabot/npm_and_yarn/nuxt-ecosystem-123';
  const pull = {
    user: { id: 49699333, type: 'Bot' },
    head: { sha: HEAD, ref: branch, repo: { full_name: REPO_NAME } },
  };
  const run = { head_branch: branch };
  const context = workflowDispatchContext();
  const f = await plan(t, context, { pull, run, inputs: readyInputs });
  assert.equal(f.decision.action, 'deploy');
  assert.equal(f.decision.previewAuthorization, 'readiness');
  await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  f.state.previewStatuses = [interimStatus(context.runId, 20)];
  advanceMain(f.state);
  assert.equal(await lateResult(f, context, fakeCore()), 'success');
  const refresh = await plan(t, workflowRunContext(runFixture(run)), { pull, run });
  assert.deepEqual(refresh.state.dispatches, []);
});
test('automatic readiness publishes a successful smoke when main advances after upload', async (t) => {
  const context = workflowDispatchContext();
  const f = await plan(t, context, { inputs: readyInputs });
  await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  f.state.previewStatuses = [interimStatus(context.runId, 20)];
  advanceMain(f.state);
  assert.equal(await lateResult(f, context, fakeCore()), 'success');
});
test('readiness revalidates revocation and exact CI head/base immediately before upload', async (t) => {
  for (const mutate of [
    (s) => s.comments.push(previewRequestComment(2, '/preview stop')),
    (s) => s.comments.push(previewRequestComment(2)),
    (s) => s.comments.push(previewRequestComment(2, '/preview stop'), previewRequestComment(3)),
    (s) => {
      s.pull.draft = true;
    },
    (s) => {
      s.pull.state = 'closed';
    },
    (s) => {
      s.pull.head.sha = sha('e');
    },
    (s) => {
      s.pull.base.sha = sha('e');
    },
    (s) => {
      s.mergeTree = sha('e');
    },
    (s) => {
      s.run.run_attempt = 2;
    },
    (s) => {
      s.run.conclusion = 'failure';
    },
    (s) => {
      s.check.conclusion = 'failure';
    },
  ]) {
    const f = await plan(t, workflowDispatchContext(), {
      inputs: { run_id: '900', authorization: 'readiness', ci_attempt: '1' },
    });
    mutate(f.state);
    await assert.rejects(
      verifyForDeploy({
        ...f,
        context: workflowDispatchContext(),
        destination: join(tempDir(t), 'revoked'),
      })
    );
  }
});
test('readiness cannot borrow a new manual grant after stop and resume', async (t) => {
  const context = workflowDispatchContext();
  const old = await plan(t, context, {
    inputs: { run_id: '900', authorization: 'readiness', ci_attempt: '1' },
  });
  assert.equal(old.decision.action, 'deploy');
  const comments = [previewRequestComment(2, '/preview stop'), previewRequestComment(3)];
  old.state.comments.push(...comments);
  await assert.rejects(
    verifyForDeploy({
      ...old,
      context,
      destination: join(tempDir(t), 'revoked-ready'),
    }),
    /readiness authorization/i
  );
  const fresh = await plan(t, context, {
    comments,
    inputs: { run_id: '900', request_comment_id: '3', ci_attempt: '1' },
  });
  assert.equal(fresh.decision.action, 'deploy');
  assert.equal(fresh.decision.previewAuthorization, 'request');
  await verifyForDeploy({ ...fresh, context, destination: join(tempDir(t), 'fresh-command') });
});
test('readiness leaves automation owners and non-deployable paths unchanged', async (t) => {
  for (const user of [
    { id: 49699333, type: 'Bot' },
    { id: 99, type: 'Bot' },
  ]) {
    const result = await plan(t, workflowRunContext(), { pull: { user } });
    assert.equal(result.state.dispatches.length, 0);
  }
  for (const branch of ['locales', 'wip/release-1.2.3-123-1']) {
    const result = await plan(t, workflowRunContext(runFixture({ head_branch: branch })), {
      pull: { head: { sha: HEAD, ref: branch, repo: { full_name: REPO_NAME } } },
      run: { head_branch: branch },
    });
    assert.equal(result.state.dispatches.length, 0);
  }
  const docs = await plan(t, workflowRunContext(), {
    files: [{ filename: 'docs/contributing.md' }],
  });
  assert.equal(docs.decision.action, 'skip');
  assert.equal(docs.state.dispatches.length, 0);
});
test('readiness refuses stale PR CI snapshots and unrelated attempt jobs', async (t) => {
  const stale = await plan(t, workflowRunContext(), {
    run: {
      pull_requests: [{ number: 42, head: { sha: HEAD }, base: { sha: sha('f') } }],
    },
  });
  assert.equal(stale.decision.action, 'wait');
  assert.equal(stale.state.dispatches.length, 0);
  const unrelated = await plan(t, workflowRunContext(), {
    ciJobs: [
      {
        name: 'CI Result',
        run_id: 901,
        run_attempt: 1,
        head_sha: HEAD,
        status: 'completed',
        conclusion: 'success',
      },
    ],
  });
  assert.equal(unrelated.decision.action, 'wait');
});
test('a repeated command leaves the original queued grant valid until a stop barrier', async (t) => {
  const f = await plan(t, workflowDispatchContext(), {
    comments: [previewRequestComment(), previewRequestComment(2)],
    inputs: { run_id: '900', request_comment_id: '1' },
  });
  assert.equal(f.decision.action, 'deploy');
  f.state.comments.push(previewRequestComment(3, '/preview stop'), previewRequestComment(4));
  await assert.rejects(
    verifyForDeploy({
      ...f,
      context: workflowDispatchContext(),
      destination: join(tempDir(t), 'stop-then-resume'),
    }),
    /revoked or superseded/
  );
});
test('auto-merge requests one trusted dispatch after CI instead of uploading', async (t) => {
  const autoMerge = { auto_merge: { enabled_by: { login: 'maintainer' }, merge_method: 'squash' } };
  const completed = await plan(t, workflowRunContext(), { pull: autoMerge });
  assert.equal(completed.decision.action, 'request');
  assert.equal(completed.decision.state, 'pending');
  assert.match(completed.decision.description, /Preview enabled: requested/);
  assert.deepEqual(completed.state.dispatches, [
    {
      ...REPO,
      workflow_id: 'preview.yml',
      ref: 'main',
      inputs: { run_id: '900', queue: 'false', authorization: 'readiness', ci_attempt: '1' },
    },
  ]);
  // The pending status is published before the dispatch so the dispatched run supersedes it.
  assert.deepEqual(statusStates(completed.state.statuses), ['a:pending']);
  const enabled = await plan(t, pullTargetContext(pullFixture(autoMerge), 'auto_merge_enabled'), {
    pull: autoMerge,
  });
  assert.equal(enabled.decision.action, 'request');
  assert.equal(enabled.state.dispatches.length, 1);
  assert.equal(enabled.decision.previewAuthorization, 'readiness');
  assert.equal(enabled.decision.previewRequest, null);
  // CI still running: nothing to request yet; the CI completion event requests it later.
  const running = await plan(t, pullTargetContext(pullFixture(autoMerge), 'auto_merge_enabled'), {
    pull: autoMerge,
    run: { status: 'in_progress', conclusion: null },
  });
  assert.equal(running.decision.action, 'wait');
  assert.deepEqual(running.state.dispatches, []);
  // Readiness needs no merge intent.
  const ordinary = await plan(t, workflowRunContext());
  assert.equal(ordinary.decision.action, 'request');
  assert.equal(ordinary.state.dispatches.length, 1);
});
test('auto-merge preserves active previews and retries completed attempts', async (t) => {
  const request = {
    path: '.github/workflows/preview.yml',
    event: 'workflow_dispatch',
    head_branch: 'main',
    display_title: 'Preview CI 900',
    created_at: '2099-01-01T00:00:00Z',
    status: 'queued',
  };
  const pull = { auto_merge: { enabled_by: { login: 'maintainer' } } };
  for (const status of ['queued', 'in_progress', 'waiting', 'pending', 'requested']) {
    const result = await plan(t, workflowRunContext(), {
      pull,
      previewRuns: [{ ...request, status }],
    });
    assert.deepEqual(result.state.dispatches, [], status);
  }
  for (const override of [
    { status: 'completed', conclusion: 'failure' },
    { status: 'completed', conclusion: 'cancelled' },
    { created_at: '2000-01-01T00:00:00Z' },
    { display_title: 'Preview CI 901' },
    { head_branch: 'untrusted' },
    { path: '.github/workflows/other.yml' },
    { event: 'pull_request' },
  ]) {
    const result = await plan(t, workflowRunContext(), {
      pull,
      previewRuns: [{ ...request, ...override }],
    });
    assert.equal(result.state.dispatches.length, 1, JSON.stringify(override));
  }
});
test('automatic requests fail closed when active-run lookup is truncated', async (t) => {
  const result = await plan(t, workflowRunContext(), {
    pull: { auto_merge: { enabled_by: { login: 'maintainer' } } },
    previewRuns: Array.from({ length: 1000 }, () => ({ status: 'waiting' })),
  });
  assert.deepEqual(result.state.dispatches, []);
  assert.equal(result.decision.action, 'wait');
  assert.match(result.core.warnings.join(' '), /search limit/);
});
test('Dependabot and ordinary synchronize events do not acquire readiness', async (t) => {
  const pull = { auto_merge: { enabled_by: { login: 'maintainer' } }, user: { id: 49699333 } };
  const bot = await plan(t, workflowRunContext(), { pull });
  assert.deepEqual(bot.state.dispatches, []);
  const refresh = await plan(t, pullTargetContext(pullFixture(), 'synchronize'), {
    pull: { auto_merge: pull.auto_merge },
  });
  assert.deepEqual(refresh.state.dispatches, []);
});
test('auto-merge never dispatches for automation CI runs, reuse, or explicit dispatches', async (t) => {
  const autoMerge = { auto_merge: { enabled_by: { login: 'maintainer' } } };
  const automation = await plan(t, workflowRunContext(runFixture({ event: 'workflow_dispatch' })), {
    pull: autoMerge,
    run: { event: 'workflow_dispatch' },
  });
  assert.notEqual(automation.decision.action, 'request');
  assert.deepEqual(automation.state.dispatches, []);
  const explicit = await plan(t, workflowDispatchContext(), {
    pull: autoMerge,
    inputs: { run_id: '900' },
  });
  assert.equal(explicit.decision.action, 'deploy');
  assert.deepEqual(explicit.state.dispatches, []);
});
test('a rejected automatic request falls back to the manual instruction', async (t) => {
  const { decision, state, core } = await plan(t, workflowRunContext(), {
    pull: { auto_merge: { enabled_by: { login: 'maintainer' } } },
    failDispatch: true,
  });
  assert.equal(decision.action, 'wait');
  assert.match(decision.description, /Comment \/preview/);
  assert.match(core.warnings.join('\n'), /Automatic preview request failed/);
  assert.equal(state.statuses.at(-1).state, 'pending');
  assert.match(state.statuses.at(-1).description, /Comment \/preview/);
});
/**
 * Plan a CI completion whose dispatch answers follow `answers`: an HTTP status rejects that call,
 * and `started` makes the rejected call start its run anyway, as a GitHub 500 can.
 */
async function planWithDispatchAnswers(t, f, answers) {
  const { github, state } = f;
  const runs = [];
  const delays = [];
  let calls = 0;
  const { paginate } = github;
  github.paginate = async (endpoint, params) =>
    params.workflow_id === 'preview.yml'
      ? runs.filter((run) => run.status === params.status)
      : paginate(endpoint, params);
  github.rest.actions.createWorkflowDispatch = async (input) => {
    const answer = answers[calls++];
    if (!answer) return state.dispatches.push(input);
    if (answer.started) {
      runs.push({
        path: '.github/workflows/preview.yml',
        event: 'workflow_dispatch',
        head_branch: 'main',
        display_title: `Preview CI ${input.inputs.run_id} request 0 control 0`,
        created_at: new Date().toISOString(),
        status: 'queued',
      });
    }
    throw Object.assign(new Error('Failed to run workflow dispatch'), { status: answer.status });
  };
  const core = fakeCore();
  const decision = await planPreview({
    github,
    context: workflowRunContext(state.run),
    core,
    workspace: tempDir(t),
    sleep: async (ms) => delays.push(ms),
  });
  return { decision, state, core, delays, calls };
}
test('a transient dispatch failure is retried for queue and PR candidates', async (t) => {
  for (const f of [queueFixture(t), fakeGithub(t)]) {
    const result = await planWithDispatchAnswers(t, f, [{ status: 500 }, { status: 503 }]);
    assert.equal(result.decision.action, 'request');
    assert.equal(result.calls, 3);
    assert.deepEqual(result.delays, [3000, 6000]);
    assert.equal(result.state.dispatches.length, 1);
    assert.deepEqual(statusStates(result.state.statuses), ['a:pending']);
    assert.deepEqual(result.core.warnings, []);
  }
});
test('a failed dispatch that still started its run is never dispatched again', async (t) => {
  const failed = { status: 500 };
  const started = { status: 500, started: true };
  for (const answers of [[started], [failed, failed, started]]) {
    const result = await planWithDispatchAnswers(t, queueFixture(t), answers);
    assert.equal(result.decision.action, 'request');
    assert.equal(result.calls, answers.length);
    assert.deepEqual(statusStates(result.state.statuses), ['a:pending']);
  }
});
test('a transient failure of the active-run lookup is retried before dispatching', async (t) => {
  const f = queueFixture(t);
  const { paginate } = f.github;
  let failures = 1;
  f.github.paginate = async (endpoint, params) => {
    if (params.workflow_id === 'preview.yml' && failures-- > 0)
      throw Object.assign(new Error('Bad gateway'), { status: 502 });
    return paginate(endpoint, params);
  };
  const delays = [];
  const decision = await planPreview({
    github: f.github,
    context: workflowRunContext(f.state.run),
    core: fakeCore(),
    workspace: tempDir(t),
    sleep: async (ms) => delays.push(ms),
  });
  assert.equal(decision.action, 'request');
  assert.equal(f.state.dispatches.length, 1);
  assert.deepEqual(delays, [3000]);
});
test('an unrequested preview fails a queue commit and keeps the manual path for a PR', async (t) => {
  const outage = Array.from({ length: 4 }, () => ({ status: 500 }));
  const cases = [
    { answers: outage, calls: 3, delays: [3000, 6000, 12000] },
    { answers: [{ status: 422 }], calls: 1, delays: [] },
    { answers: [{ status: 403 }], calls: 1, delays: [] },
  ];
  for (const { answers, calls, delays } of cases) {
    const queue = await planWithDispatchAnswers(t, queueFixture(t), answers);
    assert.equal(queue.decision.action, 'fail');
    assert.deepEqual(statusStates(queue.state.statuses), ['a:pending', 'a:failure']);
    assert.match(queue.state.statuses.at(-1).description, /add the PR to the merge queue again/);
    const pull = await planWithDispatchAnswers(t, fakeGithub(t), answers);
    assert.equal(pull.decision.action, 'wait');
    assert.deepEqual(statusStates(pull.state.statuses), ['a:pending', 'a:pending']);
    assert.match(pull.state.statuses.at(-1).description, /Comment \/preview/);
    for (const result of [queue, pull]) {
      assert.equal(result.calls, calls);
      assert.deepEqual(result.delays, delays);
      assert.match(result.core.warnings.join('\n'), /Automatic preview request failed/);
    }
  }
});
test('delayed same-repo and fork CI completions cannot overwrite newer preview state', async (t) => {
  for (const fork of [false, true]) {
    const headRepo = fork ? FORK_NAME : REPO_NAME;
    const run = runFixture({
      id: 899,
      head_repository: { full_name: headRepo },
      pull_requests: fork ? [] : [{ number: 42 }],
    });
    const pull = pullFixture({
      head: { sha: HEAD, ref: 'feature', repo: { full_name: headRepo } },
    });
    const { decision, state } = await plan(t, workflowRunContext(run), {
      run,
      pull,
      associated: [pull],
      latestRuns: [runFixture({ id: 900, head_repository: { full_name: headRepo } })],
    });
    assert.equal(decision.action, 'ignore');
    assert.deepEqual(state.statuses, []);
  }
});
test('an unrelated branch sharing the head SHA does not supersede this PR', async (t) => {
  const run = runFixture();
  const { decision, state } = await plan(t, workflowRunContext(run), {
    run,
    latestRuns: [runFixture({ id: 901, head_branch: 'another-branch' }), run],
  });
  assert.equal(decision.action, 'request');
  assert.deepEqual(statusStates(state.statuses), ['a:pending']);
});
test('an explicit dispatch deploys only after rechecking the validated CI run', async (t) => {
  const { decision, state, manifest } = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
  });
  assert.equal(decision.action, 'deploy');
  assert.equal(decision.environment, ENVIRONMENTS.internal);
  assert.equal(decision.digest, manifest.digest);
  assert.deepEqual(statusStates(state.statuses), ['a:pending']);
});
test('fork candidates wait for a manual request and route through the protected environment', async (t) => {
  const run = runFixture({ head_repository: { full_name: FORK_NAME }, pull_requests: [] });
  const pull = pullFixture({ head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } } });
  // GitHub's base-repository commit association never returns PRs for fork-only commits.
  const { decision, state } = await plan(t, workflowRunContext(run), {
    pull,
    associated: [],
    run: { head_repository: { full_name: FORK_NAME }, pull_requests: [] },
  });
  assert.equal(decision.action, 'wait', decision.description);
  assert.equal(decision.pullRequest, pull.number);
  assert.deepEqual(
    state.pullListQueries.map(({ head, base, state: pullState }) => ({ head, base, pullState })),
    [{ head: 'someone:feature', base: 'main', pullState: 'open' }]
  );
  assert.equal(decision.environment, ENVIRONMENTS.fork);
  assert.equal(decision.fork, true);
  assert.match(state.statuses[0].description, /Comment \/preview/);
  assert.ok(state.statuses[0].description.includes(HEAD.slice(0, 12)));
});
test('fork auto-merge waits for explicit preview intent on CI completion and enable', async (t) => {
  const run = runFixture({ head_repository: { full_name: FORK_NAME }, pull_requests: [] });
  const pull = pullFixture({
    head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } },
    auto_merge: { enabled_by: { login: 'maintainer' } },
  });
  for (const context of [workflowRunContext(run), pullTargetContext(pull, 'auto_merge_enabled')]) {
    const result = await plan(t, context, { pull, run, associated: [] });
    assert.equal(result.decision.action, 'wait');
    assert.equal(result.decision.state, 'pending');
    assert.match(result.decision.description, /Comment \/preview/);
    assert.deepEqual(result.state.dispatches, []);
  }
  const approved = await plan(t, workflowRunContext(run), {
    pull,
    run,
    associated: [],
    comments: [previewRequestComment()],
  });
  assert.equal(approved.decision.action, 'request');
  assert.equal(approved.state.dispatches[0].inputs.request_comment_id, '1');
  const manual = await plan(t, workflowDispatchContext(), {
    pull,
    run,
    associated: [],
    inputs: { run_id: '900' },
  });
  assert.equal(manual.decision.action, 'deploy');
  assert.equal(manual.decision.environment, ENVIRONMENTS.fork);
});
test('one maintainer command requests previews after later CI runs and when a draft becomes ready', async (t) => {
  const comments = [previewRequestComment()];
  for (const id of [900, 901]) {
    const run = runFixture({ id });
    const result = await plan(t, workflowRunContext(run), {
      comments,
      run,
      manifest: { runId: id },
    });
    assert.equal(result.decision.action, 'request');
    assert.equal(result.state.dispatches[0].inputs.run_id, String(id));
    assert.equal(result.state.dispatches[0].inputs.request_comment_id, '1');
  }
  const ready = await plan(t, pullTargetContext(pullFixture(), 'ready_for_review'), { comments });
  assert.equal(ready.decision.action, 'request');
  assert.equal(ready.decision.previewAuthorization, 'request');
  const draft = await plan(t, workflowRunContext(), { comments, pull: { draft: true } });
  assert.equal(draft.decision.action, 'skip');
  assert.deepEqual(draft.state.dispatches, []);
  const stopped = await plan(t, workflowRunContext(), {
    comments: [...comments, previewRequestComment(2, '/preview stop')],
    pull: { auto_merge: { enabled_by: { login: 'maintainer' } } },
  });
  assert.equal(stopped.decision.action, 'wait');
  assert.deepEqual(stopped.state.dispatches, []);
});
test('a queued automatic dispatch cannot become a manual preview after a stop', async (t) => {
  for (const comments of [
    [previewRequestComment(), previewRequestComment(2, '/preview stop')],
    [],
    [previewRequestComment(2)],
  ]) {
    const result = await plan(t, workflowDispatchContext(), {
      comments,
      inputs: { run_id: 900, request_comment_id: '1' },
    });
    assert.equal(result.decision.action, 'fail');
    assert.match(result.decision.description, /revoked or superseded/);
  }
});
test('Dependabot keeps a single automatic preview owner even with a maintainer opt-in', async (t) => {
  const result = await plan(t, workflowRunContext(), {
    comments: [previewRequestComment()],
    pull: { user: { id: 49699333 } },
  });
  assert.equal(result.decision.action, 'wait');
  assert.deepEqual(result.state.dispatches, []);
});
test('persistent preview intent follows a new head only after its own successful CI', async (t) => {
  const headSha = sha('e');
  const run = runFixture({
    head_sha: headSha,
    pull_requests: [{ number: 42, head: { sha: headSha }, base: { sha: BASE } }],
  });
  const fake = fakeGithub(t, {
    comments: [previewRequestComment()],
    pull: { head: { sha: headSha, ref: 'feature', repo: { full_name: REPO_NAME } } },
    run,
    manifest: { headSha },
  });
  fake.state.check.head_sha = headSha;
  const args = {
    github: fake.github,
    context: workflowRunContext(run),
    core: fakeCore(),
    workspace: tempDir(t),
  };
  fake.state.run.conclusion = 'failure';
  assert.equal((await planPreview(args)).action, 'fail');
  assert.deepEqual(fake.state.dispatches, []);
  fake.state.run.conclusion = 'success';
  const result = await planPreview(args);
  assert.equal(result.action, 'request');
  assert.equal(result.headSha, headSha);
  assert.equal(result.previewRequest.commentId, 1);
});
test('a live maintainer command authorizes fork deployment without a second approval', async (t) => {
  const run = runFixture({ head_repository: { full_name: FORK_NAME }, pull_requests: [] });
  const pull = pullFixture({ head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } } });
  const options = { run, pull, comments: [previewRequestComment()] };
  const automatic = await plan(t, workflowRunContext(run), options);
  assert.equal(automatic.decision.action, 'request');
  assert.equal(automatic.decision.previewAuthorization, 'request');
  const context = workflowDispatchContext();
  const deployed = await plan(t, context, { ...options, inputs: { run_id: 900 } });
  assert.equal(deployed.decision.action, 'deploy');
  assert.equal(deployed.decision.previewAuthorization, 'standing');
  assert.equal(deployed.decision.environment, ENVIRONMENTS.internal);
  assert.equal(deployed.decision.previewRequest.requestedBy, 'maintainer');
  const { github, core, decision, state } = deployed;
  await verifyForDeploy({ github, context, core, decision, destination: join(tempDir(t), 'ok') });
  for (const change of [
    () => state.comments.push(previewRequestComment(2, '/preview stop')),
    () => {
      state.comments = [previewRequestComment()];
      state.requesterRole = 'write';
    },
    () => {
      state.requesterRole = 'maintain';
      state.comments = [];
    },
  ]) {
    change();
    await assert.rejects(
      verifyForDeploy({
        github,
        context,
        core,
        decision,
        destination: join(tempDir(t), 'revoked'),
      }),
      /revoked or superseded/
    );
  }
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision: { ...decision, previewRequest: null },
      destination: join(tempDir(t), 'missing'),
    }),
    /revoked or superseded/
  );
});
test('a manual same-repo dispatch owns its authorization and survives a later stop', async (t) => {
  const context = workflowDispatchContext();
  // The PR has an active opt-in, but a plain workflow_dispatch from the trusted default branch
  // must not inherit standing-command authority: later stops cannot revoke an in-flight run.
  const { decision, github, state } = await plan(t, context, {
    comments: [previewRequestComment()],
    inputs: { run_id: '900' },
  });
  assert.equal(decision.action, 'deploy', decision.description);
  assert.equal(decision.previewAuthorization, 'dispatch');
  assert.equal(decision.previewRequest, null);
  state.comments.push(previewRequestComment(2, '/preview stop'));
  await verifyForDeploy({
    github,
    context,
    core: fakeCore(),
    decision,
    destination: join(tempDir(t), 'manual'),
  });
  // The same revocation still fails an explicitly bound queued request.
  const bound = {
    ...decision,
    previewAuthorization: 'request',
    previewRequest: { commentId: 1, enabled: true, requestedBy: 'maintainer' },
  };
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core: fakeCore(),
      decision: bound,
      destination: join(tempDir(t), 'bound'),
    }),
    /revoked or superseded/
  );
});
test('drafts, non-deployable scope and production runs never deploy', async (t) => {
  const draft = await plan(t, workflowRunContext(), { pull: pullFixture({ draft: true }) });
  assert.equal(draft.decision.action, 'skip');
  assert.equal(draft.decision.state, 'pending');
  assert.match(draft.decision.description, /Draft/);
  assert.deepEqual(statusStates(draft.state.statuses), ['a:pending']);
  const docs = await plan(t, workflowRunContext(), {
    files: [{ filename: 'docs/a.md', previous_filename: 'docs/b.md' }, { filename: 'README.md' }],
  });
  assert.equal(docs.decision.action, 'skip');
  assert.equal(docs.decision.state, 'success');
  assert.match(docs.decision.description, /Not applicable/);
  // Locale-sync automation and admission tooling do not build or deploy Pages.
  const automation = await plan(t, workflowRunContext(), {
    files: [
      { filename: '.github/workflows/crowdin.yml' },
      { filename: 'scripts/ci/review-admission.mjs' },
    ],
  });
  assert.equal(automation.decision.action, 'skip');
  assert.equal(automation.decision.state, 'success');
  assert.match(automation.decision.description, /Not applicable/);
  // A rename out of the non-deployable set requires a preview even when the new path is Markdown.
  const renamed = await plan(t, workflowRunContext(), {
    files: [{ filename: 'docs/a.md', previous_filename: 'app/a.ts' }],
  });
  assert.equal(renamed.decision.action, 'request');
  const main = await plan(
    t,
    workflowRunContext(runFixture({ head_branch: 'main', event: 'push' }))
  );
  assert.equal(main.decision.action, 'ignore');
  assert.deepEqual(main.state.statuses, []);
  const other = await plan(t, workflowRunContext(runFixture({ path: '.github/workflows/x.yml' })));
  assert.equal(other.decision.action, 'ignore');
});
test('running, failed and unsuccessful CI evidence map to pending or failure', async (t) => {
  const running = await plan(
    t,
    workflowRunContext(runFixture({ status: 'in_progress', conclusion: null })),
    {
      run: { status: 'in_progress', conclusion: null },
    }
  );
  assert.equal(running.decision.action, 'wait');
  assert.deepEqual(statusStates(running.state.statuses), ['a:pending']);
  const failed = await plan(t, workflowRunContext(), { run: { conclusion: 'failure' } });
  assert.equal(failed.decision.action, 'fail');
  assert.deepEqual(statusStates(failed.state.statuses), ['a:failure']);
  const cancelled = await plan(t, workflowRunContext(), { run: { conclusion: 'cancelled' } });
  assert.equal(cancelled.decision.state, 'failure');
  const fake = fakeGithub(t);
  fake.state.check.conclusion = 'failure';
  const decision = await planPreview({
    github: fake.github,
    context: workflowRunContext(),
    core: fakeCore(),
    workspace: tempDir(t),
  });
  assert.equal(decision.action, 'fail');
  assert.match(decision.description, /CI Result concluded failure/);
  for (const check of [
    { status: 'in_progress', conclusion: null },
    { status: 'completed', conclusion: null },
  ]) {
    const unfinished = fakeGithub(t);
    Object.assign(unfinished.state.check, check);
    const delays = [];
    const waiting = await planPreview({
      github: unfinished.github,
      context: workflowRunContext(),
      core: fakeCore(),
      workspace: tempDir(t),
      sleep: async (ms) => delays.push(ms),
    });
    assert.equal(waiting.action, 'wait');
    assert.match(waiting.description, /CI Result is still running/);
    assert.deepEqual(delays, [3000, 6000, 12000]);
  }
});
// #1336: merge group d07b3da5 read `CI Result` as running after the CI run had completed, and
// nothing re-evaluated the pending merge-group status. A completed run's CI Result re-reads.
test('a stale CI Result read after a completed CI run re-reads before publishing pending', async (t) => {
  for (const missing of [false, true]) {
    const f = queueFixture(t);
    const settled = f.state.check;
    const reads = [];
    const paginate = f.github.paginate;
    f.github.paginate = async (endpoint, params) => {
      if (endpoint !== 'checks') return paginate(endpoint, params);
      reads.push(params.ref);
      if (reads.length > 1) return [settled];
      return missing ? [] : [{ ...settled, status: 'in_progress', conclusion: null }];
    };
    const delays = [];
    const decision = await planPreview({
      github: f.github,
      context: workflowRunContext(f.state.run),
      core: fakeCore(),
      workspace: tempDir(t),
      sleep: async (ms) => delays.push(ms),
    });
    assert.equal(decision.action, 'request', `missing=${missing}`);
    assert.deepEqual(reads, [HEAD, HEAD]);
    assert.deepEqual(delays, [3000]);
  }
  const failed = queueFixture(t);
  failed.state.check.conclusion = 'failure';
  const delays = [];
  const decision = await planPreview({
    github: failed.github,
    context: workflowRunContext(failed.state.run),
    core: fakeCore(),
    workspace: tempDir(t),
    sleep: async (ms) => delays.push(ms),
  });
  assert.equal(decision.action, 'fail');
  assert.deepEqual(delays, []);
});
test('head movement, base movement, stale attempts and superseded runs cannot deploy', async (t) => {
  const moved = await plan(t, workflowRunContext(), {
    pull: pullFixture({ head: { sha: sha('e'), ref: 'feature', repo: { full_name: REPO_NAME } } }),
  });
  assert.equal(moved.decision.action, 'ignore');
  assert.deepEqual(moved.state.statuses, []);
  const baseMoved = await plan(t, workflowRunContext(), {
    pull: pullFixture({ merge_commit_sha: sha('f') }),
  });
  assert.equal(baseMoved.decision.action, 'fail');
  assert.match(baseMoved.decision.description, /checkedOutSha/);
  const baseShaMoved = await plan(t, workflowRunContext(), {
    pull: pullFixture({ base: { sha: sha('f'), ref: 'main' } }),
    comments: [previewRequestComment()],
  });
  assert.equal(baseShaMoved.decision.action, 'fail');
  assert.match(baseShaMoved.decision.description, /baseSha/);
  const recomputing = await plan(t, workflowRunContext(), {
    pull: pullFixture({ merge_commit_sha: null }),
    readyMergeAfter: 2,
  });
  assert.equal(recomputing.decision.action, 'request');
  assert.deepEqual(statusStates(recomputing.state.statuses), ['a:pending']);
  const staleAttempt = await plan(t, workflowRunContext(runFixture({ run_attempt: 2 })), {
    run: { run_attempt: 2 },
  });
  assert.equal(staleAttempt.decision.action, 'fail');
  assert.match(staleAttempt.decision.description, /runAttempt: manifest 1, expected 2/);
  assert.match(staleAttempt.decision.description, /Push a new commit/);
  assert.deepEqual(staleAttempt.state.dispatches, []);
  assert.ok(staleAttempt.state.statuses.every((status) => status.state !== 'success'));
  const rebuiltAttempt = await plan(t, workflowRunContext(runFixture({ run_attempt: 2 })), {
    run: { run_attempt: 2 },
    manifest: { runAttempt: 2 },
  });
  assert.equal(rebuiltAttempt.decision.action, 'request');
  const closed = await plan(t, workflowRunContext(), { pull: pullFixture({ state: 'closed' }) });
  assert.equal(closed.decision.action, 'ignore');
  const retargeted = await plan(t, workflowRunContext(), {
    pull: pullFixture({ base: { sha: BASE, ref: 'develop' } }),
  });
  assert.equal(retargeted.decision.action, 'ignore');
});
test('tampered manifests, missing or expired artifacts and malicious archives fail closed', async (t) => {
  for (const [name, manifest, pattern] of [
    ['digest', { digest: 'e'.repeat(64) }, /digest/],
    ['repository', { repository: FORK_NAME }, /repository/],
    ['pull request', { pullRequest: 43 }, /pullRequest/],
    ['run id', { runId: 901 }, /runId/],
    ['tree', { treeSha: sha('9') }, /treeSha/],
    [
      'branch',
      { previewBranch: 'preview-pr-43', appUrl: previewAppUrl('preview-pr-43') },
      /previewBranch/,
    ],
  ]) {
    const { decision } = await plan(t, workflowRunContext(), { manifest });
    assert.equal(decision.action, 'fail', name);
    assert.match(decision.description, pattern, name);
  }
  const base = await plan(t, workflowRunContext());
  for (const [name, rawManifest, pattern] of [
    ['profile version', { ...base.manifest, buildProfileVersion: 99 }, /profile version/],
    ['production profile', { ...base.manifest, profile: 'production' }, /not a preview/],
    ['manifest version', { ...base.manifest, version: 2 }, /manifest version/],
  ]) {
    const { decision } = await plan(t, workflowRunContext(), { rawManifest });
    assert.equal(decision.action, 'fail', name);
    assert.match(decision.description, pattern, name);
  }
  const missing = await plan(t, workflowRunContext(), { artifacts: [] });
  assert.match(missing.decision.description, /missing or expired/);
  const expired = await plan(t, workflowRunContext(), {
    artifacts: [{ id: 77, name: ARTIFACT_NAME, expired: true }],
  });
  assert.match(expired.decision.description, /missing or expired/);
  const duplicate = await plan(t, workflowRunContext(), {
    artifacts: [
      { id: 77, name: ARTIFACT_NAME, expired: false },
      { id: 78, name: ARTIFACT_NAME, expired: false },
    ],
  });
  assert.match(duplicate.decision.description, /missing or expired/);
  const unreadable = await plan(t, workflowRunContext(), { rawManifest: 'not json' });
  assert.match(unreadable.decision.description, /verification failed|no readable manifest/);
  const fake = fakeGithub(t);
  fake.state.archive = buildZip([{ name: '../../etc/passwd', data: 'x' }]);
  await assert.rejects(
    planPreview({
      github: fake.github,
      context: workflowRunContext(),
      core: fakeCore(),
      workspace: tempDir(t),
    }),
    /traversal/
  );
  assert.deepEqual(fake.state.statuses, []);
  await publishControllerFailure({
    github: fake.github,
    context: workflowRunContext(),
    core: fakeCore(),
  });
  assert.deepEqual(statusStates(fake.state.statuses), ['a:failure']);
});
test('pull_request builds verify against the test-merge tree when the head is behind base', async (t) => {
  // A PR behind main builds a test merge whose tree differs from the head commit's tree.
  const mergeTree = sha('7');
  const behind = await plan(t, workflowRunContext(), {
    mergeTree,
    manifest: { treeSha: mergeTree },
  });
  assert.equal(behind.decision.action, 'request', behind.decision.description);
  const headTree = await plan(t, workflowRunContext(), { mergeTree });
  assert.equal(headTree.decision.action, 'fail');
  assert.match(headTree.decision.description, /treeSha/);
  for (const [label, parents] of [
    ['base parent', [{ sha: sha('f') }, { sha: HEAD }]],
    ['head parent', [{ sha: BASE }, { sha: sha('e') }]],
  ]) {
    const unrelated = await plan(t, workflowRunContext(), {
      mergeTree,
      manifest: { treeSha: mergeTree },
      commits: { [MERGE]: { tree: { sha: mergeTree }, parents } },
    });
    assert.equal(unrelated.decision.action, 'fail', label);
    assert.match(unrelated.decision.description, /treeSha/, label);
  }
  const regenerated = sha('9');
  const behindMerge = { tree: { sha: mergeTree }, parents: [{ sha: BASE }, { sha: HEAD }] };
  const rewritten = await plan(t, workflowRunContext(), {
    pull: pullFixture({ merge_commit_sha: regenerated }),
    manifest: { treeSha: mergeTree },
    commits: { [MERGE]: behindMerge, [regenerated]: behindMerge },
  });
  assert.equal(rewritten.decision.action, 'request', rewritten.decision.description);
  const drifted = await plan(t, workflowRunContext(), {
    pull: pullFixture({ merge_commit_sha: regenerated }),
    manifest: { treeSha: mergeTree },
    commits: { [MERGE]: behindMerge, [regenerated]: { ...behindMerge, tree: { sha: sha('e') } } },
  });
  assert.equal(drifted.decision.action, 'fail');
  const missing = await plan(t, workflowRunContext(), {
    manifest: { treeSha: mergeTree },
    commits: { [MERGE]: Object.assign(new Error('No commit found'), { status: 404 }) },
  });
  assert.equal(missing.decision.action, 'fail');
  assert.match(missing.decision.description, /treeSha/);
});
test('a matching earlier success is reused instead of redeploying', async (t) => {
  const first = await plan(t, workflowRunContext());
  const marker = successMarker(first.manifest.digest);
  // Pull-request builds claim the test-merge tree. A degraded API response without a usable tree
  // yields a null expectation that no real manifest can match, so verification fails closed.
  const treeless = await plan(t, workflowRunContext(), {
    commits: { [MERGE]: { tree: {}, parents: [{ sha: BASE }, { sha: HEAD }] } },
  });
  assert.equal(treeless.decision.action, 'fail');
  assert.match(treeless.decision.description, /treeSha/);
  const reused = await plan(t, workflowRunContext(), {
    previewStatuses: [
      {
        id: 9,
        context: 'Preview Result',
        state: 'success',
        description: `Preview deployed ${marker}`,
        target_url: PREVIOUS_PREVIEW_URL,
      },
      { id: 10, context: 'Preview Result', state: 'pending', description: 'Draft' },
    ],
  });
  assert.equal(reused.decision.action, 'reuse');
  assert.equal(reused.decision.reuseTargetUrl, PREVIOUS_PREVIEW_URL);
  assert.deepEqual(statusStates(reused.state.statuses), ['a:success']);
  assert.ok(reused.state.statuses.every((status) => status.target_url === PREVIOUS_PREVIEW_URL));
  for (const options of [
    { previousArtifacts: [] },
    { previousJobs: [] },
    { previousRun: { head_branch: 'other' } },
    { previousTarget: 'https://github.com/other/repo/actions/runs/444' },
    { previousTarget: `https://github.com/${REPO_NAME}/actions/runs/999` },
  ]) {
    const untrusted = await plan(t, workflowRunContext(), {
      ...options,
      previewStatuses: [
        {
          id: 9,
          context: 'Preview Result',
          state: 'success',
          description: `Preview deployed ${marker}`,
          target_url: options.previousTarget ?? PREVIOUS_PREVIEW_URL,
        },
      ],
    });
    assert.equal(untrusted.decision.action, 'request');
  }
  const otherProfile = await plan(t, workflowRunContext(), {
    previewStatuses: [
      {
        id: 9,
        context: 'Preview Result',
        state: 'success',
        description: `Preview deployed ${marker.replace(/v\d+\]$/, 'v0]')}`,
      },
    ],
  });
  assert.equal(otherProfile.decision.action, 'request');
  const otherDigest = await plan(t, workflowRunContext(), {
    previewStatuses: [
      {
        id: 9,
        context: 'Preview Result',
        state: 'success',
        description: `Preview deployed ${successMarker('f'.repeat(64))}`,
      },
    ],
  });
  assert.equal(otherDigest.decision.action, 'request');
});
test('metadata events keep previews pending; ready-for-review reuses CI and close is ignored', async (t) => {
  const ready = await plan(t, pullTargetContext(pullFixture(), 'ready_for_review'));
  assert.equal(ready.decision.action, 'request');
  assert.equal(ready.decision.runId, 900);
  const noRun = await plan(t, pullTargetContext(pullFixture(), 'opened'), { noRuns: true });
  assert.equal(noRun.decision.action, 'wait');
  assert.match(noRun.decision.description, /Waiting for CI/);
  const draft = await plan(
    t,
    pullTargetContext(pullFixture({ draft: true }), 'converted_to_draft'),
    {
      pull: pullFixture({ draft: true }),
    }
  );
  assert.equal(draft.decision.action, 'skip');
  assert.equal(draft.decision.state, 'pending');
  const closed = await plan(t, pullTargetContext(pullFixture({ state: 'closed' }), 'closed'), {
    pull: pullFixture({ state: 'closed' }),
  });
  assert.equal(closed.decision.action, 'ignore');
  assert.deepEqual(closed.state.statuses, []);
  const duplicate = await plan(t, pullTargetContext(pullFixture(), 'synchronize'));
  assert.equal(duplicate.decision.action, 'wait');
});
test('manual branch previews deploy without a pull request and reject the production branch', async (t) => {
  const previewBranch = previewBranchName({ branch: 'wip/release-1.2.3-1-1' });
  const staged = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    associated: [],
    run: { event: 'workflow_dispatch', head_branch: 'wip/release-1.2.3-1-1', pull_requests: [] },
    manifest: {
      pullRequest: null,
      baseSha: null,
      checkedOutSha: HEAD,
      previewBranch,
      appUrl: previewAppUrl(previewBranch),
    },
  });
  assert.equal(staged.decision.action, 'deploy');
  assert.equal(staged.decision.pullRequest, null);
  assert.equal(staged.decision.previewBranch, previewBranch);
  assert.deepEqual(statusStates(staged.state.statuses), ['a:pending']);
  // The Crowdin `locales` dispatch resolves its open pull request through the validated head, but
  // the dispatch build itself carries branch-derived manifest claims (no PR, head checkout).
  const localesPull = pullFixture({
    head: { sha: HEAD, ref: 'locales', repo: { full_name: REPO_NAME } },
  });
  const localesBranch = previewBranchName({ branch: 'locales' });
  const crowdin = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    pull: localesPull,
    associated: [localesPull],
    run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
    manifest: {
      pullRequest: null,
      baseSha: null,
      checkedOutSha: HEAD,
      previewBranch: localesBranch,
      appUrl: previewAppUrl(localesBranch),
    },
  });
  assert.equal(crowdin.decision.action, 'deploy');
  assert.equal(crowdin.decision.pullRequest, 42);
  assert.equal(crowdin.decision.runEvent, 'workflow_dispatch');
  assert.equal(crowdin.decision.previewBranch, localesBranch);
  assert.deepEqual(statusStates(crowdin.state.statuses), ['a:pending']);
  const differentTree = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    pull: localesPull,
    associated: [localesPull],
    mergeTree: sha('e'),
    run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
  });
  assert.equal(differentTree.decision.action, 'wait');
  assert.match(differentTree.decision.description, /differs from the PR test merge/);
  assert.deepEqual(statusStates(differentTree.state.statuses), ['a:pending']);
  const staleBase = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    pull: localesPull,
    associated: [localesPull],
    mainSha: sha('e'),
    run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
  });
  assert.equal(staleBase.decision.action, 'wait');
  assert.match(staleBase.decision.description, /base is no longer current main/);
  const docsOnly = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    pull: localesPull,
    associated: [localesPull],
    files: [{ filename: 'docs/preview.md' }],
    mergeTree: sha('e'),
    run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
  });
  assert.equal(docsOnly.decision.action, 'wait');
  assert.match(docsOnly.decision.description, /differs from the PR test merge/);
  assert.deepEqual(statusStates(docsOnly.state.statuses), ['a:pending']);
  const matchingDocs = await plan(t, workflowDispatchContext(), {
    inputs: { run_id: '900' },
    pull: localesPull,
    associated: [localesPull],
    files: [{ filename: 'docs/preview.md' }],
    run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
  });
  assert.equal(matchingDocs.decision.action, 'skip');
  assert.deepEqual(statusStates(matchingDocs.state.statuses), ['a:success']);
  const { github, state, decision } = crowdin;
  state.mergeTree = sha('e');
  await assert.rejects(
    verifyForDeploy({
      github,
      context: workflowDispatchContext(),
      core: fakeCore(),
      decision,
      destination: join(tempDir(t), 'changed-tree'),
    }),
    /differs from the PR test merge/
  );
  const late = await publishResult({
    github,
    context: workflowDispatchContext(),
    core: fakeCore(),
    decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: {},
  });
  assert.equal(late, 'obsolete');
  assert.deepEqual(statusStates(state.statuses), ['a:pending']);
  const production = await plan(
    t,
    workflowRunContext(runFixture({ event: 'workflow_dispatch', head_branch: 'main' }))
  );
  assert.equal(production.decision.action, 'ignore');
});
test('the maintainer rerun path repeats every check and only runs from the default branch', async (t) => {
  const context = workflowDispatchContext();
  const rerun = await plan(t, context, { inputs: { run_id: '900' } });
  assert.equal(rerun.decision.action, 'deploy');
  const badInput = await plan(t, context, { inputs: { run_id: 'abc' } });
  assert.equal(badInput.decision.action, 'fail');
  assert.deepEqual(badInput.state.statuses, []);
  const wrongRef = await plan(
    t,
    { ...context, ref: 'refs/heads/feature' },
    { inputs: { run_id: '900' } }
  );
  assert.equal(wrongRef.decision.action, 'ignore');
  const failedRerun = await plan(t, context, {
    inputs: { run_id: '900' },
    run: { conclusion: 'failure' },
  });
  assert.equal(failedRerun.decision.action, 'fail');
});
test('status publication failures propagate so the gate cannot pass silently', async (t) => {
  const fake = fakeGithub(t, { failPublish: true });
  await assert.rejects(
    planPreview({
      github: fake.github,
      context: workflowRunContext(),
      core: fakeCore(),
      workspace: tempDir(t),
    }),
    /status API unavailable/
  );
});
/* ------------------------------------------------------------------------------------------ */
/* Controller: deployment verification and results                                            */
/* ------------------------------------------------------------------------------------------ */
test('deployment verification repeats freshness checks and re-verifies the artifact', async (t) => {
  const context = workflowDispatchContext();
  const { decision, github, state } = await plan(t, context, { inputs: { run_id: '900' } });
  const core = fakeCore();
  const destination = join(tempDir(t), 'dist');
  const manifest = await verifyForDeploy({
    github,
    context,
    core,
    decision,
    destination,
  });
  assert.equal(manifest.digest, decision.digest);
  assert.equal(readFileSync(join(destination, 'index.html'), 'utf8'), '<html>ok</html>');
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision: { ...decision, action: 'skip' },
      destination,
    }),
    /not planned/
  );
  for (const previewBranch of ['main', 'feature', undefined])
    await assert.rejects(
      verifyForDeploy({
        github,
        context,
        core,
        decision: { ...decision, previewBranch },
        destination,
      }),
      /non-preview branch/
    );
  state.pull = pullFixture({
    head: { sha: sha('e'), ref: 'feature', repo: { full_name: REPO_NAME } },
  });
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision,
      destination: join(tempDir(t), 'x'),
    }),
    /head moved/
  );
  state.pull = pullFixture({ draft: true });
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision,
      destination: join(tempDir(t), 'y'),
    }),
    /not open and ready/
  );
  state.pull = pullFixture();
  state.run = runFixture({ run_attempt: 2 });
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision,
      destination: join(tempDir(t), 'z'),
    }),
    /attempt superseded/
  );
  // Approval for a fork cannot carry forward: the same decision is refused once the head moves.
  state.run = runFixture();
  state.pull = pullFixture({
    head: { sha: sha('e'), ref: 'feature', repo: { full_name: FORK_NAME } },
  });
  await assert.rejects(
    verifyForDeploy({
      github,
      context,
      core,
      decision: { ...decision, fork: true, environment: ENVIRONMENTS.fork },
      destination: join(tempDir(t), 'w'),
    }),
    /head moved/
  );
});
test('a regenerated test merge with the same parents and tree keeps the candidate current', async (t) => {
  // GitHub rewrites the test-merge commit (new SHA, same parents and tree) when a merge is
  // attempted. The artifact built from the earlier SHA still represents the same content.
  const regenerated = sha('9');
  const sameMerge = { tree: { sha: TREE }, parents: [{ sha: BASE }, { sha: HEAD }] };
  const context = workflowDispatchContext();
  const { decision, github, state } = await plan(t, context, {
    inputs: { run_id: '900' },
    pull: pullFixture({ merge_commit_sha: regenerated }),
    commits: { [MERGE]: sameMerge },
  });
  assert.equal(decision.action, 'deploy', decision.description);
  assert.deepEqual(statusStates(state.statuses), ['a:pending']);
  state.pull = pullFixture({ merge_commit_sha: sha('8') });
  state.commits[regenerated] = sameMerge;
  const core = fakeCore();
  await verifyForDeploy({
    github,
    context,
    core,
    decision,
    destination: join(tempDir(t), 'regenerated'),
  });
  state.statuses.length = 0;
  const published = await publishResult({
    github,
    context,
    core,
    decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: {},
  });
  assert.equal(published, 'success');
  assert.deepEqual(statusStates(state.statuses), ['a:success']);
  for (const [label, commit] of [
    ['tree', { ...sameMerge, tree: { sha: sha('e') } }],
    ['base parent', { ...sameMerge, parents: [{ sha: sha('f') }, { sha: HEAD }] }],
    ['head parent', { ...sameMerge, parents: [{ sha: BASE }, { sha: sha('e') }] }],
  ]) {
    const changed = await plan(t, context, {
      inputs: { run_id: '900' },
      pull: pullFixture({ merge_commit_sha: regenerated }),
      commits: { [MERGE]: commit },
    });
    assert.equal(changed.decision.action, 'fail', label);
    assert.match(changed.decision.description, /checkedOutSha/, label);
  }
});
test('results publish success only for a current candidate and failure for failed stages', async (t) => {
  const context = workflowDispatchContext();
  const { decision, github, state } = await plan(t, context, { inputs: { run_id: '900' } });
  state.statuses.length = 0;
  const core = fakeCore();
  const outcome = await publishResult({
    github,
    context,
    core,
    decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: { url: `https://abc.${PAGES_DOMAIN}` },
  });
  assert.equal(outcome, 'success');
  assert.deepEqual(statusStates(state.statuses), ['a:success']);
  assert.ok(state.statuses[0].description.includes(successMarker(decision.digest)));
  state.statuses.length = 0;
  for (const outcomes of [
    { deploy: 'failure', smoke: 'skipped' },
    { deploy: 'cancelled', smoke: 'skipped' },
    { deploy: 'success', smoke: 'failure' },
    { deploy: 'success', smoke: 'cancelled' },
  ]) {
    const failedCore = fakeCore();
    const result = await publishResult({
      github,
      context,
      core: failedCore,
      decision,
      outcomes,
      evidence: {},
    });
    assert.equal(result, 'failure', JSON.stringify(outcomes));
    assert.ok(failedCore.failed);
  }
  assert.ok(state.statuses.every((status) => status.state === 'failure'));
  // Late completion: the head moved while smoke tests ran, so success is not published.
  state.statuses.length = 0;
  state.pull = pullFixture({
    head: { sha: sha('e'), ref: 'feature', repo: { full_name: REPO_NAME } },
  });
  const late = await publishResult({
    github,
    context,
    core,
    decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: {},
  });
  assert.equal(late, 'obsolete');
  assert.deepEqual(state.statuses, []);
  assert.match(core.warnings.at(-1), /obsolete/);
  state.pull = pullFixture();
  state.run = runFixture({ run_attempt: 2 });
  const superseded = await publishResult({
    github,
    context,
    core,
    decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: {},
  });
  assert.equal(superseded, 'obsolete');
  assert.deepEqual(state.statuses, []);
  // Non-deploy plans were already reported during planning; results only summarize them.
  const skipCore = fakeCore();
  const skip = await publishResult({
    github,
    context,
    core: skipCore,
    decision: { ...decision, action: 'skip', state: 'success' },
    outcomes: {},
    evidence: {},
  });
  assert.equal(skip, 'success');
  assert.deepEqual(state.statuses, []);
  const waiting = await publishResult({
    github,
    context,
    core: fakeCore(),
    decision: { ...decision, action: 'wait', state: 'pending' },
    outcomes: { deploy: 'skipped', smoke: 'skipped' },
    evidence: {},
  });
  assert.equal(waiting, 'pending');
  assert.deepEqual(state.statuses, []);
  // Reporting failures propagate.
  state.run = runFixture();
  state.failPublish = true;
  await assert.rejects(
    publishResult({
      github,
      context: workflowRunContext(),
      core,
      decision,
      outcomes: { deploy: 'success', smoke: 'success' },
      evidence: {},
    }),
    /status API unavailable/
  );
});
test('controller crashes report failure on the candidate revision and never on main', async (t) => {
  const fake = fakeGithub(t);
  const core = fakeCore();
  await publishControllerFailure({
    github: fake.github,
    context: workflowRunContext(),
    core,
    decision: null,
  });
  assert.deepEqual(statusStates(fake.state.statuses), ['a:failure']);
  fake.state.statuses.length = 0;
  await publishControllerFailure({
    github: fake.github,
    context: workflowRunContext(runFixture({ head_branch: 'main', event: 'push' })),
    core,
    decision: null,
  });
  assert.deepEqual(fake.state.statuses, []);
  const standaloneRun = runFixture({
    event: 'workflow_dispatch',
    head_branch: 'wip/release-1.2.3-1-1',
    pull_requests: [],
  });
  const standalone = fakeGithub(t, { run: standaloneRun, associated: [] });
  await publishControllerFailure({
    github: standalone.github,
    context: workflowDispatchContext(),
    core,
    inputs: { run_id: '900' },
  });
  assert.deepEqual(statusStates(standalone.state.statuses), ['a:failure']);
  const superseded = fakeGithub(t, { latestRuns: [runFixture({ id: 901 })] });
  await publishControllerFailure({
    github: superseded.github,
    context: workflowRunContext(),
    core,
  });
  assert.deepEqual(superseded.state.statuses, []);
  const oldBase = fakeGithub(t, {
    pull: pullFixture({ base: { sha: sha('f'), ref: 'main' } }),
  });
  await publishControllerFailure({
    github: oldBase.github,
    context: workflowRunContext(),
    core,
  });
  assert.deepEqual(oldBase.state.statuses, []);
  const forkPull = pullFixture({
    head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } },
  });
  const forkRun = runFixture({
    head_repository: { full_name: FORK_NAME },
    pull_requests: [],
  });
  const fork = fakeGithub(t, { pull: forkPull, run: forkRun });
  await publishControllerFailure({
    github: fork.github,
    context: workflowRunContext(forkRun),
    core,
  });
  assert.deepEqual(fork.state.statuses, []);
  const differentMergeTree = fakeGithub(t, { pull: forkPull, run: forkRun, mergeTree: sha('e') });
  await publishControllerFailure({
    github: differentMergeTree.github,
    context: workflowRunContext(forkRun),
    core,
  });
  assert.deepEqual(differentMergeTree.state.statuses, []);
  const staleForkBase = fakeGithub(t, { pull: forkPull, run: forkRun, mainSha: sha('e') });
  await publishControllerFailure({
    github: staleForkBase.github,
    context: workflowRunContext(forkRun),
    core,
  });
  assert.deepEqual(staleForkBase.state.statuses, []);
  await publishControllerFailure({
    github: fake.github,
    context: workflowRunContext(),
    core,
    decision: { pullRequest: 42, headSha: HEAD, mergeSha: MERGE },
  });
  assert.deepEqual(statusStates(fake.state.statuses), ['a:failure']);
  fake.state.statuses.length = 0;
  await publishControllerFailure({
    github: fake.github,
    context: workflowRunContext(),
    core,
    decision: { pullRequest: 42, headSha: HEAD, mergeSha: null },
  });
  // Head-targeted statuses do not depend on GitHub having computed the test merge.
  assert.deepEqual(statusStates(fake.state.statuses), ['a:failure']);
});
test('hourly reconciliation repairs only missing head statuses', async (t) => {
  const fake = fakeGithub(t);
  const options = {
    github: fake.github,
    context: scheduleContext(),
    core: fakeCore(),
    workspace: tempDir(t),
  };
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(statusStates(fake.state.statuses), ['a:pending']);
  fake.state.statuses.length = 0;
  fake.state.previewStatuses = [{ id: 10, context: 'Preview Result', state: 'pending' }];
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(fake.state.statuses, []);
  fake.state.previewStatuses = [];
  fake.state.pull = pullFixture({ merge_commit_sha: null });
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(fake.state.statuses, []);
});
test('hourly reconciliation keeps the repository identity of a proxied context', async (t) => {
  // actions/github-script exposes the context through a Proxy whose `repo`/`repoUrl` are computed
  // reads. Spreading that context drops them, which emptied every API path during hourly
  // reconciliation (`GET /repos///pulls/915 - 404`) and failed the whole schedule run.
  const fake = fakeGithub(t);
  const options = {
    github: fake.github,
    context: new ScriptContext({
      repository: { id: 1, owner: { login: 'tarkovtracker-org' }, name: 'TarkovTracker' },
    }),
    core: fakeCore(),
    workspace: tempDir(t),
  };
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(statusStates(fake.state.statuses), ['a:pending']);
  const [pullQuery] = fake.state.pullListQueries;
  assert.equal(pullQuery.owner, 'tarkovtracker-org');
  assert.equal(pullQuery.repo, 'TarkovTracker');
  assert.equal(pullQuery.base, 'main');
  assert.equal(
    fake.state.statuses[0].target_url,
    'https://github.com/tarkovtracker-org/TarkovTracker/actions/runs/556'
  );
});
test('hourly reconciliation re-evaluates a head left pending on an unready test merge', async (t) => {
  // Planning before GitHub computes the test merge publishes pending on the head. Once the merge
  // exists, the fallback must re-evaluate that head even though a status is already present.
  const early = await plan(t, workflowRunContext(), {
    pull: pullFixture({ merge_commit_sha: null }),
  });
  assert.equal(early.decision.action, 'wait');
  const [mergePending] = early.state.statuses;
  assert.equal(mergePending.sha, HEAD);
  const fake = fakeGithub(t, {
    previewStatuses: [{ id: 10, context: 'Preview Result', ...mergePending }],
  });
  const options = {
    github: fake.github,
    context: scheduleContext(),
    core: fakeCore(),
    workspace: tempDir(t),
  };
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(statusStates(fake.state.statuses), ['a:pending']);
  assert.match(fake.state.statuses[0].description, /Preview enabled: requested/);
  assert.deepEqual(fake.state.dispatches[0].inputs, {
    run_id: '900',
    queue: 'false',
    authorization: 'readiness',
    ci_attempt: '1',
  });
  // A newer ordinary pending reason (awaiting a request or deployment) is left alone.
  fake.state.statuses.length = 0;
  fake.state.previewStatuses = [
    { id: 10, context: 'Preview Result', ...mergePending },
    { id: 11, context: 'Preview Result', state: 'pending', description: 'Deploying.' },
  ];
  await reconcileMissingPreviewStatuses(options);
  assert.deepEqual(fake.state.statuses, []);
});
for (const description of [
  'CI Result is still running.',
  'Waiting for CI Result on this revision.',
  'PR base is no longer current main; rerun PR CI before requesting a preview.',
]) {
  test(`hourly reconciliation re-evaluates a head left pending on "${description}"`, async (t) => {
    const fake = fakeGithub(t, {
      previewStatuses: [{ id: 10, context: 'Preview Result', state: 'pending', description }],
    });
    if (description.startsWith('PR base')) advanceMain(fake.state);
    await reconcileMissingPreviewStatuses({
      github: fake.github,
      context: scheduleContext(),
      core: fakeCore(),
      workspace: tempDir(t),
    });
    assert.deepEqual(statusStates(fake.state.statuses), ['a:pending']);
    assert.match(fake.state.statuses[0].description, /Preview enabled: requested/);
    assert.deepEqual(fake.state.dispatches[0].inputs, {
      run_id: '900',
      queue: 'false',
      authorization: 'readiness',
      ci_attempt: '1',
    });
  });
}
test('trusted hourly recovery preserves standing command binding and readiness exclusions', async (t) => {
  const enabled = fakeGithub(t, { comments: [previewRequestComment()] });
  const refresh = async (fake) =>
    reconcileMissingPreviewStatuses({
      github: fake.github,
      context: scheduleContext(),
      core: fakeCore(),
      workspace: tempDir(t),
    });
  await refresh(enabled);
  assert.equal(enabled.state.dispatches[0].inputs.request_comment_id, '1');
  for (const [label, options] of Object.entries({
    draft: { pull: { draft: true } },
    stop: { comments: [previewRequestComment(2, '/preview stop')] },
    bot: { pull: { user: { id: 49699333, type: 'Bot' } } },
    paths: { files: [{ filename: 'docs/contributing.md' }] },
    staleHead: {
      pull: { head: { sha: sha('e'), ref: 'feature', repo: { full_name: REPO_NAME } } },
    },
    staleBase: { mainSha: sha('e') },
    fork: {
      pull: { head: { sha: HEAD, ref: 'feature', repo: { full_name: FORK_NAME } } },
      run: { head_repository: { full_name: FORK_NAME } },
    },
  })) {
    const fake = fakeGithub(t, options);
    await refresh(fake);
    assert.equal(fake.state.dispatches.length, 0, label);
  }
});
test('test-merge lookups fail closed on missing commits and propagate API failures', async (t) => {
  const regenerated = sha('9');
  const context = workflowDispatchContext();
  const missing = await plan(t, context, {
    inputs: { run_id: '900' },
    pull: pullFixture({ merge_commit_sha: regenerated }),
    commits: { [MERGE]: Object.assign(new Error('No commit found'), { status: 422 }) },
  });
  assert.equal(missing.decision.action, 'fail');
  assert.match(missing.decision.description, /checkedOutSha/);
  const reversed = await plan(t, context, {
    inputs: { run_id: '900' },
    pull: pullFixture({ merge_commit_sha: regenerated }),
    commits: {
      [MERGE]: { tree: { sha: TREE }, parents: [{ sha: HEAD }, { sha: BASE }] },
      [regenerated]: { tree: { sha: TREE }, parents: [{ sha: HEAD }, { sha: BASE }] },
    },
  });
  assert.equal(reversed.decision.action, 'fail');
  await assert.rejects(
    plan(t, context, {
      inputs: { run_id: '900' },
      pull: pullFixture({ merge_commit_sha: regenerated }),
      commits: { [MERGE]: Object.assign(new Error('Server error'), { status: 500 }) },
    }),
    /Server error/
  );
});
test('verifyManifest reports every mismatched claim', (t) => {
  const dir = tempDir(t);
  writeDist(dir);
  const manifest = manifestFor(dir);
  const expected = {
    repository: REPO_NAME,
    pullRequest: 42,
    headSha: HEAD,
    baseSha: BASE,
    checkedOutSha: MERGE,
    runId: 900,
    runAttempt: 1,
    previewBranch: 'preview-pr-42',
    appUrl: previewAppUrl('preview-pr-42'),
  };
  assert.deepEqual(verifyManifest(manifest, expected, manifest.digest), []);
  assert.deepEqual(
    verifyManifest(manifest, { ...expected, checkedOutSha: null }, manifest.digest),
    ['GitHub has not finished computing the test merge for this revision.']
  );
  const errors = verifyManifest(
    manifest,
    { ...expected, headSha: sha('e'), runAttempt: 2 },
    'f'.repeat(64)
  );
  assert.equal(errors.length, 3);
});
/* ------------------------------------------------------------------------------------------ */
/* Deployment evidence and readiness                                                           */
/* ------------------------------------------------------------------------------------------ */
test('deployment records must match project, environment, branch, commit and URL', () => {
  const ndjson = [
    JSON.stringify({ type: 'pages-deploy', deployment_id: '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f70' }),
    JSON.stringify({
      type: 'pages-deploy-detailed',
      deployment_id: '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f70',
      url: `https://abc.${PAGES_DOMAIN}`,
      alias: `https://preview-pr-42.${PAGES_DOMAIN}`,
    }),
  ].join('\n');
  assert.equal(parseWranglerOutput(ndjson).deployment_id, '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f70');
  assert.throws(() => parseWranglerOutput(''), /exactly one/);
  const record = {
    id: '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f70',
    project_name: 'tarkovtracker',
    environment: 'preview',
    url: `https://abc.${PAGES_DOMAIN}`,
    deployment_trigger: { metadata: { branch: 'preview-pr-42', commit_hash: HEAD } },
  };
  const expected = {
    deploymentId: '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f70',
    previewBranch: 'preview-pr-42',
    headSha: HEAD,
  };
  assert.deepEqual(deploymentRecordErrors(record, expected), []);
  assert.ok(deploymentRecordErrors({ ...record, environment: 'production' }, expected).length);
  assert.ok(deploymentRecordErrors({ ...record, project_name: 'other' }, expected).length);
  assert.ok(
    deploymentRecordErrors({ ...record, id: '0b7e1d3c-5f2a-4c8e-9d1b-2a3c4d5e6f71' }, expected)
      .length
  );
  assert.ok(
    deploymentRecordErrors({ ...record, url: 'https://tarkovtracker.org' }, expected).length
  );
  assert.ok(
    deploymentRecordErrors({ ...record, url: `http://abc.${PAGES_DOMAIN}` }, expected).length
  );
  const production = deploymentRecordErrors(
    { ...record, deployment_trigger: { metadata: { branch: 'main', commit_hash: HEAD } } },
    { ...expected, previewBranch: 'main' }
  );
  assert.ok(production.includes('deployment targets production branch'));
  assert.ok(
    deploymentRecordErrors(
      {
        ...record,
        deployment_trigger: { metadata: { branch: 'preview-pr-42', commit_hash: sha('e') } },
      },
      expected
    ).length
  );
});
test('readiness polling is bounded and production hosts are recognised', async () => {
  let now = 0;
  const responses = [500, 404, 200];
  const fetchImpl = async () => {
    const status = responses.shift() ?? 200;
    return { status, headers: new Map([['content-type', 'text/html; charset=utf-8']]) };
  };
  const sleep = async (ms) => {
    now += ms;
  };
  const attempts = await waitForDeployment('https://x.example', {
    fetchImpl,
    now: () => now,
    sleep,
  });
  assert.equal(attempts, 3);
  now = 0;
  await assert.rejects(
    waitForDeployment('https://x.example', {
      fetchImpl: async () => {
        throw new Error('down');
      },
      now: () => now,
      sleep,
      windowMs: 20000,
    }),
    /within 20s/
  );
  assert.ok(now <= 20000);
  for (const url of [
    'https://knptqelvsodccnoehmbj.supabase.co/rest/v1/x',
    'https://js.stripe.com/v3',
    'https://www.googletagmanager.com/gtag/js',
    'https://www.clarity.ms/tag/x',
    'https://region1.google-analytics.com/g/collect',
  ])
    assert.equal(isForbiddenRequest(url), true, url);
  for (const url of [
    `https://abc.${PAGES_DOMAIN}/api/tarkov/bootstrap`,
    'https://assets.tarkov.dev/x.png',
    'not a url',
  ])
    assert.equal(isForbiddenRequest(url), false, url);
});
async function previewMutation(file, before, after) {
  const filename = join(process.cwd(), 'scripts/preview', file);
  const source = readFileSync(filename, 'utf8');
  assert.ok(source.includes(before), before);
  const changed = source
    .replace(before, after)
    .replace(
      /from ['"](\.[^'"]+)['"]/g,
      (_, specifier) => `from '${new URL(specifier, pathToFileURL(filename)).href}'`
    );
  return import(`data:text/javascript;base64,${Buffer.from(changed).toString('base64')}`);
}
test('queue profile is authenticated before environment selection and repeated before upload', async (t) => {
  for (const [kind, queue] of [
    ['queue', 'false'],
    ['ordinary', 'true'],
  ]) {
    const f = kind === 'queue' ? queueFixture(t) : fakeGithub(t);
    const args = {
      github: f.github,
      context: workflowDispatchContext(),
      core: fakeCore(),
      workspace: tempDir(t),
      inputs: { run_id: '900', queue },
    };
    const decision = await planPreview(args);
    assert.equal(decision.action, 'fail');
    assert.match(decision.description, /queue profile/);
    assert.equal(decision.environment, undefined);
    assert.equal(f.state.dispatches.length, 0);
    const correct = await planPreview({
      ...args,
      inputs: { ...args.inputs, queue: String(kind === 'queue') },
    });
    assert.equal(correct.action, 'deploy');
    await assert.rejects(
      verifyForDeploy({ ...args, decision: correct, queue, destination: tempDir(t) }),
      /queue profile/
    );
  }
  const f = queueFixture(t);
  const args = {
    github: f.github,
    context: workflowDispatchContext(),
    core: fakeCore(),
    workspace: tempDir(t),
    inputs: { run_id: '900', queue: 'false' },
  };
  const planner = await previewMutation(
    'controller.mjs',
    'requireQueueScope(inputs?.queue, run.event);',
    ''
  );
  assert.equal((await planner.planPreview(args)).action, 'deploy');
  const decision = await planPreview({
    ...args,
    workspace: tempDir(t),
    inputs: { run_id: '900', queue: 'true' },
  });
  const uploader = await previewMutation(
    'controller.mjs',
    'requireQueueScope(queue, run.event);',
    ''
  );
  await uploader.verifyForDeploy({ ...args, decision, queue: 'false', destination: tempDir(t) });
});
function previewGraphql(state) {
  const comments = commentEditTimesGraphql(state);
  return async (query, args) => {
    if (query.includes('query ControlPointer'))
      return { repository: { object: { status: { context: null } } } };
    return comments(query, args);
  };
}
function behindSnapshotOptions(overrides = {}) {
  return {
    // REST PR metadata and the CI/manifest snapshot retain BASE, while GitHub's actual
    // test merge integrates this unchanged head with live main.
    mainSha: sha('7'),
    commits: {
      [MERGE]: { tree: { sha: TREE }, parents: [{ sha: sha('7') }, { sha: HEAD }] },
    },
    ...overrides,
  };
}
test('readiness uses the actual main parent even when the API base snapshot lags', async (t) => {
  const context = workflowDispatchContext();
  const f = await plan(t, context, behindSnapshotOptions({ inputs: readyInputs }));
  assert.equal(f.decision.action, 'deploy', f.decision.description);
  const manifest = await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  assert.equal(manifest.baseSha, BASE);
  assert.equal(f.core.outputs.smoke_ref, sha('7'));
});
test('a stale base snapshot accepts only the live-main test merge and preserves artifact claims', async (t) => {
  const automatic = await plan(t, workflowRunContext(), behindSnapshotOptions());
  assert.equal(automatic.decision.action, 'request', automatic.decision.description);
  const context = workflowDispatchContext();
  const result = await plan(t, context, behindSnapshotOptions({ inputs: { run_id: '900' } }));
  assert.equal(result.decision.action, 'deploy', result.decision.description);
  assert.equal(
    result.decision.baseSha,
    BASE,
    'retain the authenticated run/artifact base snapshot'
  );
  await verifyForDeploy({
    github: result.github,
    context,
    core: result.core,
    decision: result.decision,
    destination: join(tempDir(t), 'behind-snapshot'),
  });
  assert.equal(result.core.outputs.smoke_ref, 'main');
});
test('a stale base snapshot rejects wrong test-merge identities and artifact base claims', async (t) => {
  for (const [label, commit] of [
    ['stale base parent', { tree: { sha: TREE }, parents: [{ sha: BASE }, { sha: HEAD }] }],
    ['wrong base parent', { tree: { sha: TREE }, parents: [{ sha: sha('8') }, { sha: HEAD }] }],
    ['wrong head parent', { tree: { sha: TREE }, parents: [{ sha: sha('7') }, { sha: sha('e') }] }],
    ['reversed parents', { tree: { sha: TREE }, parents: [{ sha: HEAD }, { sha: sha('7') }] }],
    [
      'extra parent',
      { tree: { sha: TREE }, parents: [{ sha: sha('7') }, { sha: HEAD }, { sha: BASE }] },
    ],
    ['wrong tree', { tree: { sha: sha('e') }, parents: [{ sha: sha('7') }, { sha: HEAD }] }],
  ]) {
    const result = await plan(
      t,
      workflowRunContext(),
      behindSnapshotOptions({ commits: { [MERGE]: commit }, comments: [previewRequestComment()] })
    );
    assert.equal(result.decision.action, 'fail', label);
    assert.match(result.decision.description, /treeSha/, label);
  }
  const wrongClaim = await plan(
    t,
    workflowRunContext(),
    behindSnapshotOptions({ manifest: { baseSha: sha('7') }, comments: [previewRequestComment()] })
  );
  assert.equal(wrongClaim.decision.action, 'fail');
  assert.match(wrongClaim.decision.description, /baseSha/);
});
test('a stale base snapshot retains regenerated merge equivalence only on the same live base and tree', async (t) => {
  const regenerated = sha('9');
  const merge = { tree: { sha: TREE }, parents: [{ sha: sha('7') }, { sha: HEAD }] };
  const result = await plan(
    t,
    workflowDispatchContext(),
    behindSnapshotOptions({
      inputs: { run_id: '900' },
      pull: pullFixture({ merge_commit_sha: regenerated }),
      commits: { [MERGE]: merge, [regenerated]: merge },
    })
  );
  assert.equal(result.decision.action, 'deploy', result.decision.description);
  result.state.pull.merge_commit_sha = sha('8');
  result.state.commits[sha('8')] = merge;
  await verifyForDeploy({
    github: result.github,
    context: workflowDispatchContext(),
    core: fakeCore(),
    decision: result.decision,
    destination: join(tempDir(t), 'regenerated-behind'),
  });
  result.state.commits[sha('8')] = { ...merge, tree: { sha: sha('e') } };
  await assert.rejects(
    verifyForDeploy({
      github: result.github,
      context: workflowDispatchContext(),
      core: fakeCore(),
      decision: result.decision,
      destination: join(tempDir(t), 'changed-tree'),
    }),
    /test merge changed/
  );
});
test('a stale base snapshot cannot hide main advancing before upload even with the same merge SHA', async (t) => {
  const result = await plan(
    t,
    workflowDispatchContext(),
    behindSnapshotOptions({ inputs: { run_id: '900' } })
  );
  assert.equal(result.decision.action, 'deploy', result.decision.description);
  result.state.mainSha = sha('8');
  await assert.rejects(
    verifyForDeploy({
      github: result.github,
      context: workflowDispatchContext(),
      core: fakeCore(),
      decision: result.decision,
      destination: join(tempDir(t), 'advanced-main'),
    }),
    /test merge changed/
  );
});
function interimStatus(runId, id) {
  return {
    id,
    context: 'Preview Result',
    state: 'pending',
    description: 'Deploying the validated preview.',
    target_url: `https://github.com/${REPO_NAME}/actions/runs/${runId}`,
  };
}
async function deployedPreview(t, context) {
  const result = await plan(t, context, behindSnapshotOptions({ inputs: { run_id: '900' } }));
  assert.equal(result.decision.action, 'deploy', result.decision.description);
  await verifyForDeploy({
    github: result.github,
    context,
    core: fakeCore(),
    decision: result.decision,
    destination: join(tempDir(t), 'uploaded'),
  });
  result.state.previewStatuses = [interimStatus(context.runId, 20)];
  result.state.statuses.length = 0;
  return result;
}
async function deployedBehindMain(t, context) {
  const result = await deployedPreview(t, context);
  // Another PR merges while smoke tests run: main moves, the head and CI attempt do not (#1357).
  result.state.mainSha = sha('8');
  return result;
}
const lateResult = (result, context, core) =>
  publishResult({
    github: result.github,
    context,
    core,
    decision: result.decision,
    outcomes: { deploy: 'success', smoke: 'success' },
    evidence: {},
  });
const reconcile = (result, t) =>
  reconcileMissingPreviewStatuses({
    github: result.github,
    context: scheduleContext(),
    core: fakeCore(),
    workspace: tempDir(t),
  });
test('main moving after upload ends the head result instead of leaving it pending', async (t) => {
  const context = workflowDispatchContext();
  const result = await deployedBehindMain(t, context);
  const core = fakeCore();
  assert.equal(await lateResult(result, context, core), 'failure');
  assert.deepEqual(statusStates(result.state.statuses), ['a:failure']);
  assert.match(result.state.statuses[0].description, /^Main moved during the preview deploy;/);
  assert.ok(result.state.statuses[0].description.length <= 140);
  assert.match(core.warnings.at(-1), /obsolete candidate: test merge changed/);
  assert.match(core.failed, /Main moved/);
  // The result is terminal: hourly reconciliation must not re-plan an artifact that can no
  // longer match the new test merge.
  result.state.previewStatuses = [{ ...result.state.statuses[0], id: 21 }];
  result.state.statuses.length = 0;
  await reconcile(result, t);
  assert.deepEqual(result.state.statuses, []);
});
test('a briefly missing test merge on unchanged main re-arms the hourly fallback', async (t) => {
  const context = workflowDispatchContext();
  const result = await deployedPreview(t, context);
  result.state.pull = { ...result.state.pull, merge_commit_sha: null };
  const core = fakeCore();
  assert.equal(await lateResult(result, context, core), 'pending');
  assert.deepEqual(statusStates(result.state.statuses), ['a:pending']);
  assert.match(result.state.statuses[0].description, /^GitHub has not finished computing/);
  assert.equal(core.failed, null);
  // Once GitHub computes the test merge again, the hourly fallback re-plans the head.
  result.state.previewStatuses = [{ ...result.state.statuses[0], id: 21 }];
  result.state.pull = { ...result.state.pull, merge_commit_sha: MERGE };
  result.state.statuses.length = 0;
  await reconcile(result, t);
  assert.ok(result.state.statuses.length > 0, 'hourly fallback re-planned the head');
});
test('late staleness leaves a newer owner or owned staleness unreported', async (t) => {
  const context = workflowDispatchContext();
  const newer = await deployedBehindMain(t, context);
  newer.state.previewStatuses.push(interimStatus(777, 21));
  assert.equal(await lateResult(newer, context, fakeCore()), 'obsolete');
  assert.deepEqual(newer.state.statuses, []);
  for (const [label, change] of [
    [
      'head moved',
      (state) => (state.pull = { ...state.pull, head: { ...state.pull.head, sha: sha('e') } }),
    ],
    ['attempt superseded', (state) => (state.run = { ...state.run, run_attempt: 2 })],
    ['closed', (state) => (state.pull = { ...state.pull, state: 'closed' })],
    [
      'retargeted',
      (state) => (state.pull = { ...state.pull, base: { ...state.pull.base, ref: 'release' } }),
    ],
  ]) {
    const owned = await deployedBehindMain(t, context);
    change(owned.state);
    assert.equal(await lateResult(owned, context, fakeCore()), 'obsolete', label);
    assert.deepEqual(owned.state.statuses, [], label);
  }
});
test('dispatched PR previews reject matching trees with invalid ordered parents on a fresh base', async (t) => {
  const pull = pullFixture({ head: { sha: HEAD, ref: 'locales', repo: { full_name: REPO_NAME } } });
  const previewBranch = previewBranchName({ branch: 'locales' });
  for (const [label, parents] of [
    ['stale base', [{ sha: sha('7') }, { sha: HEAD }]],
    ['wrong head', [{ sha: BASE }, { sha: sha('e') }]],
    ['reversed parents', [{ sha: HEAD }, { sha: BASE }]],
    ['extra parent', [{ sha: BASE }, { sha: HEAD }, { sha: sha('7') }]],
  ]) {
    for (const filename of ['app/a.ts', 'docs/preview.md']) {
      const result = await plan(t, workflowDispatchContext(), {
        inputs: { run_id: '900' },
        pull,
        associated: [pull],
        run: { event: 'workflow_dispatch', head_branch: 'locales', pull_requests: [] },
        manifest: {
          pullRequest: null,
          baseSha: null,
          checkedOutSha: HEAD,
          previewBranch,
          appUrl: previewAppUrl(previewBranch),
        },
        files: [{ filename }],
        commits: { [MERGE]: { tree: { sha: TREE }, parents } },
      });
      assert.equal(result.decision.action, 'wait', `${label}: ${filename}`);
      assert.match(result.decision.description, /parents|base is no longer current main/, label);
      assert.deepEqual(statusStates(result.state.statuses), ['a:pending']);
      assert.deepEqual(result.state.dispatches, []);
    }
  }
});
function queueDocsComparison() {
  return {
    status: 'ahead',
    ahead_by: 1,
    behind_by: 0,
    total_commits: 1,
    base_commit: { sha: BASE },
    merge_base_commit: { sha: BASE },
    commits: [{ sha: HEAD, parents: [{ sha: BASE }] }],
    files: [{ filename: 'docs/guide.md', status: 'modified' }],
  };
}
for (const paths of [['docs/guide.md'], toolingPaths])
  test(`proven non-deployable queue (${paths.length} files) publishes the required result without deployment`, async (t) => {
    const f = queueFixture(t);
    f.state.artifacts = [];
    let comparisons = 0;
    f.github.rest.repos.compareCommits = async (params) => {
      assert.deepEqual(params, { ...REPO, base: BASE, head: HEAD, per_page: 100, page: 1 });
      comparisons++;
      return {
        data: {
          ...queueDocsComparison(),
          files: paths.map((filename) => ({ filename, status: 'modified' })),
        },
      };
    };
    f.github.rest.actions.downloadArtifact = () => {
      throw new Error('docs must not download a build');
    };
    const args = {
      github: f.github,
      context: workflowRunContext(f.state.run),
      core: fakeCore(),
      workspace: tempDir(t),
    };
    const decision = await planPreview(args);
    assert.equal(comparisons, 1);
    assert.equal(decision.action, 'skip');
    assert.equal(decision.state, 'success');
    assert.match(decision.description, /Not applicable/);
    assert.equal(decision.headSha, HEAD);
    assert.equal(decision.baseSha, BASE);
    assert.equal(f.state.dispatches.length, 0);
    assert.equal(f.state.statuses.at(-1).sha, HEAD);
    assert.equal(
      await publishResult({ ...args, decision, outcomes: { deploy: 'skipped', smoke: 'skipped' } }),
      'success'
    );
  });
for (const paths of [['docs/guide.md'], toolingPaths])
  test(`non-deployable queue (${paths.length} files) cannot publish success after ref, base or CI attempt changes`, async (t) => {
    for (const [change, reason] of [
      [
        (f) => {
          f.state.queueSha = MERGE;
        },
        /Queue revision moved/,
      ],
      [
        (f) => {
          f.state.mainSha = MERGE;
        },
        /Queue base is no longer current main/,
      ],
      [
        (f) => {
          f.state.run = { ...f.state.run, run_attempt: 2 };
        },
        /CI run attempt superseded/,
      ],
    ]) {
      const f = queueFixture(t);
      f.github.rest.repos.compareCommits = async () => {
        change(f);
        return {
          data: {
            ...queueDocsComparison(),
            files: paths.map((filename) => ({ filename, status: 'modified' })),
          },
        };
      };
      const decision = await planPreview({
        github: f.github,
        context: workflowRunContext(f.state.run),
        core: fakeCore(),
        workspace: tempDir(t),
      });
      assert.equal(decision.action, 'ignore');
      assert.match(decision.description, reason);
      assert.equal(f.state.dispatches.length, 0);
      assert.equal(f.state.statuses.length, 0);
    }
  });
test('queue comparison errors preserve structured obsolete failures and propagate API outages', async (t) => {
  for (const status of [404, 422, 503]) {
    const f = queueFixture(t);
    f.github.rest.repos.compareCommits = async () => {
      throw Object.assign(new Error('comparison service unavailable'), { status });
    };
    const pending = planPreview({
      github: f.github,
      context: workflowRunContext(f.state.run),
      core: fakeCore(),
      workspace: tempDir(t),
    });
    if (status === 503) await assert.rejects(pending, /comparison service unavailable/);
    else {
      const decision = await pending;
      assert.equal(decision.action, 'fail');
      assert.match(decision.description, /Queue comparison is no longer available/);
    }
    assert.equal(f.state.dispatches.length, 0);
    assert.equal(
      f.state.statuses.some((x) => x.state === 'success'),
      false
    );
  }
});
/** A canonical queue member whose PR head has a trusted deployed preview of `tree`. */
function reusableQueueFixture(t, tree = TREE, extra = {}) {
  const branch = `gh-readonly-queue/main/pr-42-${BASE}`;
  const previewBranch = previewBranchName({ branch });
  const f = fakeGithub(t, {
    run: { event: 'merge_group', head_branch: branch, pull_requests: [] },
    commits: { [HEAD]: { tree: { sha: TREE }, parents: [{ sha: BASE }] } },
    manifest: {
      pullRequest: null,
      headSha: HEAD,
      baseSha: BASE,
      checkedOutSha: HEAD,
      previewBranch,
      appUrl: previewAppUrl(previewBranch),
    },
    previewStatuses: [
      {
        id: 3,
        context: 'Preview Result',
        state: 'success',
        target_url: `https://github.com/${REPO_NAME}/actions/runs/${PREVIOUS_PREVIEW_RUN_ID}`,
      },
    ],
    previousArtifacts: [{ id: 66, name: `preview-deployment-${HEAD}`, expired: false }],
    latestRuns: [runFixture({ id: 400 })],
    ...extra,
    ciJobs: [
      ...FULL_VALIDATION_JOBS.filter((name) => name !== 'CI Result').map((name) => ({
        name,
        conclusion: 'success',
      })),
      {
        name: 'CI Result',
        run_id: 900,
        run_attempt: 1,
        head_sha: HEAD,
        status: 'completed',
        conclusion: 'success',
      },
      { name: 'Publish preview result', conclusion: 'success' },
    ],
  });
  const evidence = buildZip([
    {
      name: 'deployment-evidence.json',
      data: JSON.stringify({
        headSha: HEAD,
        treeSha: tree,
        pullRequest: 42,
        sourceCiRunId: 400,
        sourceCiAttempt: 1,
      }),
    },
  ]);
  const downloadArtifact = f.github.rest.actions.downloadArtifact;
  f.github.rest.actions.downloadArtifact = async (params) =>
    params.artifact_id === 66 ? { data: evidence } : downloadArtifact(params);
  const getWorkflowRun = f.github.rest.actions.getWorkflowRun;
  f.github.rest.actions.getWorkflowRun = async (params) =>
    params.run_id === 400
      ? { data: runFixture({ id: 400, repository: { full_name: REPO_NAME } }) }
      : getWorkflowRun(params);
  return f;
}
test('an identical queue tree reuses the member PR preview without a deployment', async (t) => {
  const f = reusableQueueFixture(t);
  const decision = await planPreview({
    github: f.github,
    core: fakeCore(),
    workspace: tempDir(t),
    context: workflowRunContext(f.state.run),
  });
  assert.equal(decision.action, 'skip');
  assert.equal(decision.state, 'success');
  assert.match(decision.description, /Reused PR #42 preview of identical tree/);
  assert.equal(f.state.dispatches.length, 0);
  const status = f.state.statuses.at(-1);
  assert.equal(status.sha, HEAD);
  assert.equal(status.state, 'success');
  assert.equal(
    status.target_url,
    `https://github.com/${REPO_NAME}/actions/runs/${PREVIOUS_PREVIEW_RUN_ID}`
  );
});
test('a queue tree that differs from the PR preview tree still deploys its own preview', async (t) => {
  const f = reusableQueueFixture(t, MERGE);
  const decision = await planPreview({
    github: f.github,
    core: fakeCore(),
    workspace: tempDir(t),
    context: workflowRunContext(f.state.run),
  });
  assert.equal(decision.action, 'request', decision.description);
  assert.equal(f.state.dispatches.length, 1);
  assert.equal(f.state.dispatches[0].inputs.queue, 'true');
});
test('a reused queue CI run without a build fails clearly when the reuse proof lapses', async (t) => {
  const f = reusableQueueFixture(t, MERGE, { artifacts: [] });
  const decision = await planPreview({
    github: f.github,
    core: fakeCore(),
    workspace: tempDir(t),
    context: workflowRunContext(f.state.run),
  });
  assert.equal(decision.action, 'fail');
  assert.match(decision.description, /no longer reusable \(Queue tree differs.*re-enqueue/);
  assert.equal(f.state.dispatches.length, 0);
});
test('a rerun that lands during the final readiness check blocks the upload', async (t) => {
  const context = workflowDispatchContext();
  const inputs = { run_id: '900', ci_attempt: '1', authorization: 'readiness' };
  const pull = {
    user: { id: 49699333, type: 'Bot' },
    head: { sha: HEAD, ref: 'dependabot/npm_and_yarn/group', repo: { full_name: REPO_NAME } },
  };
  const f = await plan(t, context, { inputs, pull });
  assert.equal(f.decision.action, 'deploy');
  const { getWorkflowRun } = f.github.rest.actions;
  let reads = 0;
  let rerunFrom = Infinity;
  f.github.rest.actions.getWorkflowRun = async (params) => {
    const response = await getWorkflowRun(params);
    reads += 1;
    return reads < rerunFrom ? response : { data: { ...response.data, run_attempt: 2 } };
  };
  await verifyForDeploy({ ...f, context, destination: tempDir(t) });
  const total = reads;
  assert.ok(total > 1);
  for (let call = 1; call <= total; call += 1) {
    reads = 0;
    rerunFrom = call;
    await assert.rejects(
      verifyForDeploy({ ...f, context, destination: tempDir(t) }),
      /attempt|expected/,
      `rerun visible from read ${call} of ${total}`
    );
  }
});
