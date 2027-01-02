// Review guidance only. Neither admission nor the queue consumes this module.
import { codeRabbitMergeRisk } from './review-admission-coderabbit.mjs';
const comparisons = { Minimal: 1, Low: 2, Moderate: 3, High: 4, Critical: 5 };
const evidenceLevels = new Set(['low', 'medium', 'high', 'unknown']);
const oid = /^[a-f0-9]{40}$/;
function supportedScore(score) {
  return [Number.isFinite(score), Number.isInteger(score * 2), score >= 1, score <= 5].every(
    Boolean
  );
}
function shortText(text) {
  return typeof text === 'string' && text.trim().length > 0 && text.length <= 240;
}
function validAssessment(assessment, head) {
  return [
    oid.test(head),
    assessment.head === head,
    supportedScore(assessment.score),
    shortText(assessment.reason),
    shortText(assessment.blastRadius),
    evidenceLevels.has(assessment.likelihood),
    evidenceLevels.has(assessment.confidence),
    ['resolved', 'reducible', 'residual'].includes(assessment.state),
  ].every(Boolean);
}
function nextAction({ score, state }) {
  if (state === 'resolved') return 'record-evidence';
  if (state === 'reducible') return 'fix-retest-review';
  return score >= 4 ? 'escalate-consequential-residual' : 'keep-review-local';
}
function comparisonAtHead(comments, head) {
  const rating = codeRabbitMergeRisk(comments, head);
  return rating
    ? { status: 'available', ...rating, comparisonScore: comparisons[rating.label] }
    : { status: 'unavailable' };
}
export function mergeRiskTriage({ head, assessment, codeRabbitComments = [] }) {
  if (!assessment || !validAssessment(assessment, head))
    throw new Error(
      'A current assessment with a 1–5 half-point score, reason and residual blast radius is required'
    );
  const codeRabbit = comparisonAtHead(codeRabbitComments, head);
  return {
    head,
    score: assessment.score,
    reason: assessment.reason,
    blastRadius: assessment.blastRadius,
    likelihood: assessment.likelihood,
    confidence: assessment.confidence,
    action: nextAction(assessment),
    codeRabbit,
    difference:
      codeRabbit.status === 'available' ? assessment.score - codeRabbit.comparisonScore : null,
  };
}
