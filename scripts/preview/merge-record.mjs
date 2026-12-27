import { getPull, getRun, isCiRun } from './github-api.mjs';
import { PRODUCTION_BRANCH } from './profile.mjs';
// The name is the entire record. Never download files from a matching candidate artifact.
function recordName(run, pull, sha) {
  return `preview-merge-${run.id}-${run.run_attempt}-${pull.number}-${sha}`;
}
function localPrRun(run, repository) {
  return [
    isCiRun(run),
    run.event === 'pull_request',
    run.head_repository?.full_name === repository,
    Number.isSafeInteger(run.run_attempt),
  ].every(Boolean);
}
function matchesRun(pull, run, repository) {
  return [
    pull.state === 'open',
    pull.base.ref === PRODUCTION_BRANCH,
    pull.head.repo?.full_name === repository,
    pull.head.sha === run.head_sha,
    /^[a-f0-9]{40}$/.test(pull.merge_commit_sha),
  ].every(Boolean);
}
function localPullNumber(run, repository) {
  if (!localPrRun(run, repository)) return null;
  return run.pull_requests?.[0]?.number;
}
// Observe GitHub's own merge ref while CI runs, including while the PR is a draft.
// Recording a ref grants no permission to deploy or to select a smoke-test revision.
export async function mergeRecordName(github, context) {
  const run = context.payload.workflow_run;
  const repository = context.payload.repository.full_name;
  const number = localPullNumber(run, repository);
  if (!number) return null;
  const pull = await getPull(github, context.repo, number);
  return matchesRun(pull, run, repository) ? recordName(run, pull, pull.merge_commit_sha) : null;
}
function trustedRecorder(run, repository) {
  return [
    run.path === '.github/workflows/preview-state.yml',
    run.event === 'workflow_run',
    run.head_branch === PRODUCTION_BRANCH,
    run.head_repository?.full_name === repository,
    run.repository?.full_name === repository,
    run.status === 'completed',
    run.conclusion === 'success',
  ].every(Boolean);
}
function activeRecord(item, name) {
  return item.name === name && !item.expired && Boolean(item.workflow_run?.id);
}
export async function recordedMerge(github, context, run, pull, sha) {
  const name = recordName(run, pull, sha);
  const { data } = await github.rest.actions.listArtifactsForRepo({ ...context.repo, name });
  for (const item of data.artifacts) {
    if (!activeRecord(item, name)) continue;
    const source = await getRun(github, context.repo, item.workflow_run.id);
    if (trustedRecorder(source, `${context.repo.owner}/${context.repo.repo}`)) return true;
  }
  return false;
}
