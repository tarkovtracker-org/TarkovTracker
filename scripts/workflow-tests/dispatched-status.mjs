import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { jobBlock, permissionsBlock, workflowStep } from './helpers/workflow-blocks.mjs';
function assertStatusBoundary(workflow) {
  const job = jobBlock(workflow, 'ci-result');
  assert.match(job, /^ {4}timeout-minutes: 15$/m);
  assert.match(
    job,
    /^ {4}concurrency:\n {6}group: ci-result-\$\{\{ github\.event_name == 'workflow_dispatch' && 'publication' \|\| github\.run_id \}\}\n {6}queue: max\n {6}cancel-in-progress: false$/m
  );
  const permissions = permissionsBlock(job, '    ')
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .sort();
  assert.deepEqual(permissions, ['contents: read', 'pull-requests: read', 'statuses: write']);
  assert.doesNotMatch(workflow.replace(job, ''), /statuses: write/);
  assert.match(job, /steps:\n {6}- name: Checkout trusted CI aggregation\n/);
  assert.equal(job.match(/uses: actions\/checkout@/g)?.length, 1);
  const checkout = workflowStep(job, 'Checkout trusted CI aggregation');
  assert.match(checkout, /^ {8}uses: actions\/checkout@[a-f0-9]{40}(?: +#[^\n]*)?$/m);
  assert.match(checkout, /^ {10}ref: \$\{\{ github\.event\.repository\.default_branch \}\}$/m);
  assert.match(checkout, /^ {10}persist-credentials: false$/m);
  const proof = jobBlock(workflow, 'confirmation');
  assert.match(
    proof,
    /github\.event_name == 'push' &&\n\s+needs\.changes\.outputs\.main_evidence != '' &&/
  );
  assert.deepEqual(
    permissionsBlock(proof, '    ')
      .trim()
      .split('\n')
      .map((line) => line.trim())
      .sort(),
    ['actions: read', 'contents: read']
  );
  const trusted = workflowStep(proof, 'Checkout trusted main evidence policy');
  assert.match(trusted, /^ {8}uses: actions\/checkout@[a-f0-9]{40}(?: +#[^\n]*)?$/m);
  assert.match(trusted, /^ {10}ref: \$\{\{ github\.event\.repository\.default_branch \}\}$/m);
  assert.match(trusted, /^ {10}persist-credentials: false$/m);
  const recheck = workflowStep(
    proof,
    'Recheck the exact queue attempt before accepting skipped jobs'
  );
  assert.match(recheck, /^ {8}id: confirm$/m);
  assert.match(recheck, /^ {8}uses: actions\/github-script@[a-f0-9]{40}(?: +#[^\n]*)?$/m);
  assert.match(
    recheck,
    /^ {12}await confirmEvidence\(\{ github, context, core \}, process\.env\.EXPECTED_QUEUE_RUN, process\.env\.EXPECTED_QUEUE_REPORTS\);$/m
  );
  const validator = workflowStep(job, 'Require all selected jobs to succeed');
  assert.match(validator, /^ {8}id: validation$/m);
  assert.match(validator, /^ {8}run: node scripts\/ci\/check-ci-result\.mjs$/m);
  const report = workflowStep(job, 'Report dispatched CI to branch rules');
  assert.match(report, /^ {8}if: always\(\) && github\.event_name == 'workflow_dispatch'$/m);
  assert.match(report, /^ {10}VALIDATION_OUTCOME: \$\{\{ steps\.validation\.outcome \}\}$/m);
  assert.match(
    report,
    /^ {8}uses: actions\/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3(?: +#[^\n]*)?$/m
  );
  assert.ok(
    report.includes(
      'const { reportDispatchedCi } = await import(`${process.env.GITHUB_WORKSPACE}/scripts/ci/report-dispatched-ci.mjs`);'
    )
  );
  assert.match(
    report,
    /^ {12}await reportDispatchedCi\(\{ github, context, outcome: process\.env\.VALIDATION_OUTCOME, serialized: true \}\);$/m
  );
  assert.ok(
    job.indexOf('name: Require all selected jobs') < job.indexOf('name: Report dispatched CI')
  );
}
// Mutate only the status job's own checkout; other jobs may check out trusted main for read-only
// policy lookups.
function withStatusCheckoutRef(workflow, ref) {
  const job = jobBlock(workflow, 'ci-result');
  return workflow.replace(
    job,
    job.replace('ref: ${{ github.event.repository.default_branch }}', `ref: ${ref}`)
  );
}
test('only the trusted aggregate CI job reports dispatched validation to branch rules', () => {
  assertStatusBoundary(readFileSync('.github/workflows/ci.yml', 'utf8'));
});
test('the publication job leaves time for the bounded rate-limit waits', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const job = jobBlock(workflow, 'ci-result');
  const shortened = workflow.replace(job, job.replace('timeout-minutes: 15', 'timeout-minutes: 5'));
  assert.notEqual(shortened, workflow);
  assert.throws(() => assertStatusBoundary(shortened));
});
test('another job cannot receive status-write permissions', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const changed = workflow.replace(
    '  changes:\n',
    '  changes:\n    permissions:\n      statuses: write\n'
  );
  assert.notEqual(changed, workflow);
  assert.throws(() => assertStatusBoundary(changed));
});
test('the status-writing job cannot check out candidate code', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const changed = withStatusCheckoutRef(workflow, '${{ github.sha }}');
  assert.notEqual(changed, workflow);
  assert.throws(() => assertStatusBoundary(changed));
});
test('status publication contracts reject misleading configuration changes', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const mutations = [
    ['      statuses: write', '      statuses: write\n      issues: write'],
    [
      "if: always() && github.event_name == 'workflow_dispatch'",
      "if: always() && github.event_name == 'workflow_dispatch' || true",
    ],
    ['id: validation', 'id: validation-other'],
    ['await reportDispatchedCi({', 'await unusedReporter({'],
    ['serialized: true', 'serialized: false'],
    [', serialized: true', ''],
    ['scripts/ci/report-dispatched-ci.mjs', 'scripts/unrelated.mjs'],
  ];
  for (const [before, after] of mutations) {
    const changed = workflow.replace(before, after);
    assert.notEqual(changed, workflow, before);
    assert.throws(() => assertStatusBoundary(changed), before);
  }
  const candidateCheckout = withStatusCheckoutRef(workflow, '${{ github.sha }}');
  const decoy =
    '\n      - name: Unrelated\n        with:\n          ref: ${{ github.event.repository.default_branch }}\n';
  assert.notEqual(candidateCheckout, workflow);
  assert.throws(() => assertStatusBoundary(candidateCheckout + decoy));
});
test('confirmation requires trusted policy and an executable check inside its named step', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const proof = jobBlock(workflow, 'confirmation');
  for (const change of [
    proof.replace('uses: actions/checkout@', 'uses: other/checkout@'),
    proof.replace(/(uses: actions\/github-script@[a-f0-9]{40})/, '$1-extra'),
    proof.replace('ref: ${{ github.event.repository.default_branch }}', 'ref: ${{ github.sha }}'),
    proof.replace('await confirmEvidence(', '// await confirmEvidence('),
  ]) {
    assert.notEqual(change, proof);
    assert.throws(
      () => assertStatusBoundary(workflow.replace(proof, change)),
      assert.AssertionError
    );
  }
});
