import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  jobBlock,
  permissionsBlock,
  workflowEvent,
  workflowStep,
} from './helpers/workflow-blocks.mjs';
const read = (path) => readFileSync(path, 'utf8');
const TRUSTED_REF = 'ref: ${{ github.event.repository.default_branch }}';
const SMOKE_REF = 'ref: ${{ needs.deploy.outputs.smoke_ref }}';
/** Only smoke may use a verified main ancestor. All other jobs stay on current main. */
function assertTrustedBoundary(workflow) {
  const checkouts = [
    ...workflow.matchAll(
      /uses: actions\/checkout@[a-f0-9]{40}[^\n]*\n([\s\S]*?)(?=\n {6}- |\n {2}\S)/g
    ),
  ];
  assert.ok(checkouts.length >= 4, 'every job checks out trusted code');
  const smokeCheckout = workflowStep(jobBlock(workflow, 'smoke'), 'Checkout trusted smoke suite');
  assert.ok(smokeCheckout.includes(SMOKE_REF));
  const smokeIndex =
    workflow.indexOf(smokeCheckout) + smokeCheckout.indexOf('uses: actions/checkout@');
  for (const match of checkouts) {
    const block = match[1];
    const expected = match.index === smokeIndex ? SMOKE_REF : TRUSTED_REF;
    assert.deepEqual(
      block.match(/^ +ref: .+$/gm)?.map((line) => line.trim()),
      [expected]
    );
    assert.ok(block.includes('persist-credentials: false'), block);
  }
  assert.doesNotMatch(workflow, /ref: \$\{\{ github\.event\.pull_request\.head/);
  assert.doesNotMatch(workflow, /ref: \$\{\{ github\.event\.workflow_run\.head/);
  assert.doesNotMatch(workflow, /repository: \$\{\{ github\.event\.pull_request\.head\.repo/);
  const deploy = jobBlock(workflow, 'deploy');
  assert.match(deploy, /^ {6}smoke_ref: \$\{\{ steps\.verify\.outputs\.smoke_ref \}\}$/m);
  assert.match(deploy, /^ {6}name: \$\{\{ needs\.plan\.outputs\.environment \}\}$/m);
  assert.match(
    workflowStep(deploy, 'Install pinned deployment tooling'),
    /pnpm install --frozen-lockfile --ignore-scripts/
  );
  const upload = workflowStep(deploy, 'Upload verified output to the Pages preview environment');
  // Pages commands reject --config paths; the trusted default-branch config is discovered
  // from the repo root of the checked-out workspace instead.
  assert.doesNotMatch(upload, /--config/);
  assert.match(upload, /--project-name tarkovtracker/);
  assert.match(upload, /--branch "\$PREVIEW_BRANCH"/);
  assert.match(upload, /preview-\*\) ;;/);
  assert.match(upload, /\[ "\$PREVIEW_BRANCH" != "main" \]/);
  assert.match(upload, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_PAGES_API_TOKEN \}\}/);
  assert.match(upload, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ vars\.CLOUDFLARE_ACCOUNT_ID \}\}/);
  const verifyDeployment = workflowStep(deploy, 'Verify deployment record');
  assert.match(
    verifyDeployment,
    /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_PAGES_API_TOKEN \}\}/
  );
  assert.match(verifyDeployment, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ vars\.CLOUDFLARE_ACCOUNT_ID \}\}/);
  assert.doesNotMatch(deploy, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.doesNotMatch(upload, /pnpm run|node scripts\/preview\/build/);
  // Smoke tests run without Cloudflare credentials, against the unique deployment URL.
  const smoke = jobBlock(workflow, 'smoke');
  assert.doesNotMatch(smoke, /CLOUDFLARE_/);
  assert.doesNotMatch(smoke, /environment:/);
  assert.match(smoke, /PREVIEW_URL: \$\{\{ needs\.deploy\.outputs\.url \}\}/);
  assert.match(
    smoke,
    /^ {6}- uses: \.\/\.github\/actions\/setup-project\n {8}with:\n {10}prepare-nuxt: 'false'\n {6}- name: Install pinned browser/m
  );
  assert.match(smoke, /playwright test --config scripts\/preview\/smoke\/playwright\.config\.mjs/);
  assert.match(workflowStep(smoke, 'Retain smoke evidence'), /retention-days: 30/);
  // The browser install stays off the apt mirror unless the runner image cannot launch Chromium.
  const browser = workflowStep(smoke, 'Install pinned browser');
  assert.match(browser, /timeout -k 15 90 pnpm exec playwright install --only-shell chromium /);
  assert.doesNotMatch(browser, /--with-deps/);
  const probe = browser.indexOf('probe && exit 0');
  assert.ok(probe >= 0, 'a launch probe gates the apt fallback');
  assert.ok(
    probe < browser.indexOf('install-deps'),
    'apt host dependencies are only a fallback after a failed launch probe'
  );
  assert.match(workflowStep(deploy, 'Retain deployment evidence'), /retention-days: 30/);
  assert.match(
    workflowStep(deploy, 'Retain deployment evidence'),
    /name: preview-deployment-\$\{\{ steps\.verify\.outputs\.head_sha/,
    'run-owned deployment evidence must be keyed by the previewed SHA'
  );
}
test('preview controller runs trusted code only and isolates credentials per job', () => {
  const workflow = read('.github/workflows/preview.yml');
  const stateWorkflow = read('.github/workflows/preview-state.yml');
  assertTrustedBoundary(workflow);
  // Only the two reporting jobs may write statuses; the deploy and smoke jobs cannot.
  for (const job of ['plan', 'result'])
    assert.match(permissionsBlock(jobBlock(workflow, job), '    '), /^ {6}statuses: write$/m);
  for (const job of ['deploy', 'smoke'])
    assert.doesNotMatch(permissionsBlock(jobBlock(workflow, job), '    '), /statuses: write/);
  assert.doesNotMatch(workflow, /contents: write|pull-requests: write|id-token: write/);
  const events = [
    'ready_for_review',
    'converted_to_draft',
    'reopened',
    'auto_merge_enabled',
    'closed',
  ];
  assert.match(
    workflowEvent(stateWorkflow, 'pull_request_target'),
    new RegExp(`types: \\[${events.join(', ')}\\]`)
  );
  assert.match(
    workflowEvent(stateWorkflow, 'workflow_run'),
    /workflows: \[CI\]\n\s+types: \[requested, completed\]/
  );
  const state = jobBlock(stateWorkflow, 'state');
  assert.match(workflowStep(state, 'Observe PR test merge'), /mergeRecordName\(github, context\)/);
  assert.match(
    workflowStep(state, 'Retain trusted merge record'),
    /name: \$\{\{ steps\.merge\.outputs\.name \}\}/
  );
  assert.match(
    workflowStep(state, 'Refresh Preview Result'),
    /if: github\.event\.action != 'requested'/
  );
  assert.match(workflowEvent(stateWorkflow, 'schedule'), /cron: '17 \* \* \* \*'/);
  assert.match(stateWorkflow, /cancel-in-progress: false/);
  assert.match(
    stateWorkflow,
    /github\.event\.pull_request\.head\.repo\.full_name \|\| github\.event\.workflow_run\.head_repository\.full_name/
  );
  assert.match(
    stateWorkflow,
    /github\.event\.pull_request\.head\.ref \|\| github\.event\.workflow_run\.head_branch/
  );
  assert.match(workflow, /run-name: Preview CI \$\{\{ inputs\.run_id \}\}/);
  assert.match(stateWorkflow, /reconcileMissingPreviewStatuses/);
  assert.doesNotMatch(workflow, /pull_request_target:|workflow_run:/);
  assert.doesNotMatch(stateWorkflow, /secrets\.|\bdeploy:|\bsmoke:/);
  assert.match(workflowEvent(stateWorkflow, 'workflow_dispatch'), /pull_request:/);
  assert.match(
    stateWorkflow,
    /github\.event_name != 'workflow_dispatch' \|\| github\.ref == 'refs\/heads\/main'/
  );
  assert.match(stateWorkflow, /reconcilePreviewRequest/);
  assert.match(workflowEvent(workflow, 'workflow_dispatch'), /request_control_run_id:/);
  assert.match(stateWorkflow, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.match(stateWorkflow, /persist-credentials: false/);
  assert.match(
    permissionsBlock(jobBlock(stateWorkflow, 'state'), '    '),
    /^ {6}statuses: write$/m
  );
  assert.match(
    workflowStep(jobBlock(stateWorkflow, 'state'), 'Refresh Preview Result'),
    /planPreview/
  );
  assert.match(
    workflowStep(jobBlock(stateWorkflow, 'state'), 'Refresh Preview Result'),
    /catch \(error\) \{\s+await publishControllerFailure\(\{ github, context, core \}\);\s+throw error;/
  );
  assert.match(workflowEvent(workflow, 'workflow_dispatch'), /run_id:/);
  assert.match(workflowEvent(workflow, 'workflow_dispatch'), /request_comment_id:/);
  for (const trustedWorkflow of [workflow, stateWorkflow])
    assert.match(trustedWorkflow, /PREVIEW_OPT_IN_START: \$\{\{ vars\.PREVIEW_OPT_IN_START \}\}/);
  assert.match(
    workflow,
    /group: \$\{\{ inputs.queue && 'pages-preview-lifecycle' \|\| format\('preview-ci-\{0\}', inputs.run_id\) \}\}\n {2}queue: \$\{\{ inputs.queue && 'max' \|\| 'single' \}\}\n {2}cancel-in-progress: \$\{\{ !inputs.queue \}\}/
  );
  assert.match(jobBlock(workflow, 'deploy'), /if: needs\.plan\.outputs\.action == 'deploy'/);
  assert.match(
    jobBlock(workflow, 'result'),
    /if: always\(\) && needs\.plan\.outputs\.action != 'ignore'/
  );
  assert.match(jobBlock(workflow, 'result'), /publishControllerFailure/);
  assert.match(
    workflowStep(jobBlock(workflow, 'result'), 'Publish Preview Result'),
    /catch \(error\) \{\s+await publishControllerFailure\(\{ github, context, core, decision \}\);\s+throw error;/
  );
  // The cancelled branch must emit the supersession notice and return before the failure and
  // result publisher paths, so a superseded run can never publish a status.
  const resultScript = workflowStep(jobBlock(workflow, 'result'), 'Publish Preview Result');
  const cancelledAt = resultScript.indexOf("PLAN_RESULT === 'cancelled'");
  const noticeAt = resultScript.indexOf('superseded by a newer run');
  const returnAt = resultScript.indexOf('return;', cancelledAt);
  const failAt = resultScript.indexOf("core.setFailed('Preview planning did not succeed.')");
  const publishAt = resultScript.indexOf('await publishResult');
  assert.ok(cancelledAt !== -1, 'cancellation branch missing');
  assert.ok(noticeAt > cancelledAt, 'supersession notice must follow the cancelled check');
  assert.ok(returnAt > noticeAt, 'cancelled branch must return before any publication');
  assert.ok(failAt > returnAt, 'planning failure path must come after the cancelled branch');
  assert.ok(publishAt > failAt, 'result publication must follow the guard clauses');
  assert.doesNotMatch(workflow, /name: Preview Result/);
});
test('tampering with the controller boundary is detected', () => {
  const workflow = read('.github/workflows/preview.yml');
  const mutations = [
    [TRUSTED_REF, 'ref: ${{ github.event.workflow_run.head_sha }}'],
    [SMOKE_REF, TRUSTED_REF],
    [TRUSTED_REF, SMOKE_REF],
    [SMOKE_REF, 'ref: ${{ needs.deploy.outputs.head_sha }}'],
    ['steps.verify.outputs.smoke_ref', 'steps.verify.outputs.checked_out_sha'],
    [
      '--project-name tarkovtracker',
      '--project-name tarkovtracker --config "$RUNNER_TEMP/preview-dist/wrangler.toml"',
    ],
    ['pnpm install --frozen-lockfile --ignore-scripts', 'pnpm install --frozen-lockfile'],
    ['[ "$PREVIEW_BRANCH" != "main" ]', 'true'],
    ['name: ${{ needs.plan.outputs.environment }}', 'name: preview'],
    ["prepare-nuxt: 'false'", "prepare-nuxt: 'true'"],
    [
      '      - uses: ./.github/actions/setup-project\n        with:',
      '      - uses: ./.github/actions/setup-project\n' +
        '      - uses: ./.github/actions/other\n' +
        '        # uses: ./.github/actions/setup-project\n        with:',
    ],
  ];
  for (const [before, after] of mutations) {
    const changed = workflow.replace(before, after);
    assert.notEqual(changed, workflow, before);
    assert.throws(() => assertTrustedBoundary(changed), before);
  }
});
function assertPreviewIsolation(toml) {
  const previewStart = toml.search(/^\[\[?env\.preview[.\]]/m);
  assert.ok(previewStart >= 0);
  const preview = toml.slice(previewStart);
  const isolatedKv = preview.match(
    /\[\[env\.preview\.kv_namespaces\]\]\s*binding = "TARKOV_DATA"\s*id = "8b1f5caca19c4d379b601e4bd0f815e6"/
  )?.[0];
  assert.ok(isolatedKv, 'preview binds only the dedicated public game-data namespace');
  assert.doesNotMatch(preview, /6034d8d7b7534946bf04110c33ac3b88/);
  assert.doesNotMatch(
    preview.replace(isolatedKv, ''),
    /kv_namespaces|durable_objects|STRIPE_PRICE|supabase\.co|G-[A-Z0-9]{6,}|price_/
  );
  for (const key of [
    'APP_URL',
    'GA_MEASUREMENT_ID',
    'CLARITY_PROJECT_ID',
    'NUXT_PUBLIC_CLIENT_LOG_SINK_URL',
    'NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL',
    'NUXT_PUBLIC_TURNSTILE_SITE_KEY',
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
  ])
    assert.match(preview, new RegExp(`^${key} = ""$`, 'm'), key);
  assert.match(preview, /^NODE_ENV = "production"$/m);
  // Production configuration remains intact.
  const production = toml.slice(0, previewStart);
  assert.match(production, /\[\[durable_objects\.bindings\]\]/);
  assert.match(production, /\[\[kv_namespaces\]\]/);
  assert.match(production, /^APP_URL = "https:\/\/tarkovtracker\.org"$/m);
}
test('the Pages preview environment carries no production bindings or identifiers', () => {
  assertPreviewIsolation(read('wrangler.toml'));
});
test('a bare preview table cannot hide a production identifier before the KV binding', () => {
  const candidate = read('wrangler.toml').replace(
    '[[env.preview.kv_namespaces]]',
    '[env.preview]\nSUPABASE_URL = "https://hidden.supabase.co"\n\n[[env.preview.kv_namespaces]]'
  );
  assert.throws(() => assertPreviewIsolation(candidate));
});
test('the Validate job builds once through the profile step and uploads a preview artifact', () => {
  const ci = read('.github/workflows/ci.yml');
  const validate = jobBlock(ci, 'validate');
  const profile = workflowStep(validate, 'Resolve build profile');
  assert.match(profile, /run: node scripts\/preview\/build-profile\.mjs/);
  assert.match(profile, /EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.match(profile, /REF_NAME: \$\{\{ github\.ref_name \}\}/);
  // Deployment credentials never reach the candidate build.
  assert.doesNotMatch(validate, /CLOUDFLARE_/);
  const build = workflowStep(validate, 'Build');
  assert.match(build, /^ {8}run: pnpm run build$/m);
  assert.doesNotMatch(build, /^ {8}env:/m);
  const manifest = workflowStep(validate, 'Write preview manifest');
  assert.match(manifest, /if: steps\.profile\.outputs\.profile == 'preview'/);
  assert.match(
    manifest,
    /HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/
  );
  const upload = workflowStep(validate, 'Upload preview build');
  assert.match(upload, /if: steps\.profile\.outputs\.profile == 'preview'/);
  assert.match(upload, /name: pages-preview/);
  assert.match(upload, /retention-days: 7/);
  assert.match(upload, /if-no-files-found: error/);
  assert.ok(validate.indexOf('Resolve build profile') < validate.indexOf('name: Build\n'));
  assert.ok(validate.indexOf('name: Build\n') < validate.indexOf('Write preview manifest'));
  assert.ok(validate.indexOf('Write preview manifest') < validate.indexOf('Upload preview build'));
  const pkg = JSON.parse(read('package.json'));
  assert.match(
    pkg.devDependencies['@playwright/test'],
    /^\d+\.\d+\.\d+$/,
    'Playwright is pinned exactly'
  );
});
test('shared gate scripts wait for both authoritative gates with a 60-minute bound', () => {
  const gate = read('scripts/ci/github-ci-gate.sh');
  assert.match(gate, /readonly GATE_WAIT_ATTEMPTS=360/);
  assert.match(gate, /wait_for_preview_result\(\)/);
  assert.match(gate, /select\(\.context == "Preview Result"\)/);
  // The staged gate authenticates the reported success against run-owned state: exact-SHA
  // status bound to a trusted-revision controller run with a successful result publication
  // and the deployment evidence artifact for the exact previewed SHA.
  assert.match(gate, /preview_result_binding\(\)/);
  // GitHub reports the controller path and main branch separately.
  assert.match(
    gate,
    /\.path == "\.github\/workflows\/preview\.yml" and \.event == "workflow_dispatch"/
  );
  assert.match(gate, /\.head_branch == "main" and \.head_repository\.full_name == \$repo/);
  assert.match(gate, /prefix="https:\/\/github\.com\/\$GITHUB_REPOSITORY\/actions\/runs\/"/);
  assert.match(gate, /Publish preview result" and \.conclusion == "success"/);
  assert.match(gate, /preview-deployment-\\\(\$sha\)/);
  assert.match(gate, /request_preview_after_dispatched_ci\(\)/);
  assert.match(gate, /timeout 60m gh run watch "\$run_id".*--exit-status/);
  assert.match(gate, /wait_for_ci_result "\$sha"/);
  assert.match(gate, /gh workflow run preview\.yml.*--ref main.*"run_id=\$run_id"/);
  const crowdin = read('scripts/ci/crowdin-pr.sh');
  assert.match(crowdin, /dispatch_ci locales\n\s+request_preview_after_dispatched_ci "\$HEAD_SHA"/);
  assert.match(crowdin, /wait_for_preview_result "\$HEAD_SHA"\n/);
  assert.doesNotMatch(crowdin, /merge_commit_sha/);
  assert.match(
    read('scripts/release/release-commit.sh'),
    /request_preview_after_dispatched_ci "\$release_sha"\nwait_for_preview_result "\$release_sha"/
  );
  assert.doesNotMatch(crowdin, /^\s*wait_for_ci_result /m);
  assert.doesNotMatch(read('scripts/release/release-commit.sh'), /^wait_for_ci_result /m);
  for (const name of ['crowdin', 'release'])
    assert.match(
      jobBlock(read(`.github/workflows/${name}.yml`), name === 'crowdin' ? 'sync' : 'release'),
      /timeout-minutes: 90/
    );
});
test('dispatched CI watch polls every 30 seconds and preserves its timeout and failure status', () => {
  const result = spawnSync('bash', ['-s'], {
    encoding: 'utf8',
    input: `set -euo pipefail
source scripts/ci/github-ci-gate.sh
GITHUB_REPOSITORY=tarkovtracker-org/TarkovTracker
DISPATCHED_CI_RUN_ID=123
# Capture the real watch invocation without calling GitHub or waiting.
timeout() { printf '%s\\n' "$@"; return 17; }
request_preview_after_dispatched_ci abc123
`,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 17, result.stderr);
  assert.deepEqual(result.stdout.trim().split('\n'), [
    '60m',
    'gh',
    'run',
    'watch',
    '123',
    '--repo',
    'tarkovtracker-org/TarkovTracker',
    '--interval',
    '30',
    '--exit-status',
  ]);
});
function concurrencyValue(workflow, field, inputs) {
  const value = workflow.match(new RegExp(`^ {2}${field}: (.+)$`, 'm'))[1];
  if (value.startsWith('${{'))
    return new Function('inputs', `return (${value.slice(3, -2)});`)(inputs);
  return field === 'cancel-in-progress' ? JSON.parse(value) : value;
}
function previewScheduling(workflow, queue) {
  return [
    concurrencyValue(workflow, 'queue', { queue }),
    concurrencyValue(workflow, 'cancel-in-progress', { queue }),
  ];
}
test('unapproved ordinary forks use a separate full-workflow group; queue upload and reporting stay locked', () => {
  const workflow = read('.github/workflows/preview.yml');
  const group = workflow.match(/^ {2}group: \$\{\{ (.*) \}\}$/m)[1];
  const evaluate = new Function('inputs', 'format', `return (${group});`);
  const format = (pattern, id) => pattern.replace('{0}', id);
  assert.equal(evaluate({ queue: false, run_id: '123' }, format), 'preview-ci-123');
  assert.equal(evaluate({ queue: true, run_id: '123' }, format), 'pages-preview-lifecycle');
  assert.deepEqual(previewScheduling(workflow, true), ['max', false]);
  assert.deepEqual(previewScheduling(workflow, false), ['single', true]);
  const blocking = workflow
    .replace("queue: ${{ inputs.queue && 'max' || 'single' }}", 'queue: max')
    .replace('cancel-in-progress: ${{ !inputs.queue }}', 'cancel-in-progress: false');
  assert.throws(
    () => assert.deepEqual(previewScheduling(blocking, false), ['single', true]),
    assert.AssertionError
  );
  assert.deepEqual(previewScheduling(blocking, true), ['max', false]);
  assert.equal((workflow.match(/QUEUE_INPUT: \$\{\{ inputs.queue \}\}/g) ?? []).length, 2);
  assert.match(
    workflow,
    /inputs: \{ run_id: process.env.RUN_ID_INPUT, queue: process.env.QUEUE_INPUT/
  );
  assert.match(workflow, /queue: process.env.QUEUE_INPUT,\n +destination:/);
  assert.match(jobBlock(workflow, 'deploy'), /name: \$\{\{ needs.plan.outputs.environment \}\}/);
  assert.match(workflow, /^concurrency:/m);
  assert.doesNotMatch(workflow, /^ {4}concurrency:/m);
});
