import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { promotionBranch } from '../release/release-promotion.mjs';
import { approvalCommandPrefix, currentAdminAttestation } from './review-admission-attestation.mjs';
import {
  activeQueueGroup,
  allPages,
  queuedRefs,
  queueIdentity,
  requirePrIdentity,
  reviewThreads,
  trustedActors,
} from './review-admission-api.mjs';
import { readAdmissionArchive } from './review-admission-binding.mjs';
import {
  codeRabbitCommentEvent,
  codexCommentEvent,
  readCodeRabbitComments,
} from './review-admission-coderabbit.mjs';
import { crowdinEligibility } from './review-admission-crowdin.mjs';
import { dependencyEligibility } from './review-admission-dependencies.mjs';
import { unlinkedReviewTarget } from './review-admission-fork-review.mjs';
import { requireQueueIssuer, requireReceiptIssuer } from './review-admission-issuer.mjs';
import { linkedReviewTarget, unlinkedReview } from './review-admission-merged-review.mjs';
import {
  admissionDecision,
  AdmissionHeld,
  CONTEXT,
  requireEvidence,
  SHA,
} from './review-admission-policy.mjs';
import { releaseAssetsEligibility, requireReleaseSource } from './review-admission-release.mjs';
const QUEUE_SUITE_BRANCH = /^gh-readonly-queue\/main\/pr-[1-9]\d*-[a-f0-9]{40}$/;
async function evidence(github, repo, pr) {
  const files = await allPages(github, github.rest.pulls.listFiles, {
    ...repo,
    pull_number: pr.number,
  });
  requireEvidence(files.length === pr.changed_files, 'Changed file list was truncated.');
  requireEvidence(
    new Set(files.map((file) => file.filename)).size === files.length,
    'Changed files contain duplicate records.'
  );
  // Read independent live evidence together on every pass, including after receipt upload.
  const [reviews, listedComments, checks, threads] = await Promise.all([
    allPages(github, github.rest.pulls.listReviews, { ...repo, pull_number: pr.number }),
    allPages(github, github.rest.issues.listComments, { ...repo, issue_number: pr.number }),
    allPages(github, github.rest.checks.listForRef, {
      ...repo,
      ref: pr.head.sha,
      filter: 'latest',
    }),
    reviewThreads(github, repo, pr.number),
  ]);
  const comments = await readCodeRabbitComments(github, listedComments);
  const trusted = await trustedActors(github, repo, reviews, comments, pr);
  const crowdinSafe = await crowdinEligibility(github, pr, files);
  const dependencySafe = await dependencyEligibility(github, pr, files);
  const releaseSafe = await releaseAssetsEligibility(github, pr, files);
  const adminAttestation = await currentAdminAttestation(
    github,
    repo,
    listedComments,
    pr.head.sha
  ).catch(() => null);
  return {
    pr,
    files,
    reviews,
    comments,
    checks,
    threads,
    trusted,
    crowdinSafe,
    dependencySafe,
    releaseSafe,
    adminAttestation,
  };
}
function receipt(context, pr, statusSha, decision, source, issuer) {
  return {
    schema: 1,
    issuer,
    repository: `${context.repo.owner}/${context.repo.repo}`,
    number: pr.number,
    headSha: pr.head.sha,
    baseSha: pr.base.sha,
    statusSha,
    ...decision,
    runId: Number(context.runId),
    runAttempt: Number(process.env.GITHUB_RUN_ATTEMPT),
    workflowSourceSha: source,
  };
}
async function unchangedPr(github, repo, pr) {
  const { data: current } = await github.rest.pulls.get({ ...repo, pull_number: pr.number });
  requireEvidence(current.head.sha === pr.head.sha, 'PR head changed during review admission.');
  requireEvidence(current.base.sha === pr.base.sha, 'PR base changed during review admission.');
  requireEvidence(current.state === 'open' && !current.draft, 'PR is no longer ready.');
}
async function status(github, context, sha, state, description) {
  requireEvidence(SHA.test(sha), 'Cannot publish without an exact SHA.');
  await github.rest.repos.createCommitStatus({
    ...context.repo,
    sha,
    state,
    context: CONTEXT,
    description: description.slice(0, 140),
    target_url: `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`,
  });
}
export async function evaluateAdmission({ github, context, number, group, source }) {
  const { data: pr } = await github.rest.pulls.get({ ...context.repo, pull_number: number });
  requirePrIdentity(pr, context.repo);
  const statusSha = group?.head_sha ?? pr.head.sha;
  await status(
    github,
    context,
    statusSha,
    'pending',
    'Checking exact-head review policy and sensitive approval.'
  );
  try {
    return await checkedAdmission({ github, context, pr, group, source, statusSha });
  } catch (error) {
    await status(github, context, statusSha, 'failure', error.message);
    throw error;
  }
}
async function initialQueueProof(github, repo, group, pr) {
  if (!group) return;
  requireQueueIssuer(github);
  await queueIdentity(github, repo, group, pr);
}
async function checkedAdmission({ github, context, pr, group, source, statusSha }) {
  await initialQueueProof(github, context.repo, group, pr);
  const initial = await evidence(github, context.repo, pr);
  if (group) await requireReleaseSource(github, context.repo, pr, group, initial.files);
  admissionDecision(initial);
  await unchangedPr(github, context.repo, pr);
  if (group) await queueIdentity(github, context.repo, group, pr);
  // Re-read live findings/permissions immediately before publishing, after queue identity proof.
  const decision = admissionDecision(await evidence(github, context.repo, pr));
  await unchangedPr(github, context.repo, pr);
  const result = receipt(context, pr, statusSha, decision, source, github.reviewAdmissionIssuer);
  await mkdir('review-admission-evidence', { recursive: true });
  await writeFile(
    `review-admission-evidence/${statusSha}.json`,
    `${JSON.stringify(result, null, 2)}\n`
  );
  return result;
}
async function uploadedReceipt(github, context, sha, wait) {
  async function listMatches() {
    const artifacts = await allPages(github, github.rest.actions.listWorkflowRunArtifacts, {
      ...context.repo,
      run_id: Number(context.runId),
    });
    return artifacts.filter((artifact) => artifact.name === `review-admission-${sha}`);
  }
  let matches = await listMatches();
  // A successful upload can take time to appear in the artifact listing.
  for (const retryDelay of [1000, 2000, 4000, 8000]) {
    if (matches.length > 0) break;
    await wait(retryDelay);
    matches = await listMatches();
  }
  requireEvidence(matches.length === 1, 'Uploaded admission receipt is missing or ambiguous.');
  requireEvidence(!matches[0].expired, 'Uploaded admission receipt expired.');
  const result = JSON.parse(await readFile(`review-admission-evidence/${sha}.json`, 'utf8'));
  requireEvidence(result.statusSha === sha, 'Uploaded receipt status revision mismatch.');
  return result;
}
async function currentReceiptDecision(github, context, result) {
  requireReceiptIssuer(result);
  const { data: pr } = await github.rest.pulls.get({ ...context.repo, pull_number: result.number });
  requirePrIdentity(pr, context.repo);
  requireEvidence(pr.head.sha === result.headSha, 'PR head changed after evidence upload.');
  requireEvidence(pr.base.sha === result.baseSha, 'PR base changed after evidence upload.');
  const selected = await targets(github, context);
  requireEvidence(
    selected.length === 1 && selected[0].number === pr.number,
    'Admission publication target changed.'
  );
  const group = await publicationGroup(github, context, pr, result);
  if (group) await queueIdentity(github, context.repo, group, pr);
  const live = await evidence(github, context.repo, pr);
  if (group) await requireReleaseSource(github, context.repo, pr, group, live.files);
  const decision = admissionDecision(live);
  await publicationRevision(github, context, pr, group);
  return { decision, pr };
}
async function publicationGroup(github, context, pr, result) {
  if (result.statusSha === pr.head.sha) return null;
  requireQueueIssuer(github);
  const refs = await queuedRefs(github, context.repo, pr.number);
  const group = await activeQueueGroup(github, context.repo, pr, refs);
  requireEvidence(
    group?.head_sha === result.statusSha,
    'Current queue group changed after evidence upload.'
  );
  return group;
}
async function publicationRevision(github, context, pr, group) {
  await unchangedPr(github, context.repo, pr);
  if (group) await queueIdentity(github, context.repo, group, pr);
}
function requireSameDecision(result, decision) {
  const stored = {
    approved: result.approved,
    risk: result.risk,
    review: result.review,
    sensitiveApprovalId: result.sensitiveApprovalId,
  };
  requireEvidence(
    isDeepStrictEqual(stored, decision),
    'Review decision changed after evidence upload; recheck admission.'
  );
}
const EXEMPTION_SUMMARIES = {
  'ordinary-policy': 'No sensitive area changed; required CI checks gate this change.',
  'crowdin-policy': 'Verified Crowdin translation policy exemption; low risk admission approved.',
  'release-policy': 'Verified generated release assets exemption; low risk admission approved.',
};
function admissionSummary(decision) {
  return (
    EXEMPTION_SUMMARIES[decision.review.provider] ??
    `Verified ${decision.review.provider} review; ${decision.risk} risk admission approved.`
  );
}
export async function publishReviewAdmission({ github, context, sha, wait = delay }) {
  requireEvidence(SHA.test(sha), 'Publication requires exact admission SHA.');
  try {
    const result = await uploadedReceipt(github, context, sha, wait);
    const { decision, pr } = await currentReceiptDecision(github, context, result);
    requireSameDecision(result, decision);
    await status(github, context, sha, 'success', admissionSummary(decision));
    return pr;
  } catch (error) {
    await status(github, context, sha, 'failure', error.message);
    throw error;
  }
}
function directNumber(payload) {
  return [
    payload.pull_request?.number,
    payload.issue?.number,
    Number(payload.inputs?.pull_request),
  ].find(Boolean);
}
function queueRun(payload) {
  const run = payload.workflow_run;
  if (run?.event !== 'merge_group') return null;
  return { head_ref: `refs/heads/${run.head_branch}`, head_sha: run.head_sha };
}
async function groupForRun(github, repo, run) {
  const { data: commit } = await github.rest.git.getCommit({ ...repo, commit_sha: run.head_sha });
  return { ...run, base_ref: 'refs/heads/main', base_sha: commit.parents?.[0]?.sha };
}
async function targets(github, context, signal) {
  const queued = queueRun(context.payload);
  if (queued) return queueTarget(github, context.repo, queued);
  const direct = directNumber(context.payload);
  if (direct) return [{ number: direct }];
  if (context.eventName !== 'workflow_run') return [];
  return signalTargets(github, context, signal);
}
async function signalTargets(github, context, signal) {
  const run = signal ?? (await validatedSignalRun(github, context));
  if (run.event === 'check_suite') return suiteTargets(github, context.repo, run);
  if (unlinkedReview(run)) return [await unlinkedReviewTarget(github, context, run)];
  const [target] = linkedPullTarget(run.pull_requests, context.repo);
  return [await linkedReviewTarget(github, context, run, target)];
}
function linkedPullTarget(pulls, repo) {
  requireEvidence(
    Array.isArray(pulls) && pulls.length === 1,
    'Signal PR identity is missing or ambiguous.'
  );
  const pr = pulls[0];
  const repositoryUrl = `https://api.github.com/repos/${repo.owner}/${repo.repo}`;
  requireEvidence(
    [
      Number.isSafeInteger(pr.number),
      pr.number > 0,
      pr.url === `${repositoryUrl}/pulls/${pr.number}`,
      pr.base?.ref === 'main',
      pr.base?.repo?.url === repositoryUrl,
    ].every(Boolean),
    'Signal PR repository identity mismatch.'
  );
  return [{ number: pr.number }];
}
async function signalLocator(github, repo, run) {
  const artifacts = await allPages(github, github.rest.actions.listWorkflowRunArtifacts, {
    ...repo,
    run_id: run.id,
  });
  const matches = artifacts.filter(
    (item) => item.name === `review-admission-signal-${run.run_attempt}`
  );
  requireEvidence(matches.length === 1, 'Signal locator is missing or ambiguous.');
  const artifact = matches[0];
  requireEvidence(
    !artifact.expired && artifact.size_in_bytes <= 100000,
    'Signal locator expired or oversized.'
  );
  const { data } = await github.rest.actions.downloadArtifact({
    ...repo,
    artifact_id: artifact.id,
    archive_format: 'zip',
  });
  // Candidate artifacts are only locators. Authority comes from the suite API
  // and the fresh PR/review/queue checks, never from fields in this document.
  const locator = await readAdmissionArchive(Buffer.from(data), 'signal');
  requireEvidence(
    Number.isSafeInteger(locator.suiteId) && locator.suiteId > 0,
    'Invalid provider suite locator.'
  );
  return locator;
}
async function suiteTargets(github, repo, run) {
  requireEvidence(run.head_branch === 'main', 'Provider suite signal must run on main.');
  const locator = await signalLocator(github, repo, run);
  const { data: suite } = await github.rest.checks.getSuite({
    ...repo,
    check_suite_id: locator.suiteId,
  });
  requireProviderSuite(suite, repo, locator.suiteId);
  if (queueCommitSuite(suite)) return null;
  if (suite.pull_requests?.length) return linkedPullTarget(suite.pull_requests, repo);
  const pulls = await allPages(github, github.rest.pulls.list, {
    ...repo,
    state: 'open',
    base: 'main',
  });
  const matches = pulls.filter((pr) => pr.head.sha === suite.head_sha);
  return linkedPullTarget(matches, repo);
}
// Providers also check GitHub's temporary queue commits. Those suites are not review evidence
// (admission binds the member PR head) and the group's own merge_group signal already drives
// queue admission, so an authenticated provider suite on a queue ref selects no target.
function queueCommitSuite(suite) {
  return QUEUE_SUITE_BRANCH.test(suite.head_branch ?? '') && !suite.pull_requests?.length;
}
function requireProviderSuite(suite, repo, id) {
  requireEvidence(
    [
      suite.id === id,
      suite.url === `https://api.github.com/repos/${repo.owner}/${repo.repo}/check-suites/${id}`,
      [347564, 1082092].includes(suite.app?.id),
      suite.status === 'completed',
      SHA.test(suite.head_sha),
    ].every(Boolean),
    'Signal provider suite identity mismatch.'
  );
}
async function queueTarget(github, repo, queued) {
  const match = /^refs\/heads\/gh-readonly-queue\/main\/pr-(\d+)-[a-f0-9]+$/.exec(queued.head_ref);
  requireEvidence(Boolean(match), 'Queue ref cannot be mapped to one PR.');
  return [{ number: Number(match[1]), group: await groupForRun(github, repo, queued) }];
}
function signalRunIdentity(run, context) {
  requireEvidence(
    run.path === '.github/workflows/review-admission-signal.yml',
    'Admission signal workflow path mismatch.'
  );
  requireEvidence(
    run.repository.full_name === `${context.repo.owner}/${context.repo.repo}`,
    'Admission signal repository mismatch.'
  );
  requireEvidence(
    ['pull_request_review', 'pull_request_review_comment', 'merge_group', 'check_suite'].includes(
      run.event
    ),
    'Admission signal event is unsupported.'
  );
}
async function validatedSignalRun(github, context) {
  const event = context.payload.workflow_run;
  const { data: run } = await github.rest.actions.getWorkflowRunAttempt({
    ...context.repo,
    run_id: event.id,
    attempt_number: event.run_attempt,
  });
  signalRunIdentity(run, context);
  requireEvidence(
    [
      run.id === event.id,
      run.run_attempt === event.run_attempt,
      run.head_sha === event.head_sha,
      run.event === event.event,
      run.status === 'completed',
      run.conclusion === 'success',
    ].every(Boolean),
    'Admission signal run metadata changed or did not succeed.'
  );
  return run;
}
async function requireSignal(github, context) {
  if (context.eventName !== 'workflow_run') return;
  const run = await validatedSignalRun(github, context);
  const jobs = await allPages(github, github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...context.repo,
    run_id: run.id,
    attempt_number: run.run_attempt,
  });
  const signals = jobs.filter((job) => job.name === 'Admission signal');
  requireEvidence(signals.length === 1, 'Admission signal is missing or ambiguous.');
  const signal = signals[0];
  requireEvidence(
    [
      signal.status === 'completed',
      signal.conclusion === 'success',
      signal.head_sha === run.head_sha,
      signal.run_id === run.id,
      signal.run_attempt === run.run_attempt,
    ].every(Boolean),
    'Admission signal did not complete for this exact run attempt.'
  );
  return run;
}
async function scopeStatuses(github, context, shas, state, description) {
  for (const sha of shas) await status(github, context, sha, state, description);
}
// A queue ref can outlive its merge. Re-read the PR after discovery, before writing
// pending or failure to what may now be the production commit.
function completedMerge(current, refs, target) {
  const sha = current.merge_commit_sha;
  return [
    current.number === target.number,
    current.state === 'closed',
    current.merged === true,
    typeof current.merged_at === 'string',
    Number.isFinite(Date.parse(current.merged_at)),
    SHA.test(sha),
    refs.every((ref) => ref.object.sha === sha),
    !target.group || target.group.head_sha === sha,
  ].every(Boolean);
}
async function mergedDuringDiscovery(github, repo, pr, refs, target) {
  if (!refs.length) return false;
  const { data: current } = await github.rest.pulls.get({ ...repo, pull_number: target.number });
  requirePrIdentity(current, repo);
  requireEvidence(current.head.sha === pr.head.sha, 'PR head changed during queue discovery.');
  return completedMerge(current, refs, target);
}
async function reviewScope(github, context, target) {
  const { data: pr } = await github.rest.pulls.get({ ...context.repo, pull_number: target.number });
  requirePrIdentity(pr, context.repo);
  const refs = await queuedRefs(github, context.repo, pr.number);
  const shas = [...new Set([pr.head.sha, ...refs.map((ref) => ref.object.sha)])];
  if (completedMerge(pr, refs, target)) return null;
  let group;
  try {
    group = await activeQueueGroup(github, context.repo, pr, refs);
    if (await mergedDuringDiscovery(github, context.repo, pr, refs, target)) return null;
  } catch (error) {
    await scopeStatuses(github, context, shas, 'failure', error.message);
    throw error;
  }
  // An old merge-group signal has no authority to invalidate its replacement.
  // Discovery errors still revoke the known scope; a proven obsolete target does not.
  requireEventGroup(target.group, group);
  await scopeStatuses(
    github,
    context,
    shas,
    'pending',
    'Rechecking PR and queue review admission after evidence changes.'
  );
  return { number: pr.number, group, shas };
}
function requireEventGroup(eventGroup, current) {
  if (!eventGroup) return;
  requireEvidence(
    current?.head_sha === eventGroup.head_sha,
    'Requested queue group is no longer current.'
  );
}
async function evaluateScope(github, context, core, target, source) {
  const scope = await reviewScope(github, context, target);
  if (!scope)
    return core.notice(`Admission for merged PR #${target.number} is obsolete; no status changed.`);
  try {
    const head = await evaluateAdmission({ github, context, number: scope.number, source });
    core.setOutput('admission_sha', head.statusSha);
    if (scope.group) await evaluateQueuedScope(github, context, core, scope, source);
  } catch (error) {
    await scopeStatuses(github, context, scope.shas, 'failure', error.message);
    throw error;
  }
}
async function evaluateQueuedScope(github, context, core, scope, source) {
  const queued = await evaluateAdmission({
    github,
    context,
    number: scope.number,
    group: scope.group,
    source,
  });
  core.setOutput('queue_sha', queued.statusSha);
}
function approvalComment(payload) {
  return [payload.comment?.body, payload.changes?.body?.from].some(approvalCommandPrefix);
}
export function relevantComment(payload) {
  return [
    approvalComment(payload),
    codeRabbitCommentEvent(payload),
    codexCommentEvent(payload),
  ].some(Boolean);
}
function relevantPrComment(payload) {
  return Boolean(payload.issue?.pull_request) && relevantComment(payload);
}
async function signalPreflight(github, context) {
  if (context.payload.workflow_run.conclusion !== 'success') return { relevant: false };
  const signal = await requireSignal(github, context);
  const selected = await targets(github, context, signal);
  if (obsoleteSignalNotice(selected)) return { relevant: false };
  return { relevant: true, number: selected[0].number };
}
export async function admissionPreflight({ github, context }) {
  if (context.eventName === 'workflow_run') return signalPreflight(github, context);
  const relevant = context.eventName !== 'issue_comment' || relevantPrComment(context.payload);
  return { relevant, number: relevant ? directNumber(context.payload) : undefined };
}
export async function filterAdmission(input) {
  return (await admissionPreflight(input)).relevant;
}
function obsoleteSignalNotice(selected) {
  if (selected === null) {
    return 'Provider suite on a merge-queue commit is not review evidence; no status changed.';
  }
  if (selected.length === 1 && selected[0].obsoleteMergedReview) {
    return `Review signal for merged PR #${selected[0].number} is obsolete; no status changed.`;
  }
  return null;
}
function publicationClient(github, createPublisher) {
  return createPublisher ? createPublisher() : github;
}
export async function runReviewAdmission({ github, context, core, createPublisher }) {
  if (context.eventName === 'issue_comment' && !relevantComment(context.payload)) {
    core.notice('Unrelated issue comment does not affect review admission.');
    return;
  }
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  requireEvidence(SHA.test(source), 'Trusted checkout source is not immutable.');
  const signal = await requireSignal(github, context);
  const selected = await targets(github, context, signal);
  const obsolete = obsoleteSignalNotice(selected);
  if (obsolete) {
    core.notice(obsolete);
    return;
  }
  requireEvidence(selected.length === 1, 'No exact-head pull request could be identified.');
  // A relevant event may become obsolete while queued. Do not initialize the protected App
  // until fresh source/target checks have established actual publication work.
  const publisher = await publicationClient(github, createPublisher);
  await evaluateScope(publisher, context, core, selected[0], source);
}
// Workflow entry point. A policy hold (draft or closed PR, review missing, open findings, sensitive approval
// missing) has already failed every scope status, which is the actual gate, so the run ends green
// with a notice instead of producing a red run for every review event. Integrity, identity and
// API errors still fail the run. A hold after any receipt output was set stays a failure so later
// upload/publication steps cannot run.
export async function runReviewAdmissionStep({ github, context, core, createPublisher }) {
  const outputs = new Set();
  const tracked = Object.assign(Object.create(core), {
    setOutput(name, value) {
      outputs.add(name);
      core.setOutput(name, value);
    },
  });
  try {
    await runReviewAdmission({ github, context, core: tracked, createPublisher });
  } catch (error) {
    if (!(error instanceof AdmissionHeld) || receiptOutput(outputs)) throw error;
    core.notice(`Review admission held: ${error.message}`);
  }
}
function receiptOutput(outputs) {
  return outputs.has('admission_sha') || outputs.has('queue_sha');
}
export async function publishReviewScope({ github, context, head, queued }) {
  const shas = [head, queued].filter(Boolean);
  const published = [];
  try {
    for (const sha of shas) published.push(await publishReviewAdmission({ github, context, sha }));
    return requestPromotion(published[0], queued, context.repo);
  } catch (error) {
    await scopeStatuses(github, context, shas, 'failure', error.message);
    throw error;
  }
}
function requestPromotion(pr, queued, repo) {
  if (!pr || queued) return false;
  return Boolean(promotionBranch(pr, repo));
}
