// Imported only by the protected controller. Never execute the candidate checkout.
import { execFileSync } from 'node:child_process';
import { sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
const inputs = [
  'queue-configuration.mjs',
  'review-admission-api.mjs',
  'review-admission-attestation.mjs',
  'review-admission-issuer.mjs',
  'blast-radius-admission.mjs',
  'blast-radius-runtime.mjs',
  'blast-radius-audit.mjs',
  'blast-radius-controller.mjs',
  'blast-radius-dependencies.mjs',
  'blast-radius-effects.mjs',
  'blast-radius-template.mjs',
  'blast-radius-policy.json',
  'blast-radius-policy.mjs',
  'review-admission-coderabbit.mjs',
  'review-admission-dependencies.mjs',
  'review-admission-policy.mjs',
  'review-admission-lock.mjs',
  'review-admission-version.mjs',
];
const loaded = inputs.map((name) => [name, readFileSync(new URL(name, import.meta.url))]);
const git = (...args) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'] });
export function basePolicyMatches(base) {
  return loaded.every(([name, bytes]) => git('show', base + ':scripts/ci/' + name).equals(bytes));
}
export function validationTarget(pr, group) {
  const base = pr.base.sha;
  if (!group) return { phase: 'pre-enqueue', base, target: pr.head.sha };
  if (!singleEntry(group, pr)) throw new Error('Unverified queue membership or base');
  const tree = git('merge-tree', '--write-tree', base, pr.head.sha).toString().trim();
  if (
    tree !==
    git('rev-parse', group.head_sha + '^{tree}')
      .toString()
      .trim()
  )
    throw new Error('Unexpected integration tree');
  return { phase: 'merge-group', base, target: group.head_sha };
}
function singleEntry(group, pr) {
  return [
    group.base_ref === 'refs/heads/main',
    group.base_sha === pr.base.sha,
    /^[a-f0-9]{40}$/.test(group.head_sha),
    gitParents(group.head_sha, pr.base.sha),
  ].every(Boolean);
}
function gitParents(sha, base) {
  if (!/^[a-f0-9]{40}$/.test(sha)) return false;
  return git('show', '-s', '--format=%P', sha).toString().trim() === base;
}
function issue(data, key) {
  const payload = JSON.stringify(data);
  return { payload, signature: sign(null, Buffer.from(payload), key).toString('base64') };
}
// The protected orchestrator supplies its own immutable job lookup, never PR/session text.
export async function issueSessionReceipts(scope, lookup, key) {
  const jobs = await lookup(scope);
  if (!validJobs(jobs, scope)) throw new Error('Distinct completed controller jobs required');
  const { author, review } = jobs;
  return {
    author: issue(
      {
        ...scope,
        kind: 'author-session',
        actorId: author.actorId,
        session: author.session,
        principal: author.principal,
      },
      key
    ),
    agent: issue(
      {
        ...scope,
        kind: 'independent-review',
        authorSession: author.session,
        reviewerSession: review.session,
        reviewerPrincipal: review.principal,
        verdict: 'clean',
      },
      key
    ),
  };
}
function validJobs({ author, review }, scope) {
  return [
    boundJob(author, scope),
    boundJob(review, scope),
    author.role === 'author',
    review.role === 'review',
    review.verdict === 'clean',
    author.session !== review.session,
    author.principal !== review.principal,
  ].every(Boolean);
}
function boundJob(job, scope) {
  return [
    job.state === 'completed',
    identity(job.session),
    identity(job.principal),
    ...['repositoryId', 'prNumber', 'head', 'context', 'fingerprint'].map(
      (k) => job[k] === scope[k]
    ),
  ].every(Boolean);
}
function identity(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(value);
}
export async function issueNativeReceipt(scope, github, reviewId, key) {
  const { data: review } = await github.rest.pulls.getReview({
    owner: 'tarkovtracker-org',
    repo: 'TarkovTracker',
    pull_number: scope.prNumber,
    review_id: reviewId,
  });
  if (review.id !== reviewId) throw new Error('Wrong native review');
  if (review.commit_id !== scope.head || review.state !== 'APPROVED')
    throw new Error('Current approval required');
  return issue(
    { ...scope, kind: 'native-review', reviewId: review.id, reviewerId: review.user.id },
    key
  );
}
