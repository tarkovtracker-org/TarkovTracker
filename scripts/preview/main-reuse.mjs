import { FULL_VALIDATION_JOBS } from './queue-reuse.mjs';
const required = new Set([
  ...FULL_VALIDATION_JOBS,
  'Validation plan',
  'Security / CodeQL',
  'Security / Security Scan',
]);
function mainPush({ eventName, ref, sha, payload }) {
  return [
    eventName === 'push',
    ref === 'refs/heads/main',
    payload.forced === false,
    payload.created === false,
    payload.deleted === false,
    /^[0-9a-f]{40}$/.test(sha),
    payload.after === sha,
    /^[0-9a-f]{40}$/.test(payload.before),
  ].every(Boolean);
}
function queueRun(run, { repo, sha, payload }) {
  const repository = repo.owner + '/' + repo.repo;
  return [
    run.repository?.full_name === repository,
    run.head_repository?.full_name === repository,
    run.path === '.github/workflows/ci.yml',
    run.event === 'merge_group',
    run.head_sha === sha,
    new RegExp('^gh-readonly-queue/main/pr-[1-9][0-9]*-' + payload.before + '$').test(
      run.head_branch
    ),
    run.status === 'completed',
    run.conclusion === 'success',
    Number.isSafeInteger(run.id),
    run.id > 0,
    Number.isSafeInteger(run.run_attempt),
    run.run_attempt > 0,
  ].every(Boolean);
}
function passedOnce(jobs, run, name) {
  const matches = jobs.filter((job) => job.name === name);
  if (matches.length !== 1) return false;
  const [job] = matches;
  return [
    job.run_id === run.id,
    job.run_attempt === run.run_attempt,
    job.head_sha === run.head_sha,
    job.status === 'completed',
    job.conclusion === 'success',
  ].every(Boolean);
}
async function findRun(github, context) {
  const { data } = await github.rest.actions.listWorkflowRuns({
    ...context.repo,
    workflow_id: 'ci.yml',
    event: 'merge_group',
    head_sha: context.sha,
    per_page: 2,
  });
  if (data.total_count !== 1 || data.workflow_runs.length !== 1) return null;
  const [run] = data.workflow_runs;
  return queueRun(run, context) ? run : null;
}
// Evidence never chains through another reduction. Missing or ambiguous jobs rerun on main.
export async function mainEvidence({ github, context }) {
  if (!mainPush(context)) return '';
  const run = await findRun(github, context);
  if (!run) return '';
  const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...context.repo,
    run_id: run.id,
    attempt_number: run.run_attempt,
    per_page: 100,
  });
  if (![...required].every((name) => passedOnce(jobs, run, name))) return '';
  return String(run.id) + ':' + run.run_attempt;
}
export async function selectEvidence({ github, context, core }) {
  try {
    const evidence = await mainEvidence({ github, context });
    core.setOutput('evidence', evidence);
    core.info(
      evidence
        ? 'Full queue validation confirmed for main at run:attempt ' + evidence
        : 'Running all checks on main.'
    );
  } catch {
    core.warning('Queue evidence unavailable. Running all checks on main.');
  }
}
export async function confirmEvidence({ github, context, core }, expected) {
  const evidence = await mainEvidence({ github, context });
  if (!evidence || evidence !== expected)
    throw new Error('Queue evidence changed. Re-run the full main workflow.');
  core.setOutput('evidence', evidence);
}
