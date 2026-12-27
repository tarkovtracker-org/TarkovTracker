import { CI_WORKFLOW_PATH } from './profile.mjs';
const CODEQL_KEY = `${CI_WORKFLOW_PATH}:codeql`;
const RECIPE = [CI_WORKFLOW_PATH, '.github/workflows/security.yml'];
const SHA = /^[0-9a-f]{40}$/;
function successfulItem(items, name) {
  const matches = items.filter((item) => item.name === name);
  return matches.length === 1 && matches[0].conclusion === 'success' ? matches[0] : undefined;
}
export function sourceCodeqlStep(jobs) {
  const job = successfulItem(jobs, 'Security / CodeQL');
  return successfulItem(job?.steps ?? [], 'Perform CodeQL Analysis');
}
function analysisInWindow(analysis, step) {
  const created = Date.parse(analysis.created_at);
  return [Date.parse(step.started_at) <= created, created <= Date.parse(step.completed_at)].every(
    Boolean
  );
}
function sourceAnalysis(analysis, ref, step) {
  return [
    analysis.ref === ref,
    analysis.tool?.name === 'CodeQL',
    analysis.analysis_key === CODEQL_KEY,
    analysis.category === CODEQL_KEY,
    analysisInWindow(analysis, step),
  ].every(Boolean);
}
function completedAnalysis(analysis) {
  return [
    analysis.error === '',
    analysis.warning === '',
    Number.isSafeInteger(analysis.rules_count),
    analysis.rules_count > 0,
    SHA.test(analysis.commit_sha),
  ].every(Boolean);
}
async function matchingAnalysis(github, repo, result) {
  const ref = `refs/pull/${result.pullRequest}/merge`;
  const { data } = await github.rest.codeScanning.listRecentAnalyses({
    ...repo,
    ref,
    tool_name: 'CodeQL',
  });
  const matches = data.filter((item) => sourceAnalysis(item, ref, result.codeqlStep));
  return matches.length === 1 && completedAnalysis(matches[0]) ? matches[0] : undefined;
}
async function matchesAnalyzedCommit(github, repo, analysis, result) {
  const { data } = await github.rest.git.getCommit({ ...repo, commit_sha: analysis.commit_sha });
  const [base, head] = data.parents.map(({ sha }) => sha);
  return [
    data.tree.sha === result.treeSha,
    data.parents.length === 2,
    base === result.baseSha,
    head === result.headSha,
  ].every(Boolean);
}
/** GitHub recorded an analysis of the exact PR test merge this source CI attempt checked out, and
 * that commit has the queue tree, base and PR head. */
export async function analyzedQueueTree(github, repo, result) {
  if (!result.codeqlStep) return false;
  const analysis = await matchingAnalysis(github, repo, result);
  return Boolean(analysis) && matchesAnalyzedCommit(github, repo, analysis, result);
}
async function workflowBlobSha(github, repo, path, ref) {
  const { data } = await github.rest.repos.getContent({ ...repo, path, ref });
  return data.type === 'file' && SHA.test(data.sha) ? data.sha : null;
}
async function sameWorkflow(github, repo, path, baseSha, queueSha) {
  const [base, queue] = await Promise.all(
    [baseSha, queueSha].map((ref) => workflowBlobSha(github, repo, path, ref))
  );
  return base !== null && base === queue;
}
export async function hasReusableCodeql(github, repo, result, queueSha) {
  if (!(await analyzedQueueTree(github, repo, result))) return false;
  // Changes to the scan recipe must exercise it on the queue even when the source tree matches.
  const recipe = await Promise.all(
    RECIPE.map((path) => sameWorkflow(github, repo, path, result.baseSha, queueSha))
  );
  return recipe.every(Boolean);
}
