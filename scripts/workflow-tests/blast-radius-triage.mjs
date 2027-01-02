import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { candidateDecision } from '../ci/blast-radius-policy.mjs';
import { mergeRiskTriage } from '../ci/blast-radius-triage.mjs';
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/coderabbit-clean-comment.json', import.meta.url))
);
const head = '97ee413a714f39e94ee8aaba7e22c8c86e70e5c3';
const nextHead = 'b'.repeat(40);
const assessment = {
  head,
  score: 2.5,
  reason: 'Reversible behavior change.',
  blastRadius: 'Active settings panel.',
  likelihood: 'low',
  confidence: 'high',
  state: 'reducible',
};
const triage = (change = {}, comments = [fixture]) =>
  mergeRiskTriage({
    head,
    assessment: { ...assessment, ...change },
    codeRabbitComments: comments,
  });
test('compares a verified rating for the exact head, even with an open actionable finding', () => {
  const reviewed = triage();
  assert.equal(reviewed.codeRabbit.label, 'Minimal');
  assert.equal(reviewed.codeRabbit.comparisonScore, 1);
  assert.equal(reviewed.difference, 1.5);
  assert.match(reviewed.codeRabbit.rationale, /status tab/);
  const high = {
    ...fixture,
    body: fixture.body
      .replace('⚪ Minimal', '🔴 High')
      .replace(
        'No actionable comments were generated in the recent review.',
        'Actionable comments posted: 1'
      ),
  };
  assert.equal(triage({}, [high]).codeRabbit.label, 'High');
  assert.deepEqual(triage({}, [fixture, { ...high, id: fixture.id + 1 }]).codeRabbit, {
    status: 'unavailable',
  });
});
test('omits markup from the advisory rationale without splicing comment fragments', () => {
  const body = fixture.body.replace('The selected', '<!<!-- hidden -->--The selected');
  assert.equal(triage({}, [{ ...fixture, body }]).codeRabbit.rationale, null);
});
test('marks stale, ambiguous, in-progress and unauthenticated ratings unavailable', () => {
  const pending = {
    ...fixture,
    id: fixture.id + 1,
    body: fixture.body + '\n<!-- review_in_progress_start -->',
  };
  for (const comments of [
    [],
    [{ ...fixture, body: fixture.body.replaceAll(head, nextHead) }],
    [{ ...fixture, body: fixture.body.replace(`up to \`${head.slice(0, 5)}\``, 'up to `abcde`') }],
    [{ ...fixture, user: { ...fixture.user, id: 1 } }],
    [{ ...fixture, editor: { login: 'someone', __typename: 'User', databaseId: 12 } }],
    [fixture, pending],
  ])
    assert.deepEqual(triage({}, comments).codeRabbit, { status: 'unavailable' });
});
test('routes fixable feedback back through tests irrespective of the score', () => {
  assert.equal(triage().action, 'fix-retest-review');
  assert.equal(triage({ score: 4.5 }).action, 'fix-retest-review');
  assert.equal(triage({ score: 2, state: 'resolved' }).action, 'record-evidence');
  assert.equal(triage({ score: 3, state: 'residual' }).action, 'keep-review-local');
  assert.equal(triage({ score: 4, state: 'residual' }).action, 'escalate-consequential-residual');
  for (const score of [0, 5.5, 2.1, '2', NaN]) assert.throws(() => triage({ score }), /half-point/);
  assert.throws(() => triage({ head: nextHead }), /current assessment/);
});
test('a verified Minimal rating cannot satisfy Tier 2 or authorize a merge', () => {
  const riskReport = triage({ score: 1, state: 'resolved' });
  const decision = candidateDecision({
    risk: { tier: 2, reason: 'governing security policy' },
    pr: { number: 5, repositoryId: 7, head, authorId: 42, sameRepository: true },
    context: 'a'.repeat(64),
    fingerprint: 'b'.repeat(64),
    checks: { head, ci: true, preview: true, security: true, queue: true, findingsResolved: true },
    evidence: { codeRabbit: riskReport.codeRabbit, mergeRisk: riskReport },
  });
  assert.equal(riskReport.codeRabbit.label, 'Minimal');
  assert.equal(decision.tier, 2);
  assert.equal(decision.eligible, false);
});
