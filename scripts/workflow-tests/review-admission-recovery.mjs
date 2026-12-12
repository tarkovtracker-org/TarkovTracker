import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  recordDroppedAdmission,
  recoverDroppedAdmissions,
} from '../ci/review-admission-recovery.mjs';
const repo = { owner: 'tarkovtracker-org', repo: 'TarkovTracker' };
const now = Date.parse('2026-12-12T04:30:00Z');
const recent = '2026-12-12T04:15:00Z';
const before = '2026-12-12T04:10:00Z';
const after = '2026-12-12T04:20:00Z';
const inactive = { info() {}, warning() {}, setOutput() {} };
const droppedJob = {
  id: 1001,
  name: 'Review admission controller',
  run_id: 1234,
  run_attempt: 1,
  status: 'completed',
  conclusion: 'failure',
  runner_id: null,
  steps: [],
};
function recording(jobs) {
  const writes = [];
  const outputs = [];
  const context = { repo, runId: 1234 };
  const github = {
    paginate: async (fn, params) => (await fn(params)).data.jobs,
    rest: {
      actions: {
        listJobsForWorkflowRunAttempt: async (params) => {
          assert.equal(params.run_id, 1234);
          assert.equal(params.attempt_number, 1);
          return { data: { total_count: jobs.length, jobs } };
        },
      },
    },
  };
  return {
    input: {
      github,
      context,
      core: { ...inactive, setOutput: (...values) => outputs.push(values) },
      number: 73,
      attempt: 1,
      write: async (...values) => writes.push(values),
    },
    writes,
    outputs,
  };
}
test('records only an admission controller refused before reaching a runner', async () => {
  const exact = recording([droppedJob]);
  await recordDroppedAdmission(exact.input);
  assert.deepEqual(exact.outputs, [['marker', 'review-admission-recovery-pr-73']]);
  assert.equal(exact.writes[0][0], 'review-admission-recovery.json');
  for (const steps of [[], null]) {
    const unassigned = recording([{ ...droppedJob, runner_id: 0, steps }]);
    await recordDroppedAdmission(unassigned.input);
    assert.deepEqual(unassigned.outputs, exact.outputs);
  }
  const cases = [
    [],
    [droppedJob, droppedJob],
    [{ ...droppedJob, conclusion: 'skipped' }],
    [{ ...droppedJob, run_attempt: 2 }],
    [{ ...droppedJob, runner_id: 1000167000 }],
    [{ ...droppedJob, runner_id: '0' }],
    [{ ...droppedJob, steps: undefined }],
    [{ ...droppedJob, steps: [{ name: 'Set up job' }] }],
    [{ ...droppedJob, name: 'Filter admission event' }],
  ];
  for (const jobs of cases) {
    const other = recording(jobs);
    await recordDroppedAdmission(other.input);
    assert.deepEqual(other.writes, []);
    assert.deepEqual(other.outputs, []);
  }
});
function recoveryRun(number, created_at, extra) {
  return {
    event: 'workflow_dispatch',
    head_branch: 'main',
    display_title: `Review Admission recovery PR ${number}`,
    created_at,
    ...extra,
  };
}
function publicationSource(extra) {
  return {
    path: '.github/workflows/review-admission.yml',
    repository: { full_name: 'tarkovtracker-org/TarkovTracker' },
    event: 'workflow_run',
    status: 'completed',
    conclusion: 'failure',
    created_at: before,
    ...extra,
  };
}
function fixture({
  open,
  history = [],
  active = [],
  congested = false,
  sources = {},
  markers = {},
}) {
  const sent = [];
  const github = {
    paginate: async (fn, params) => {
      const { data } = await fn(params);
      return data.workflow_runs ?? data;
    },
    rest: {
      pulls: { list: async () => ({ data: open.map((number) => ({ number })) }) },
      actions: {
        listWorkflowRuns: async (params) => {
          if (params.status === 'success') {
            return {
              data: { workflow_runs: history.filter((run) => run.conclusion === 'success') },
            };
          }
          const workflow_runs = params.status === 'pending' ? active : [];
          return {
            data: { total_count: congested ? 100 : workflow_runs.length, workflow_runs },
          };
        },
        listArtifactsForRepo: async ({ name }) => {
          const number = Number(name.split('-').at(-1));
          return {
            data: {
              artifacts: (markers[number] ?? [recent]).map((created_at) => ({
                workflow_run: { id: number + 10000 },
                name,
                created_at,
                expired: false,
              })),
            },
          };
        },
        getWorkflowRun: async ({ run_id }) => ({
          data: { id: run_id, ...publicationSource(sources[run_id - 10000]) },
        }),
        createWorkflowDispatch: async (params) => sent.push(params),
      },
    },
  };
  return { input: { github, context: { repo }, core: inactive, now }, sent };
}
test('defers all replay until the publication workflow has capacity', async () => {
  const f = fixture({ open: [73, 74], congested: true });
  await recoverDroppedAdmissions(f.input);
  assert.deepEqual(f.sent, []);
});
test('coalesces a mixed burst into current-main dispatches scoped to the affected PRs', async () => {
  const f = fixture({
    open: [73, 74, 75, 76, 77, 78, 79, 80, 81],
    active: [recoveryRun(75, after, { status: 'pending' })],
    history: [
      recoveryRun(73, before, { status: 'completed', conclusion: 'success' }),
      recoveryRun(74, after, { status: 'completed', conclusion: 'success' }),
      recoveryRun(76, after, { status: 'completed', conclusion: 'failure' }),
      recoveryRun(80, recent, { status: 'completed', conclusion: 'success' }),
    ],
    sources: { 77: { path: '.github/workflows/other.yml' }, 81: { conclusion: 'cancelled' } },
    markers: {
      73: [recent, before, recent],
      78: ['2026-12-11T16:00:00Z'],
      79: [],
    },
  });
  await recoverDroppedAdmissions(f.input);
  assert.deepEqual(
    f.sent,
    [73, 76, 80, 81].map((number) => ({
      ...repo,
      workflow_id: 'review-admission.yml',
      ref: 'main',
      inputs: { pull_request: String(number), recovery: 'true' },
    }))
  );
});
test('caps dispatch at four open PRs per sweep', async () => {
  const f = fixture({ open: [73, 74, 75, 76, 77, 78] });
  await recoverDroppedAdmissions(f.input);
  assert.equal(f.sent.length, 4);
});
test('multiple sweeps clear a burst of 133 dropped events across 11 open PRs', async () => {
  const open = Array.from({ length: 11 }, (_, i) => i + 73);
  const markers = Object.fromEntries(
    open.map((number, i) => [number, Array(i === 0 ? 13 : 12).fill(recent)])
  );
  const history = [];
  const dispatched = [];
  const deferred = [];
  for (let sweep = 0; sweep < 3; sweep++) {
    const f = fixture({ open, history, markers });
    f.input.core = { ...inactive, warning: (message) => deferred.push(message) };
    await recoverDroppedAdmissions(f.input);
    dispatched.push(f.sent.length);
    history.push(
      ...f.sent.map(({ inputs }) =>
        recoveryRun(inputs.pull_request, after, { status: 'completed', conclusion: 'success' })
      )
    );
  }
  assert.deepEqual(dispatched, [4, 4, 3]);
  assert.deepEqual(
    deferred.map((message) => Number(message.split(' ')[0])),
    [7, 3]
  );
});
test('recovery workflows can queue a fresh evaluation without publishing any required status', () => {
  const recovery = readFileSync('.github/workflows/review-admission-recovery.yml', 'utf8');
  const publisher = readFileSync('.github/workflows/review-admission.yml', 'utf8');
  assert.match(recovery, /if: github.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(recovery, /statuses: write|checks: write|environment:|secrets\./);
  const recorder = publisher.split('  record-recovery:')[1].split('  request-promotion:')[0];
  assert.match(recorder, /needs.admission.result == 'failure'/);
  assert.match(recorder, /needs.filter.outputs.pull_request/);
  assert.doesNotMatch(recorder, /: write|environment:|secrets\./);
});
