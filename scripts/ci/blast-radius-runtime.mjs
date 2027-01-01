// Protected controller entry point. No workflow imports this until separately authorized.
import { addedLockArtifacts } from './review-admission-lock.mjs';
import { sign } from 'node:crypto';
import { shadowAdmission, signedReceipt, tierObservation } from './blast-radius-admission.mjs';
import { reviewThreads } from './review-admission-api.mjs';
import {
  issueSessionReceipts,
  issueNativeReceipt,
  basePolicyMatches,
} from './blast-radius-controller.mjs';
import { readRiskScope } from './blast-radius-audit.mjs';
const repo = { owner: 'tarkovtracker-org', repo: 'TarkovTracker' };
const repositoryId = 1098874862;
const positive = (value) => Number.isSafeInteger(value) && value > 0;
function bound(record, scope) {
  return [
    'repositoryId',
    'prNumber',
    'head',
    'base',
    'context',
    'fingerprint',
    'phase',
    'target',
  ].every((key) => record[key] === scope[key]);
}
function current(record, scope) {
  if (!record) return false;
  const now = Date.now();
  return [
    bound(record, scope),
    positive(record.runId),
    positive(record.attempt),
    positive(record.previewId),
    Number.isSafeInteger(record.expiresAt),
    Number.isSafeInteger(record.issuedAt),
    record.issuedAt <= now,
    record.expiresAt > now,
    record.expiresAt - record.issuedAt <= 600000,
  ].every(Boolean);
}
async function runMatches(github, proof) {
  const { data: run } = await github.rest.actions.getWorkflowRun({ ...repo, run_id: proof.runId });
  const latest = await github.rest.actions.listWorkflowRuns({
    ...repo,
    workflow_id: 'ci.yml',
    head_sha: proof.target,
    event: run.event,
    per_page: 1,
  });
  return [
    latest.data.workflow_runs[0]?.id === run.id,
    run.repository?.id === repositoryId,
    run.id === proof.runId,
    run.run_attempt === proof.attempt,
    run.path === '.github/workflows/ci.yml',
    run.event === (proof.phase === 'merge-group' ? 'merge_group' : 'pull_request'),
    run.head_sha === proof.target,
    run.status === 'completed',
    run.conclusion === 'success',
  ].every(Boolean);
}
async function previewMatches(github, proof) {
  const statuses = await github.paginate(github.rest.repos.listCommitStatusesForRef, {
    ...repo,
    ref: proof.head,
    per_page: 100,
  });
  const preview = statuses
    .filter((s) => s.context === 'Preview Result')
    .toSorted((a, b) => b.id - a.id)[0];
  return preview?.id === proof.previewId && preview.state === 'success';
}
async function jobMatches(github, proof) {
  const jobs = await github.paginate(github.rest.actions.listJobsForWorkflowRunAttempt, {
    ...repo,
    run_id: proof.runId,
    attempt_number: proof.attempt,
    per_page: 100,
  });
  const matches = jobs.filter((job) => job.name === 'CI Result');
  if (matches.length !== 1) return false;
  const [job] = matches;
  return [
    job.run_id === proof.runId,
    job.head_sha === proof.target,
    job.status === 'completed',
    job.conclusion === 'success',
  ].every(Boolean);
}
async function liveChecks(github, proof, scope) {
  if (!current(proof, scope)) return false;
  const results = await Promise.all([
    runMatches(github, proof),
    previewMatches(github, proof),
    jobMatches(github, proof),
  ]);
  return results.every(Boolean);
}
function supplyEvidence(supply, proof) {
  if (!supply || !proof) return null;
  return [
    bound(supply, proof),
    supply.runId === proof.runId,
    supply.attempt === proof.attempt,
    supply.previewId === proof.previewId,
    current(supply, proof),
  ].every(Boolean)
    ? supply
    : null;
}
function routes(event, github, proof, supply) {
  const verifiers = {
    checks: async (scope) => ((await liveChecks(github, proof, scope)) ? proof : null),
    supplyChain: async () => supplyEvidence(supply, proof),
  };
  if (event.phase === 'merge-group') verifiers.mergeGroup = async () => event.group;
  return verifiers;
}
function matchesEvent(event, decision) {
  return [
    event.phase === decision.phase,
    event.target === decision.target,
    event.base === decision.base,
    event.head === decision.head,
  ].every(Boolean);
}
async function finalize(input, event, decision) {
  if (!decision.eligible) return decision;
  if (event.action === 'dismissed') throw new Error('Review dismissed');
  await requireResolved(input.github, event.number);
  return finalRead(input, event, decision);
}
async function requireResolved(github, number) {
  const threads = await reviewThreads(github, repo, number);
  if (!threads.every((thread) => thread.isResolved === true))
    throw new Error('Unresolved review threads');
}
async function finalRead(input, event, decision) {
  const latest = await shadowAdmission(input);
  if (!matchesEvent(event, latest) || latest.tier !== decision.tier)
    throw new Error('Stale event or validation');
  return latest;
}
export async function evaluateAdmissionEvent({ github, event, keys = {}, receipts = {} }) {
  try {
    const proof = signedReceipt(receipts.validation, keys.validation, 'validation');
    const supply = signedReceipt(receipts.supply, keys.supply, 'supply-chain');
    const input = {
      github,
      number: event.number,
      keys,
      receipts,
      verifiers: routes(event, github, proof, supply),
    };
    const decision = await shadowAdmission(input);
    const result = await finalize(input, event, decision);
    return { ...result, observation: tierObservation(result, event.labels) };
  } catch {
    return {
      eligible: false,
      tier: 2,
      label: 'risk:tier-2',
      reason: 'Event or live evidence unavailable',
    };
  }
}
// Called only by the protected issuer at the original event. The event carries no principals.
export async function captureReview({ github, event, lookup, key }) {
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: event.number });
  if (!originalRevision(pr, event)) throw new Error('Stale review event');
  const { context, fingerprint } = readRiskScope(pr.base.sha, pr.head.sha);
  const scope = { repositoryId, prNumber: pr.number, head: pr.head.sha, context, fingerprint };
  if (event.kind === 'native')
    return { native: await issueNativeReceipt(scope, github, event.reviewId, key) };
  if (event.kind !== 'agent') throw new Error('Unknown review source');
  return issueSessionReceipts(scope, lookup, key);
}
function originalRevision(pr, event) {
  return (
    [
      pr.number === event.number,
      pr.state === 'open',
      pr.base.repo.id === repositoryId,
      pr.base.ref === 'main',
      pr.base.sha === event.base,
      pr.head.sha === event.head,
      /^[a-f0-9]{40}$/.test(event.base),
    ].every(Boolean) && basePolicyMatches(pr.base.sha)
  );
}
// The protected publisher reads its own verified run records, never fields from the triggering PR.
export async function captureValidation({ github, event, lookup, key, kind }) {
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: event.number });
  if (!originalRevision(pr, event)) throw new Error('Stale validation event');
  const { context, fingerprint, files } = readRiskScope(event.base, event.head);
  const scope = {
    repositoryId,
    repository: repo.owner + '/' + repo.repo,
    prNumber: pr.number,
    head: event.head,
    base: event.base,
    target: event.target,
    phase: event.phase,
    context,
    fingerprint,
  };
  const report = await lookup(Object.freeze(scope), kind);
  if (kind === 'supply-chain') requireSupplyReport(report, files);
  if (!(await liveChecks(github, report, scope))) throw new Error('Missing current validation');
  const payload = JSON.stringify({
    ...scope,
    kind,
    runId: report.runId,
    attempt: report.attempt,
    previewId: report.previewId,
    issuedAt: report.issuedAt,
    expiresAt: report.expiresAt,
    ...verifiedOutcomes(kind, report),
  });
  return { payload, signature: sign(null, Buffer.from(payload), key).toString('base64') };
}
function verifiedOutcomes(kind, report) {
  const required =
    kind === 'validation'
      ? [
          'ci',
          'security',
          'preview',
          'findingsResolved',
          report.phase === 'merge-group' ? 'queue' : 'queueReady',
        ]
      : supplyFields(kind);
  if (!required.every((field) => report[field] === true))
    throw new Error('Incomplete trusted evidence');
  return Object.fromEntries(
    [...required, 'cleanRevert'].map((field) => [field, report[field] === true])
  );
}
function supplyFields(kind) {
  if (kind !== 'supply-chain') throw new Error('Unsupported evidence type');
  return [
    'dependabotMetadata',
    'integrityVerified',
    'releaseAge',
    'audit',
    'socket',
    'lifecycle',
    'productionClosureUnchanged',
  ];
}
function requireSupplyReport(report, files) {
  const graph = report.productionBefore;
  const trusted = [
    /^[0-9a-f]{64}$/.test(graph),
    graph === report.productionAfter,
    report.actorId === 49699333,
    report.updateScope === 'development',
    ['patch', 'minor'].includes(report.updateType),
    Array.isArray(report.artifacts),
    report.artifacts?.length > 0,
    report.artifacts?.every(verifiedArtifact),
  ];
  if (!trusted.every(Boolean)) throw new Error('Incomplete trusted supply evidence');
  const lock = files.find((file) => file.path === 'pnpm-lock.yaml');
  const expected = addedLockArtifacts(lock.before, lock.after);
  const actual = report.artifacts.map((item) => [item.packageId, item.lockIntegrity]);
  if (JSON.stringify(expected.sort()) !== JSON.stringify(actual.sort()))
    throw new Error('Artifact inventory mismatch');
}
function verifiedArtifact(item) {
  return [
    /^sha512-[a-zA-Z0-9+/]{86}==$/.test(item.lockIntegrity),
    item.lockIntegrity === item.registryIntegrity,
    item.registryIntegrity === item.downloadIntegrity,
    Array.isArray(item.installScripts),
    item.installScripts?.length === 0,
  ].every(Boolean);
}
