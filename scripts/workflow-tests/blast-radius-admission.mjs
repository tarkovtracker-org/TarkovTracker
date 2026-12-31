import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { copyFileSync, readdirSync } from 'node:fs';
import { issueSessionReceipts, issueNativeReceipt } from '../ci/blast-radius-controller.mjs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { shadowAdmission, tierObservation } from '../ci/blast-radius-admission.mjs';
import { readRiskScope } from '../ci/blast-radius-audit.mjs';
const repositoryId = 1098874862;
const authorId = 555;
const owner = { id: 33468668, type: 'User', login: 'DysektAI' };
const number = 42;
const signatureKeys = generateKeyPairSync('ed25519');
const wrongKeys = generateKeyPairSync('ed25519');
function receipt(data, key = signatureKeys.privateKey) {
  const payload = JSON.stringify(data);
  return { payload, signature: sign(null, Buffer.from(payload), key).toString('base64') };
}
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function fixture(run) {
  const previous = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'tracker-admission-'));
  process.chdir(dir);
  return setup(run).finally(() => {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  });
}
async function setup(run) {
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'fixture@example.test');
  git('config', 'user.name', 'Fixture');
  mkdirSync('scripts/ci', { recursive: true });
  const dir = new URL('../ci/', import.meta.url);
  for (const name of readdirSync(dir).filter((name) =>
    /^(blast-radius|review-admission|queue-configuration)/.test(name)
  ))
    copyFileSync(new URL(name, dir), 'scripts/ci/' + name);
  git('add', 'scripts');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  mkdirSync('app/utils', { recursive: true });
  writeFileSync('app/utils/title.ts', 'export const title = (name: string) => name.trim();\n');
  git('add', '.');
  git('commit', '-qm', 'read-only change');
  const head = git('rev-parse', 'HEAD');
  const scope = readRiskScope(base, head);
  const records = {
    repositoryId,
    prNumber: number,
    head,
    context: scope.context,
    fingerprint: scope.fingerprint,
  };
  const repo = { id: repositoryId, full_name: 'tarkovtracker-org/TarkovTracker' };
  const pr = {
    number,
    draft: false,
    state: 'open',
    user: { id: authorId },
    base: { sha: base, ref: 'main', repo },
    head: { sha: head, repo },
  };
  const reviews = [];
  const github = {
    rest: { pulls: { get: async () => ({ data: pr }), listReviews: () => {} } },
    paginate: async () => reviews,
  };
  const checks = async ({ head, context, fingerprint, base, phase, target }) => ({
    base,
    phase,
    target,
    queueReady: true,
    ...records,
    head,
    context,
    fingerprint,
    ci: true,
    security: true,
    preview: true,
    queue: phase === 'merge-group',
    findingsResolved: true,
    cleanRevert: true,
  });
  const input = {
    number,
    github,
    keys: { sessions: signatureKeys.publicKey, native: signatureKeys.publicKey },
    verifiers: { checks },
  };
  return run({ input, records, pr, reviews });
}
test('trusted admission entry point holds waiting Tier 1 and rejects fabricated and mismatched receipts', () =>
  fixture(async ({ input, records, pr }) => {
    const author = receipt({
      ...records,
      kind: 'author-session',
      actorId: authorId,
      session: 'author-session',
      principal: 'author',
    });
    const review = {
      ...records,
      kind: 'independent-review',
      authorSession: 'author-session',
      reviewerSession: 'reviewer-session',
      reviewerPrincipal: 'reviewer',
      verdict: 'clean',
    };
    const pending = await shadowAdmission(input);
    assert.equal(pending.intrinsicTier, 1);
    assert.equal(pending.tier, 1);
    assert.equal(pending.eligible, false);
    assert.equal(pending.reason, 'awaiting independent exact-head review');
    assert.equal(
      (await shadowAdmission({ ...input, receipts: { author, agent: receipt(review) } })).eligible,
      true
    );
    for (const agent of [
      receipt(review, wrongKeys.privateKey),
      receipt({ ...review, reviewerPrincipal: 'author' }),
      receipt({ ...review, head: 'a'.repeat(40) }),
      receipt({ ...review, prNumber: number + 1 }),
    ])
      assert.equal(
        (await shadowAdmission({ ...input, receipts: { author, agent } })).eligible,
        false
      );
    pr.draft = true;
    assert.equal(
      (await shadowAdmission({ ...input, receipts: { author, agent: receipt(review) } })).eligible,
      false
    );
    assert.deepEqual(tierObservation(pending, ['risk:tier-0', 'author-label']), {
      add: 'risk:tier-1',
      remove: ['risk:tier-0'],
      reason: 'awaiting independent exact-head review',
    });
  }));
test('native approval survives only a truly equivalent diff and a still-active GitHub review', () =>
  fixture(async ({ input, records, pr, reviews }) => {
    reviews.push({ id: 1, user: owner, state: 'APPROVED', commit_id: records.head });
    input.github.rest.pulls.getReview = async () => ({ data: reviews[0] });
    const native = await issueNativeReceipt(records, input.github, 1, signatureKeys.privateKey);
    const check = () =>
      shadowAdmission({
        ...input,
        keys: { native: signatureKeys.publicKey },
        receipts: { native },
      });
    assert.equal((await check()).eligible, true);
    git('commit', '--allow-empty', '-qm', 'same reviewed diff');
    pr.head.sha = git('rev-parse', 'HEAD');
    assert.equal((await check()).eligible, true);
    reviews[0].state = 'DISMISSED';
    assert.equal((await check()).eligible, false);
    reviews[0].state = 'APPROVED';
    pr.user.id = owner.id;
    assert.equal((await check()).eligible, false);
    pr.user.id = authorId;
    writeFileSync(
      'app/utils/title.ts',
      'export const title = (name: string) => name.toUpperCase();\n'
    );
    git('commit', '-qam', 'diff changed');
    pr.head.sha = git('rev-parse', 'HEAD');
    assert.equal((await check()).eligible, false);
  }));
test('dismissal during checks invalidates native admission', () =>
  fixture(async ({ input, records, reviews }) => {
    reviews.push({ id: 1, user: owner, state: 'APPROVED', commit_id: records.head });
    const native = receipt({
      ...records,
      kind: 'native-review',
      reviewId: 1,
      reviewerId: owner.id,
    });
    let reads = 0;
    input.github.paginate = async () =>
      ++reads === 1 ? reviews : [{ ...reviews[0], state: 'DISMISSED' }];
    const result = await shadowAdmission({
      ...input,
      keys: { native: signatureKeys.publicKey },
      receipts: { native },
    });
    assert.equal(result.eligible, false);
  }));
function queueRules() {
  return [
    {
      type: 'merge_queue',
      ruleset_id: 43,
      ruleset_source_type: 'Repository',
      ruleset_source: 'tarkovtracker-org/TarkovTracker',
      parameters: {
        max_entries_to_build: 1,
        max_entries_to_merge: 1,
        min_entries_to_merge: 1,
        grouping_strategy: 'ALLGREEN',
        merge_method: 'SQUASH',
        check_response_timeout_minutes: 60,
      },
    },
  ];
}
function mockQueue(github, pr, group) {
  const entry = {
    position: 1,
    baseCommit: { oid: pr.base.sha },
    headCommit: { oid: group.head_sha },
    pullRequest: { number, headRefOid: pr.head.sha },
  };
  github.rest.git = {
    getRef: async ({ ref }) => ({
      data: { object: { sha: ref === 'heads/main' ? pr.base.sha : group.head_sha } },
    }),
    getCommit: async () => ({ data: { parents: [{ sha: pr.base.sha }] } }),
  };
  github.rest.repos = {
    compareCommits: async () => ({ data: { status: 'ahead', ahead_by: 1, behind_by: 0 } }),
  };
  github.graphql = async () => ({
    repository: { pullRequest: { headRefOid: pr.head.sha, mergeQueueEntry: entry } },
  });
  github.paginate = async (route) => (typeof route === 'string' ? queueRules() : []);
  return entry;
}
test('controller binds job records, base policy and the actual queue integration', () =>
  fixture(async ({ input, pr, records }) => {
    const job = { ...records, state: 'completed' };
    const author = { ...job, role: 'author', actorId: authorId, session: 'a', principal: 'author' };
    const review = {
      ...job,
      role: 'review',
      verdict: 'clean',
      session: 'b',
      principal: 'reviewer',
    };
    const issue = (override = {}) =>
      issueSessionReceipts(
        records,
        async () => ({ author, review: { ...review, ...override } }),
        signatureKeys.privateKey
      );
    await assert.rejects(issue({ session: 'a' }));
    await assert.rejects(issue({ principal: { id: 'author' } }));
    await assert.rejects(issue({ head: 'f'.repeat(40) }));
    const receipts = await issue();
    const run = () => shadowAdmission({ ...input, receipts });
    assert.equal((await run()).eligible, true);
    const checks = input.verifiers.checks;
    const group = {
      head_ref: 'refs/heads/gh-readonly-queue/main/pr-' + number + '-' + records.head,
      base_ref: 'refs/heads/main',
      base_sha: pr.base.sha,
      head_sha: git('commit-tree', 'HEAD^{tree}', '-p', pr.base.sha, '-m', 'integration'),
    };
    input.verifiers.mergeGroup = async () => null;
    assert.equal((await run()).eligible, false);
    const entry = mockQueue(input.github, pr, group);
    input.verifiers.mergeGroup = async () => group;
    entry.position = 2;
    assert.equal((await run()).eligible, false);
    entry.position = 1;
    entry.pullRequest.headRefOid = pr.base.sha;
    assert.equal((await run()).eligible, false);
    entry.pullRequest.headRefOid = records.head;
    assert.equal((await run()).eligible, true);
    group.head_ref = 'refs/heads/gh-readonly-queue/main/pr-' + number + '-' + pr.base.sha;
    assert.equal((await run()).eligible, true);
    input.verifiers.checks = async (scope) => ({ ...(await checks(scope)), phase: 'pre-enqueue' });
    assert.equal((await run()).eligible, false);
    input.verifiers.checks = checks;
    group.base_sha = records.head;
    assert.equal((await run()).eligible, false);
    group.base_sha = pr.base.sha;
    group.head_sha = git(
      'commit-tree',
      pr.base.sha + '^{tree}',
      '-p',
      pr.base.sha,
      '-m',
      'wrong tree'
    );
    assert.equal((await run()).eligible, false);
    delete input.verifiers.mergeGroup;
    git('checkout', '-q', pr.base.sha);
    writeFileSync('scripts/ci/blast-radius-policy.json', '{}');
    git('commit', '-qam', 'changed policy');
    pr.base.sha = git('rev-parse', 'HEAD');
    assert.match((await run()).reason, /Policy differs/);
  }));
