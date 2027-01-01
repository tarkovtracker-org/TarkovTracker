// Trusted controller adapter for the inactive proposal. The live publisher never imports this.
import { basePolicyMatches, validationTarget } from './blast-radius-controller.mjs';
import { queueIdentity } from './review-admission-api.mjs';
import { verify } from 'node:crypto';
import { assessRisk, candidateDecision } from './blast-radius-policy.mjs';
import { readRiskScope } from './blast-radius-audit.mjs';
import { verifyDevDependabot } from './blast-radius-dependencies.mjs';
const repository = { owner: 'tarkovtracker-org', repo: 'TarkovTracker', id: 1098874862 };
const oid = /^[0-9a-f]{40}$/;
const admissionLabels = ['risk:tier-0', 'risk:tier-1', 'risk:tier-2'];
const noAdmission = (reason) => ({
  tier: 2,
  intrinsicTier: 2,
  label: 'risk:tier-2',
  eligible: false,
  reason,
});
export function signedReceipt(envelope, key, kind) {
  if (!envelope || !key) return null;
  try {
    return verifiedRecord(envelope, key, kind);
  } catch {
    return null;
  }
}
function verifiedRecord({ payload, signature }, key, kind) {
  if (!validEnvelope(payload, signature)) return null;
  if (!verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64'))) return null;
  const record = JSON.parse(payload);
  return record.kind === kind ? record : null;
}
function validEnvelope(payload, signature) {
  return (
    typeof payload === 'string' &&
    Buffer.byteLength(payload) <= 16_384 &&
    /^[A-Za-z0-9+/]{86}==$/.test(signature)
  );
}
function exactScope(record = {}, scope) {
  return [
    record.repositoryId === repository.id,
    record.prNumber === scope.number,
    record.context === scope.context,
    record.fingerprint === scope.fingerprint,
  ].every(Boolean);
}
function livePull({ state, draft, base = {}, head = {}, user = {} }) {
  return [
    state === 'open',
    draft === false,
    base.repo?.id === repository.id,
    base.ref === 'main',
    oid.test(base.sha),
    oid.test(head.sha),
    Number.isSafeInteger(user.id),
  ].every(Boolean);
}
function validAuthor(author, scope) {
  if (!author) return false;
  return (
    exactScope(author, scope) && author.head === scope.head && author.actorId === scope.authorId
  );
}
function sessionEvidence(receipts, key, scope) {
  const author = signedReceipt(receipts.author, key, 'author-session');
  if (!validAuthor(author, scope)) return {};
  const agent = signedReceipt(receipts.agent, key, 'independent-review');
  if (!agent) return { author };
  return { author, agent: { ...agent, trustedIssuer: true } };
}
function latestOwnerReview(reviews, id) {
  return reviews
    .filter(
      (review) =>
        review.user?.id === id &&
        ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)
    )
    .sort((a, b) => b.id - a.id)[0];
}
function currentApproval(receipt, review, scope) {
  return [
    exactScope(receipt, scope),
    review.id === receipt.reviewId,
    review.commit_id === receipt.head,
    review.state === 'APPROVED',
    review.user?.type === 'User',
    review.user?.id !== scope.authorId,
  ].every(Boolean);
}
function ownerEvidence(receipts, nativeKey, reviews, scope) {
  const receipt = signedReceipt(receipts.native, nativeKey, 'native-review');
  if (!receipt) return undefined;
  const review = latestOwnerReview(reviews, receipt.reviewerId);
  if (!review || !currentApproval(receipt, review, scope)) return undefined;
  // The native approval must remain active. A previous head is usable only with the same verified
  // diff and risk context in the protected review-event receipt. No approval is recreated.
  return {
    ...receipt,
    head: scope.head,
    state: review.state,
    current: true,
    author: review.user.login,
    reviewerId: review.user.id,
  };
}
async function githubReviews(github, params) {
  return github.paginate(github.rest.pulls.listReviews, { ...params, per_page: 100 });
}
function decisionInput(pr, scope, evidence, checks = {}) {
  const author = evidence.author ?? {};
  return {
    pr: {
      number: pr.number,
      repositoryId: repository.id,
      head: pr.head.sha,
      authorId: pr.user.id,
      sameRepository: pr.head.repo?.id === repository.id,
      authorSession: author.session,
      authorPrincipal: author.principal,
    },
    context: scope.context,
    fingerprint: scope.fingerprint,
    evidence: {
      agentAvailable: evidence.agentAvailable,
      agentReview: evidence.agent,
      nativeReview: evidence.native,
    },
    checks,
  };
}
function sameRevision(before, after) {
  return (
    livePull(after) && before.head.sha === after.head.sha && before.base.sha === after.base.sha
  );
}
async function dependencyProof(github, pr, changes, verifiers) {
  const names = changes
    .map((file) => file.path)
    .sort()
    .join(',');
  if (names !== 'package.json,pnpm-lock.yaml') return null;
  const params = { owner: repository.owner, repo: repository.repo, pull_number: pr.number };
  const files = await github.paginate(github.rest.pulls.listFiles, { ...params, per_page: 100 });
  return verifyDevDependabot({
    github,
    pr,
    files,
    changes,
    verifySupplyChain: verifiers.supplyChain,
  });
}
function verifiedChecks(proof, scope, reviews) {
  if (!isCurrentProof(proof, scope) || !targetProof(proof, scope)) return {};
  return {
    ...proof,
    findingsResolved: proof.findingsResolved === true && !openObjections(reviews),
  };
}
function targetProof(proof, scope) {
  return [
    proof.base === scope.base,
    proof.phase === scope.phase,
    proof.target === scope.target,
    scope.phase === 'pre-enqueue' ? proof.queueReady === true : proof.queue === true,
  ].every(Boolean);
}
function isCurrentProof(proof, scope) {
  return Boolean(proof && exactScope(proof, scope) && proof.head === scope.head);
}
function openObjections(reviews) {
  const latest = new Map();
  const ordered = reviews.toSorted((a, b) => a.id - b.id);
  for (const review of ordered) {
    if (['APPROVED', 'DISMISSED', 'CHANGES_REQUESTED'].includes(review.state))
      latest.set(review.user?.id, review.state);
  }
  return [...latest.values()].includes('CHANGES_REQUESTED');
}
/** Run with a base-installed SDK, parsers, keys and trusted check verifiers. Never pass PR JSON as evidence. */
export async function shadowAdmission({
  github,
  number,
  keys = {},
  receipts = {},
  verifiers = {},
}) {
  const params = { owner: repository.owner, repo: repository.repo, pull_number: number };
  try {
    return await readAdmission(github, params, keys, receipts, verifiers);
  } catch {
    return noAdmission('trusted admission evidence unavailable');
  }
}
function expectedPull(pr, params) {
  return livePull(pr) && pr.number === params.pull_number;
}
async function readAdmission(github, params, keys, receipts, verifiers) {
  const { data: pr } = await github.rest.pulls.get(params);
  if (!expectedPull(pr, params))
    return noAdmission('PR must be open and ready on the trusted base');
  if (!basePolicyMatches(pr.base.sha)) return noAdmission('Policy differs from trusted base');
  const group = await queueEvent(pr, verifiers);
  const target = validationTarget(pr, group);
  const snapshot = readRiskScope(pr.base.sha, pr.head.sha);
  const scope = {
    ...snapshot,
    ...target,
    number: pr.number,
    head: pr.head.sha,
    authorId: pr.user.id,
  };
  const evaluation = await reviewState(github, params, pr, scope, keys, receipts, verifiers);
  return finalDecision(github, params, pr, evaluation, target, group);
}
async function queueEvent(pr, verifiers) {
  if (!verifiers.mergeGroup) return null;
  const group = await verifiers.mergeGroup(pr);
  if (!group) throw new Error('Missing queue event');
  return structuredClone(group);
}
async function finalDecision(github, params, pr, evaluation, target, group) {
  const { data: latest } = await github.rest.pulls.get(params);
  if (!sameRevision(pr, latest)) return noAdmission('PR revision changed during admission');
  if (group)
    await queueIdentity(github, { owner: repository.owner, repo: repository.repo }, group, latest);
  const finalReviews = await githubReviews(github, params);
  if (evaluation.snapshot !== JSON.stringify(finalReviews))
    return noAdmission('Review state changed during admission');
  return { ...evaluation.decision, ...target, head: pr.head.sha };
}
async function reviewState(github, params, pr, scope, keys, receipts, verifiers) {
  const [reviews, dependencies, proof] = await Promise.all([
    githubReviews(github, params),
    dependencyProof(github, pr, scope.files, verifiers),
    verifiers.checks?.({ ...scope, repositoryId: repository.id, prNumber: scope.number }),
  ]);
  const checks = verifiedChecks(proof, scope, reviews);
  const evidence = {
    agentAvailable: Boolean(keys.sessions),
    ...sessionEvidence(receipts, keys.sessions, scope),
    native: ownerEvidence(receipts, keys.native, reviews, scope),
  };
  return {
    snapshot: JSON.stringify(reviews),
    decision: candidateDecision({
      ...decisionInput(pr, scope, evidence, checks),
      risk: assessRisk(scope.files, dependencies),
    }),
  };
}
/** The label and reason are informational. Publishing is separate from eligibility and disabled here. */
export function tierObservation(decision, labels = []) {
  return {
    add: decision.label,
    remove: labels.filter((label) => admissionLabels.includes(label) && label !== decision.label),
    reason: decision.reason,
  };
}
