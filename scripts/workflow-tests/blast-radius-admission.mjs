import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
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
  git('commit', '--allow-empty', '-qm', 'base');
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
  const checks = async ({ head, context, fingerprint }) => ({
    ...records,
    head,
    context,
    fingerprint,
    ci: true,
    security: true,
    preview: true,
    queue: true,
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
    const native = receipt({
      ...records,
      kind: 'native-review',
      reviewId: 1,
      reviewerId: owner.id,
    });
    reviews.push({ id: 1, user: owner, state: 'APPROVED', commit_id: records.head });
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
