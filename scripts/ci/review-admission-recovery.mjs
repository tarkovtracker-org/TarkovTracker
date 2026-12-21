import { writeFile } from 'node:fs/promises';
import { allPages } from './review-admission-api.mjs';
const WORKFLOW = 'review-admission.yml';
const RUN_TITLE = /^Review Admission recovery PR ([1-9]\d*)$/;
const ACTIVE = ['pending', 'queued', 'in_progress', 'requested', 'waiting'];
const ADMISSION_EVENTS = [
  'workflow_run',
  'issue_comment',
  'pull_request_target',
  'workflow_dispatch',
];
// Rotate one batch per scheduled run. The lookback spans 24 nominal repository-wide
// sweeps and stays within the one-day marker retention. Checks per marker depend on
// batch rotation and admission availability.
const SWEEP_INTERVAL = 30 * 60 * 1000;
const LOOKBACK = 24 * SWEEP_INTERVAL;
const MAX_ACTIVE_RUNS = 20;
const MAX_DISPATCHES = 4;
const MAX_SCANNED_PRS = 25;
const CONTROLLER_NAME = 'Review admission controller';
const markerName = (number) => `review-admission-recovery-pr-${number}`;
const recoveryPullNumber = (title) => Number(RUN_TITLE.exec(title)?.[1]);
const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
const emptySteps = (value) => value === null || (Array.isArray(value) && value.length === 0);
function refusedBeforeStart(job, runId, attempt) {
  if (!job) return false;
  return [
    job.run_id === runId,
    job.run_attempt === attempt,
    job.status === 'completed',
    job.conclusion === 'failure',
    [null, 0].includes(job.runner_id),
    emptySteps(job.steps),
  ].every(Boolean);
}
export async function recordDroppedAdmission({
  github,
  context,
  core,
  number,
  attempt,
  write = writeFile,
}) {
  if (![number, attempt, context.runId].every(positiveInteger)) return;
  const jobs = await allPages(github, github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...context.repo,
    run_id: context.runId,
    attempt_number: attempt,
  });
  const matches = jobs.filter(({ name }) => name === CONTROLLER_NAME);
  if (matches.length !== 1 || !refusedBeforeStart(matches[0], context.runId, attempt)) return;
  await write(
    'review-admission-recovery.json',
    `${JSON.stringify({ number, runId: context.runId, attempt })}\n`
  );
  core.setOutput('marker', markerName(number));
}
async function activeRuns(github, repo) {
  let active = 0;
  const runs = [];
  for (const status of ACTIVE) {
    const { data } = await github.rest.actions.listWorkflowRuns({
      ...repo,
      workflow_id: WORKFLOW,
      status,
      per_page: MAX_ACTIVE_RUNS,
    });
    active += data.total_count;
    if (active >= MAX_ACTIVE_RUNS) return null;
    runs.push(...data.workflow_runs);
  }
  return runs;
}
function isRecoveryDispatch(run) {
  return run.event === 'workflow_dispatch' && run.head_branch === 'main';
}
function latestRecovery(latest, run) {
  const pr = recoveryPullNumber(run.display_title);
  if (!positiveInteger(pr)) return;
  const time = Date.parse(run.created_at);
  if (time > (latest.get(pr) ?? 0)) latest.set(pr, time);
}
function lastRecovery(runs) {
  const latest = new Map();
  for (const run of runs.filter(isRecoveryDispatch)) {
    latestRecovery(latest, run);
  }
  return latest;
}
function completedController(job, run) {
  return [
    job.name === CONTROLLER_NAME,
    job.run_id === run.id,
    job.run_attempt === run.run_attempt,
    job.status === 'completed',
    job.conclusion === 'success',
  ].every(Boolean);
}
async function controllerSucceeded(github, repo, run) {
  if (run.conclusion === 'success') return true;
  if (![run.id, run.run_attempt].every(positiveInteger)) return false;
  const jobs = await allPages(github, github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...repo,
    run_id: run.id,
    attempt_number: run.run_attempt,
  });
  return (
    jobs.filter(({ name }) => name === CONTROLLER_NAME).length === 1 &&
    jobs.some((job) => completedController(job, run))
  );
}
async function completedRecoveries(github, repo, since) {
  const finished = await allPages(github, github.rest.actions.listWorkflowRuns, {
    ...repo,
    workflow_id: WORKFLOW,
    event: 'workflow_dispatch',
    status: 'completed',
    branch: 'main',
    created: `>=${new Date(since).toISOString()}`,
  });
  const successful = [];
  for (const run of finished.filter(isRecoveryDispatch)) {
    if (!positiveInteger(recoveryPullNumber(run.display_title))) continue;
    if (await controllerSucceeded(github, repo, run)) successful.push(run);
  }
  return successful;
}
function validMarker(marker, name, cutoff, now) {
  const time = Date.parse(marker.created_at);
  return [
    marker.name === name,
    marker.expired === false,
    positiveInteger(marker.workflow_run?.id),
    // GitHub timestamps have second precision. A dispatch tied with this marker may be older.
    time >= cutoff,
    time <= now,
  ].every(Boolean);
}
function sourceRef(run) {
  return run.event !== 'workflow_dispatch' || run.head_branch === 'main';
}
function trustedSource(run, marker, repo) {
  return [
    run.id === marker.workflow_run.id,
    run.repository?.full_name === `${repo.owner}/${repo.repo}`,
    run.path === `.github/workflows/${WORKFLOW}`,
    ADMISSION_EVENTS.includes(run.event),
    sourceRef(run),
    run.status === 'completed',
    // A manual retry can be cancelled after an earlier attempt recorded the marker.
    ['failure', 'cancelled'].includes(run.conclusion),
    Date.parse(run.created_at) <= Date.parse(marker.created_at),
  ].every(Boolean);
}
async function recoveryMarker(github, repo, number, cutoff, now) {
  const name = markerName(number);
  const markers = await allPages(github, github.rest.actions.listArtifactsForRepo, {
    ...repo,
    name,
  });
  const candidates = markers
    .filter((marker) => validMarker(marker, name, cutoff, now))
    .toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const marker of candidates) {
    const { data: run } = await github.rest.actions.getWorkflowRun({
      ...repo,
      run_id: marker.workflow_run.id,
    });
    if (trustedSource(run, marker, repo)) return marker;
  }
  return null;
}
function pullBatch(pulls, now) {
  if (pulls.length <= MAX_SCANNED_PRS) return pulls;
  const batches = Math.ceil(pulls.length / MAX_SCANNED_PRS);
  const batch = Math.floor(now / SWEEP_INTERVAL) % batches;
  const start = batch * MAX_SCANNED_PRS;
  return pulls.toSorted((a, b) => a.number - b.number).slice(start, start + MAX_SCANNED_PRS);
}
async function recoverable(github, repo, recent, since, now) {
  const pulls = await allPages(github, github.rest.pulls.list, {
    ...repo,
    state: 'open',
    base: 'main',
  });
  const pending = [];
  for (const { number } of pullBatch(pulls, now)) {
    const cutoff = Math.max(since, recent.get(number) ?? 0);
    const marker = await recoveryMarker(github, repo, number, cutoff, now);
    if (marker) pending.push({ number, time: Date.parse(marker.created_at) });
  }
  return pending.toSorted((a, b) => a.time - b.time || a.number - b.number);
}
async function dispatchRecovery(github, repo, number) {
  return github.rest.actions.createWorkflowDispatch({
    ...repo,
    workflow_id: WORKFLOW,
    ref: 'main',
    inputs: { pull_request: String(number), recovery: 'true' },
  });
}
export async function recoverDroppedAdmissions({ github, context, core, now = Date.now() }) {
  const { repo } = context;
  const active = await activeRuns(github, repo);
  if (!active) {
    core.info('Review Admission is busy. Leave recovery markers for the next sweep.');
    return;
  }
  const since = now - LOOKBACK;
  const successful = await completedRecoveries(github, repo, since);
  const recent = lastRecovery([...active, ...successful]);
  const pending = await recoverable(github, repo, recent, since, now);
  if (pending.length > MAX_DISPATCHES) {
    core.warning(
      `${pending.length - MAX_DISPATCHES} PRs remain eligible for a later recovery sweep.`
    );
  }
  for (const { number } of pending.slice(0, MAX_DISPATCHES)) {
    await dispatchRecovery(github, repo, number);
    core.info(`Requested current Review Admission for PR #${number}.`);
  }
}
