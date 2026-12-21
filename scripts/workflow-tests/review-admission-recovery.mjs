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
function fixtureMarker(number, name, entry) {
  return {
    workflow_run: { id: number + 10000 },
    name,
    expired: false,
    ...(typeof entry === 'object' ? entry : { created_at: entry }),
  };
}
function artifactPage(number, name, page, pages) {
  return {
    nextPage: pages[page] ? page + 1 : null,
    artifacts: pages[page - 1].map((entry) => fixtureMarker(number, name, entry)),
  };
}
function fixture({
  open,
  history = [],
  active = [],
  congested = false,
  sources = {},
  markers = {},
  pages = {},
  admitted = [],
  controllerOverrides = {},
}) {
  const sent = [];
  const scanned = [];
  const github = {
    paginate: async (fn, params) => {
      const { data } = await fn(params);
      if (data.nextPage) {
        const next = await fn({ ...params, page: data.nextPage });
        return [...data.artifacts, ...next.data.artifacts];
      }
      if (data.artifacts) return data.artifacts;
      return data.workflow_runs ?? data;
    },
    rest: {
      pulls: {
        list: async (params) => {
          assert.deepEqual(params, { ...repo, state: 'open', base: 'main', per_page: 100 });
          return { data: open.map((number) => ({ number })) };
        },
      },
      actions: {
        listWorkflowRuns: async (params) => {
          assert.equal(params.workflow_id, 'review-admission.yml');
          assert.equal(params.owner, repo.owner);
          assert.equal(params.repo, repo.repo);
          if (params.status === 'completed') {
            assert.equal(params.event, 'workflow_dispatch');
            assert.equal(params.branch, 'main');
            assert.match(params.created, /^>=/);
            return { data: { workflow_runs: history } };
          }
          assert.match(params.status, /^(pending|queued|in_progress|requested|waiting)$/);
          assert.equal(params.per_page, 20);
          const workflow_runs = params.status === 'pending' ? active : [];
          return {
            data: { total_count: congested ? 100 : workflow_runs.length, workflow_runs },
          };
        },
        listArtifactsForRepo: async ({ name, page = 1 }) => {
          const number = Number(name.split('-').at(-1));
          scanned.push(number);
          const markerPages = pages[number] ?? [markers[number] ?? [recent]];
          return { data: artifactPage(number, name, page, markerPages) };
        },
        getWorkflowRun: async ({ run_id }) => ({
          data: { id: run_id, ...publicationSource(sources[run_id - 10000]) },
        }),
        listJobsForWorkflowRunAttempt: async ({ run_id, attempt_number }) => ({
          data: [
            {
              ...droppedJob,
              run_id,
              run_attempt: attempt_number,
              conclusion: admitted.includes(run_id) ? 'success' : 'failure',
              ...controllerOverrides[run_id],
            },
          ],
        }),
        createWorkflowDispatch: async (params) => sent.push(params),
      },
    },
  };
  return { input: { github, context: { repo }, core: inactive, now }, sent, scanned };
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
test('does not miss a trusted marker on a later artifact page', async () => {
  const f = fixture({
    open: [73],
    sources: { 74: { path: '.github/workflows/other.yml' } },
    pages: {
      73: [[{ workflow_run: { id: 10074 }, created_at: after }], [recent]],
    },
  });
  await recoverDroppedAdmissions(f.input);
  assert.equal(f.sent[0]?.inputs.pull_request, '73');
});
test('keeps 24 scheduled recovery opportunities before a marker ages out', async () => {
  for (const minutes of [720, 721]) {
    const f = fixture({ open: [73] });
    f.input.now = Date.parse(recent) + minutes * 60 * 1000;
    await recoverDroppedAdmissions(f.input);
    assert.equal(f.sent.length, minutes === 720 ? 1 : 0);
  }
});
test('rotates every batch across four consecutive scheduled sweeps', async () => {
  const workflow = readFileSync('.github/workflows/review-admission-recovery.yml', 'utf8');
  assert.match(workflow, /^    - cron: '7,37 \* \* \* \*'$/m);
  const open = Array.from({ length: 82 }, (_, index) => index + 1);
  const searched = [];
  for (let sweep = 0; sweep < 4; sweep++) {
    const f = fixture({ open });
    f.input.now = Date.parse('2026-12-12T05:07:00Z') + sweep * 30 * 60 * 1000;
    await recoverDroppedAdmissions(f.input);
    assert.ok(f.scanned.length <= 25);
    searched.push(...f.scanned);
  }
  assert.deepEqual(
    searched.toSorted((a, b) => a - b),
    open
  );
});
test('a failed promotion job does not cause another admission after the controller succeeded', async () => {
  const f = fixture({
    open: [73, 74, 75],
    history: [73, 74, 75].map((number) =>
      recoveryRun(number, after, {
        id: number,
        run_attempt: 1,
        status: 'completed',
        conclusion: 'failure',
      })
    ),
    admitted: [73, 75],
    controllerOverrides: { 75: { run_attempt: 2 } },
  });
  await recoverDroppedAdmissions(f.input);
  assert.deepEqual(
    f.sent.map(({ inputs }) => inputs.pull_request),
    ['74', '75']
  );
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
  const recover = /^  recover:\n(?:    [^\n]*\n|\n)+/m.exec(recovery)?.[0] ?? '';
  assert.match(recover, /^    if: github.ref == 'refs\/heads\/main'$/m);
  assert.match(
    recover,
    /^    permissions:\n      contents: read\n      pull-requests: read\n      actions: write\n    steps:/m
  );
  assert.doesNotMatch(recover, /statuses: write|checks: write|environment:|secrets\./);
  const recorder = publisher.split('  record-recovery:')[1].split('  request-promotion:')[0];
  assert.match(recorder, /needs.admission.result == 'failure'/);
  assert.match(recorder, /needs.filter.outputs.pull_request/);
  assert.doesNotMatch(recorder, /: write|environment:|secrets\./);
});
