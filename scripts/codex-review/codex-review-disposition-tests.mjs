import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runGuard } from './codex-review.mjs';
import { applyRequestDispositions, publishReceipt } from './codex-review-disposition.mjs';
const headA = '29ba60fa9c000000000000000000000000000000';
const headB = '84671de39454b0fceb8eef1b2ae9cd3460bbf2fc';
const headC = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const zeroSha = '0000000000000000000000000000000000000000';
const branch = 'fix/durable-team-cooldowns';
const now = Date.parse('2026-10-02T10:15:00Z');
const digest = (body) => createHash('sha256').update(body).digest('hex');
function makePull(sha = headB, extra = {}) {
  return {
    head: {
      sha,
      ref: branch,
      repo: { id: 1098874862, full_name: 'example/repo' },
    },
    base: { ref: 'main', sha: zeroSha },
    created_at: '2026-10-02T07:40:00Z',
    updated_at: '2026-10-02T10:05:00Z',
    state: 'open',
    draft: false,
    ...extra,
  };
}
function untaggedRequest(createdAt = '2026-10-02T07:46:54Z', id = 101) {
  return {
    id,
    node_id: `IC_req_${id}`,
    user: { login: 'DysektAI', type: 'User' },
    author_association: 'MEMBER',
    body: '@codex review',
    created_at: createdAt,
    updated_at: createdAt,
    reactions: { eyes: 0 },
  };
}
function formalReview(sha = headA, submittedAt = '2026-10-02T07:49:40Z', extra = {}) {
  return {
    id: 201,
    user: { login: 'chatgpt-codex-connector[bot]', type: 'Bot' },
    state: 'COMMENTED',
    commit_id: sha,
    submitted_at: submittedAt,
    body: '### 💡 Codex Review\n\nHere are some automated review suggestions for this pull request.',
    ...extra,
  };
}
function activityEntry(
  id,
  before,
  after,
  timestamp,
  activityType = 'push',
  ref = `refs/heads/${branch}`
) {
  return {
    id,
    before,
    after,
    ref,
    timestamp,
    activity_type: activityType,
  };
}
function httpResponse(payload, headers = {}) {
  const lines = ['HTTP/2.0 200 OK', `Date: ${new Date(now).toUTCString()}`];
  for (const [key, value] of Object.entries(headers)) {
    lines.push(`${key}: ${value}`);
  }
  return `${lines.join('\r\n')}\r\n\r\n${JSON.stringify(payload)}`;
}
function handleGraphql(args, comments, graphqlNode) {
  const id = args.find((arg) => arg.startsWith('id='))?.slice(3);
  const comment = comments.find((item) => item.node_id === id);
  const defaultNode = comment
    ? { id: comment.node_id, body: comment.body, createdAt: comment.created_at, lastEditedAt: null }
    : null;
  const node = graphqlNode ? graphqlNode(comment, id) : defaultNode;
  return JSON.stringify({ data: { node } });
}
function handleActivity(endpoint, activityPages) {
  const page = activityPages?.[endpoint];
  if (!page) throw new Error(`unexpected activity endpoint: ${endpoint}`);
  return typeof page === 'function' ? page() : page;
}
function handlePost(onPost, args) {
  onPost?.(args);
  const ts = new Date(now).toISOString();
  return JSON.stringify({ id: 999, created_at: ts, updated_at: ts });
}
function isActivityEndpoint(endpoint) {
  return endpoint.startsWith('repos/example/repo/activity') || endpoint.startsWith('repositories/');
}
function pullJsonResponse(args, pull) {
  const value = typeof pull === 'function' ? pull() : pull;
  return args.includes('--include') ? httpResponse(value) : JSON.stringify(value);
}
function resolveRoute(args, state) {
  const endpoint = args.at(-1);
  const routes = {
    'repos/example/repo/pulls/44': () => pullJsonResponse(args, state.pull),
    'repos/example/repo/issues/44/comments': () => state.comments.map(JSON.stringify).join('\n'),
    'repos/example/repo/pulls/44/reviews': () => state.reviews.map(JSON.stringify).join('\n'),
    'repos/example/repo/pulls/44/requested_reviewers': () =>
      JSON.stringify(state.requestedReviewers),
  };
  if (routes[endpoint]) return routes[endpoint]();
  if (isActivityEndpoint(endpoint)) return handleActivity(endpoint, state.activityPages);
  throw new Error(`unexpected gh call: ${args.join(' ')}`);
}
function makeGh({
  pull = makePull(),
  comments = [],
  reviews = [],
  requestedReviewers = { users: [] },
  activityPages = null,
  graphqlNode = null,
  onPost = null,
} = {}) {
  const state = { pull, comments, reviews, requestedReviewers, activityPages };
  return (args) => {
    if (args.includes('--method')) return handlePost(onPost, args);
    if (args.includes('graphql')) return handleGraphql(args, comments, graphqlNode);
    return resolveRoute(args, state);
  };
}
function baseActivityUrl() {
  return `repos/example/repo/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100`;
}
test('retiring a completed historical untagged request allows one guarded request for the new head and still requires a new review', async () => {
  const root = mkdtempSync(join(tmpdir(), 'codex-disposition-happy-'));
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const comments = [oldReq];
  let posts = 0;
  const runGh = makeGh({
    comments,
    reviews: [oldRev],
    activityPages: {
      [baseActivityUrl()]: httpResponse([
        activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push'),
        activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
      ]),
    },
    onPost: (args) => {
      posts += 1;
      const body = args.find((arg) => arg.startsWith('body='))?.slice(5);
      assert.match(body, new RegExp(`codex-review-request:${headB}`));
      comments.push({
        id: 102,
        node_id: 'IC_req_102',
        user: { login: 'DysektAI', type: 'User' },
        author_association: 'MEMBER',
        body,
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
        reactions: { eyes: 0 },
      });
    },
  });
  const deps = { gitCommonDir: root, now: () => now, runGh };
  try {
    const blocked = await runGuard(
      { pr: 44, repo: 'example/repo', request: true, waitSeconds: 0 },
      deps
    );
    assert.equal(blocked.status, 'pending');
    assert.equal(posts, 0);
    const retired = await runGuard(
      {
        pr: 44,
        repo: 'example/repo',
        retireRequest: 101,
        requestSha: headA,
        waitSeconds: 0,
      },
      deps
    );
    assert.equal(retired.status, 'unreviewed');
    assert.equal(posts, 0);
    const receiptPath = join(
      root,
      'codex-review-guard',
      'dispositions',
      'example_repo-44-101.json'
    );
    assert.equal(existsSync(receiptPath), true);
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    assert.equal(receipt.sha, headA);
    assert.equal(receipt.activityId, 1);
    const requested = await runGuard(
      { pr: 44, repo: 'example/repo', request: true, waitSeconds: 0 },
      deps
    );
    assert.equal(requested.status, 'pending');
    assert.equal(posts, 1);
    const repeated = await runGuard(
      { pr: 44, repo: 'example/repo', request: true, waitSeconds: 0 },
      deps
    );
    assert.equal(repeated.status, 'pending');
    assert.equal(posts, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('fails closed on intervening skipped-CI push before historical untagged request at both creation and revalidation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'codex-disposition-skipci-'));
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const skippedCiActivity = [
    activityEntry(3, headB, headC, '2026-10-02T10:00:00Z', 'push'),
    activityEntry(2, headA, headB, '2026-10-02T07:45:00Z', 'push'),
    activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
  ];
  let posts = 0;
  const runGh = makeGh({
    pull: makePull(headC),
    comments: [oldReq],
    reviews: [oldRev],
    activityPages: {
      [baseActivityUrl()]: httpResponse(skippedCiActivity),
    },
    onPost: () => {
      posts += 1;
    },
  });
  const deps = { gitCommonDir: root, now: () => now, runGh };
  try {
    await assert.rejects(
      runGuard(
        { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
        deps
      ),
      /different commit at request time/
    );
    assert.equal(posts, 0);
    const dir = join(root, 'codex-review-guard', 'dispositions');
    mkdirSync(dir, { recursive: true });
    publishReceipt(join(dir, 'example_repo-44-101.json'), {
      version: 1,
      commentId: 101,
      sha: headA,
      branch,
      activityId: 1,
      createdAt: oldReq.created_at,
      bodyHash: digest(oldReq.body),
    });
    await assert.rejects(
      runGuard({ pr: 44, repo: 'example/repo', request: true, waitSeconds: 0 }, deps),
      /different commit at request time/
    );
    assert.equal(posts, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('follows bounded Activity API Link pagination and rejects truncated or cyclic history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'codex-disposition-paging-'));
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const page2Path = `repositories/1098874862/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&after=cursor2`;
  const runGh = makeGh({
    pull: makePull(headC),
    comments: [oldReq],
    reviews: [oldRev],
    activityPages: {
      [baseActivityUrl()]: httpResponse(
        [activityEntry(2, headB, headC, '2026-10-02T10:00:00Z', 'push')],
        { Link: `<https://api.github.com/${page2Path}>; rel="next"` }
      ),
      [page2Path]: httpResponse([
        activityEntry(1, headA, headB, '2026-10-02T08:00:00Z', 'push'),
        activityEntry(0 + 99, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
      ]),
    },
  });
  try {
    const res = await runGuard(
      { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
      { gitCommonDir: root, now: () => now, runGh }
    );
    assert.equal(res.status, 'unreviewed');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('fails closed on fork PRs, branch renames, same-second races, broken chains, and capped history', async () => {
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const cases = [
    {
      label: 'fork PR',
      pull: makePull(headB, {
        head: { sha: headB, ref: branch, repo: { full_name: 'fork/repo' } },
      }),
      activityPages: {},
      pattern: /fork pull requests/,
    },
    {
      label: 'same-second push race',
      pull: makePull(headB),
      activityPages: {
        [baseActivityUrl()]: httpResponse([
          activityEntry(2, headA, headB, '2026-10-02T07:46:54Z', 'push'),
          activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
        ]),
      },
      pattern: /ties the historical request timestamp/,
    },
    {
      label: 'broken chain gap',
      pull: makePull(headC),
      activityPages: {
        [baseActivityUrl()]: httpResponse([
          activityEntry(2, headB, headC, '2026-10-02T10:00:00Z', 'push'),
          activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
        ]),
      },
      pattern: /not contiguous/,
    },
    {
      label: 'branch deletion entry',
      pull: makePull(headB),
      activityPages: {
        [baseActivityUrl()]: httpResponse([
          activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'branch_deletion'),
        ]),
      },
      pattern: /unsupported/,
    },
    {
      label: 'exhausted history before request time',
      pull: makePull(headB),
      activityPages: {
        [baseActivityUrl()]: httpResponse([
          activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push'),
        ]),
      },
      pattern: /incomplete or exceeds/,
    },
  ];
  for (const scenario of cases) {
    const root = mkdtempSync(join(tmpdir(), 'codex-disposition-fail-'));
    try {
      await assert.rejects(
        runGuard(
          { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
          {
            gitCommonDir: root,
            now: () => now,
            runGh: makeGh({
              pull: scenario.pull,
              comments: [oldReq],
              reviews: [oldRev],
              activityPages: scenario.activityPages,
            }),
          }
        ),
        scenario.pattern,
        scenario.label
      );
      assert.equal(existsSync(join(root, 'codex-review-guard')), false, scenario.label);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});
test('rejects branch rename, forged receipt fields, edited comment, and non-formal completions', async () => {
  const root = mkdtempSync(join(tmpdir(), 'codex-disposition-forged-'));
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const dir = join(root, 'codex-review-guard', 'dispositions');
  mkdirSync(dir, { recursive: true });
  const receiptFile = join(dir, 'example_repo-44-101.json');
  const validReceipt = {
    version: 1,
    commentId: 101,
    sha: headA,
    branch,
    activityId: 1,
    createdAt: oldReq.created_at,
    bodyHash: digest(oldReq.body),
  };
  publishReceipt(receiptFile, validReceipt);
  try {
    // 1. Branch rename fails closed on revalidation
    assert.throws(
      () =>
        applyRequestDispositions(
          {
            repo: 'example/repo',
            pr: 44,
            stateDirectory: join(root, 'codex-review-guard'),
            runGh: makeGh({
              pull: makePull(headB, {
                head: { sha: headB, ref: 'renamed-branch', repo: { full_name: 'example/repo' } },
              }),
              comments: [oldReq],
              reviews: [oldRev],
            }),
          },
          {
            pull: makePull(headB, {
              head: { sha: headB, ref: 'renamed-branch', repo: { full_name: 'example/repo' } },
            }),
            comments: [oldReq],
            reviews: [oldRev],
          }
        ),
      /branch changed/
    );
    // 2. Edited comment detected via GraphQL lastEditedAt
    assert.throws(
      () =>
        applyRequestDispositions(
          {
            repo: 'example/repo',
            pr: 44,
            stateDirectory: join(root, 'codex-review-guard'),
            runGh: makeGh({
              comments: [oldReq],
              reviews: [oldRev],
              graphqlNode: (comment) => ({
                id: comment.node_id,
                body: comment.body,
                createdAt: comment.created_at,
                lastEditedAt: '2026-10-02T08:00:00Z',
              }),
            }),
          },
          { pull: makePull(headB), comments: [oldReq], reviews: [oldRev] }
        ),
      /edited/
    );
    // 3. Security review and PENDING formal review do not satisfy completion
    const nonQualifyingReviews = [
      formalReview(headA, '2026-10-02T07:49:40Z', {
        body: '### Codex Security Review\n\nNo security issues.',
      }),
      formalReview(headA, '2026-10-02T07:49:40Z', {
        state: 'PENDING',
      }),
    ];
    for (const review of nonQualifyingReviews) {
      assert.throws(
        () =>
          applyRequestDispositions(
            {
              repo: 'example/repo',
              pr: 44,
              stateDirectory: join(root, 'codex-review-guard'),
              runGh: makeGh({
                comments: [oldReq],
                reviews: [review],
              }),
            },
            {
              pull: makePull(headB),
              comments: [oldReq],
              reviews: [review],
            }
          ),
        /formal code-review completion/
      );
    }
    // 4. Tampered activityId fails revalidation
    rmSync(receiptFile);
    publishReceipt(receiptFile, { ...validReceipt, activityId: 999 });
    assert.throws(
      () =>
        applyRequestDispositions(
          {
            repo: 'example/repo',
            pr: 44,
            stateDirectory: join(root, 'codex-review-guard'),
            runGh: makeGh({
              comments: [oldReq],
              reviews: [oldRev],
              activityPages: {
                [baseActivityUrl()]: httpResponse([
                  activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push'),
                  activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
                ]),
              },
            }),
          },
          { pull: makePull(headB), comments: [oldReq], reviews: [oldRev] }
        ),
      /no longer matches its disposition receipt/
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('current-head pending request still blocks after a historical untagged request is retired', async () => {
  const root = mkdtempSync(join(tmpdir(), 'codex-disposition-pending-'));
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const currentReq = {
    id: 102,
    node_id: 'IC_req_102',
    user: { login: 'DysektAI', type: 'User' },
    author_association: 'MEMBER',
    body: `@codex review\n\n<!-- codex-review-request:${headB} -->`,
    created_at: '2026-10-02T10:06:00Z',
    updated_at: '2026-10-02T10:06:00Z',
    reactions: { eyes: 0 },
  };
  let posts = 0;
  const runGh = makeGh({
    comments: [oldReq, currentReq],
    reviews: [oldRev],
    activityPages: {
      [baseActivityUrl()]: httpResponse([
        activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push'),
        activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
      ]),
    },
    onPost: () => {
      posts += 1;
    },
  });
  try {
    const retired = await runGuard(
      { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
      { gitCommonDir: root, now: () => now, runGh }
    );
    assert.equal(retired.status, 'pending');
    const requested = await runGuard(
      { pr: 44, repo: 'example/repo', request: true, waitSeconds: 0 },
      { gitCommonDir: root, now: () => now, runGh }
    );
    assert.equal(requested.status, 'pending');
    assert.equal(posts, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
function buildOverLimitPages() {
  const pages = {};
  let prevUrl = baseActivityUrl();
  for (let i = 0; i < 21; i++) {
    const nextPath = `repositories/1098874862/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&after=p${i + 1}`;
    pages[prevUrl] = httpResponse(
      [activityEntry(100 - i, headB, headB, '2026-10-02T10:00:00Z', 'push')],
      { Link: `<https://api.github.com/${nextPath}>; rel="next"` }
    );
    prevUrl = nextPath;
  }
  return pages;
}
test('fails closed on capped pagination, cyclic Link cursor, and untrusted Link origin', async () => {
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const failCases = [
    { label: 'capped', activityPages: buildOverLimitPages(), pattern: /incomplete or exceeds/ },
    {
      label: 'cyclic',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headB, headB, '2026-10-02T10:00:00Z', 'push')],
          { Link: `<https://api.github.com/${baseActivityUrl()}&after=cursor1>; rel="next"` }
        ),
        [`${baseActivityUrl()}&after=cursor1`]: httpResponse(
          [activityEntry(3, headB, headB, '2026-10-02T09:00:00Z', 'push')],
          { Link: `<https://api.github.com/${baseActivityUrl()}&after=cursor1>; rel="next"` }
        ),
      },
      pattern: /pagination looped/,
    },
    {
      label: 'foreign activity endpoint',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: `<https://api.github.com/repos/other/repo/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&after=1>; rel="next"`,
          }
        ),
      },
      pattern: /left the repository activity endpoint/,
    },
    {
      label: 'branch-changing Link cursor',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: '<https://api.github.com/repos/example/repo/activity?ref=refs%2Fheads%2Fother&per_page=100&after=1>; rel="next"',
          }
        ),
      },
      pattern: /changed branch scope/,
    },
    {
      label: 'foreign numeric repo ID endpoint',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: `<https://api.github.com/repositories/999999/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&after=1>; rel="next"`,
          }
        ),
      },
      pattern: /left the repository activity endpoint/,
    },
    {
      label: 'numeric repo ID endpoint when head repo ID is absent',
      pull: makePull(headB, {
        head: { sha: headB, ref: branch, repo: { full_name: 'example/repo' } },
      }),
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: `<https://api.github.com/repositories/1098874862/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&after=1>; rel="next"`,
          }
        ),
      },
      pattern: /left the repository activity endpoint/,
    },
    {
      label: 'duplicate ref query parameter in Link cursor',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: `<https://api.github.com/repos/example/repo/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&ref=refs%2Fheads%2Fother&per_page=100&after=1>; rel="next"`,
          }
        ),
      },
      pattern: /changed branch scope or cursor parameters/,
    },
    {
      label: 'duplicate per_page query parameter in Link cursor',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          {
            Link: `<https://api.github.com/repos/example/repo/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100&per_page=1&after=1>; rel="next"`,
          }
        ),
      },
      pattern: /changed branch scope or cursor parameters/,
    },
    {
      label: 'untrusted origin',
      activityPages: {
        [baseActivityUrl()]: httpResponse(
          [activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push')],
          { Link: '<https://evil.example.invalid/activity?after=1>; rel="next"' }
        ),
      },
      pattern: /untrusted Link origin/,
    },
  ];
  for (const scenario of failCases) {
    const root = mkdtempSync(join(tmpdir(), 'codex-disposition-link-'));
    try {
      await assert.rejects(
        runGuard(
          { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
          {
            gitCommonDir: root,
            now: () => now,
            runGh: makeGh({
              pull: scenario.pull,
              comments: [oldReq],
              reviews: [oldRev],
              activityPages: scenario.activityPages,
            }),
          }
        ),
        scenario.pattern,
        scenario.label
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});
test('rejects conflicting request-sha on existing receipt and head branch change during snapshot', async () => {
  const oldReq = untaggedRequest('2026-10-02T07:46:54Z', 101);
  const oldRev = formalReview(headA, '2026-10-02T07:49:40Z');
  const conflictRoot = mkdtempSync(join(tmpdir(), 'codex-disposition-conflict-'));
  try {
    const runGh = makeGh({
      comments: [oldReq],
      reviews: [oldRev],
      activityPages: {
        [baseActivityUrl()]: httpResponse([
          activityEntry(2, headA, headB, '2026-10-02T10:00:00Z', 'push'),
          activityEntry(1, zeroSha, headA, '2026-10-02T07:40:00Z', 'branch_creation'),
        ]),
      },
    });
    const deps = { gitCommonDir: conflictRoot, now: () => now, runGh };
    await runGuard(
      { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headA, waitSeconds: 0 },
      deps
    );
    await assert.rejects(
      runGuard(
        { pr: 44, repo: 'example/repo', retireRequest: 101, requestSha: headC, waitSeconds: 0 },
        deps
      ),
      /different SHA/
    );
  } finally {
    rmSync(conflictRoot, { recursive: true, force: true });
  }
  const raceRoot = mkdtempSync(join(tmpdir(), 'codex-disposition-ref-race-'));
  let pullReads = 0;
  try {
    const res = await runGuard(
      { pr: 44, repo: 'example/repo', waitSeconds: 0 },
      {
        gitCommonDir: raceRoot,
        now: () => now,
        runGh: makeGh({
          pull: () => {
            pullReads += 1;
            const ref = pullReads === 1 ? branch : 'renamed-branch';
            return makePull(headB, {
              head: { sha: headB, ref, repo: { full_name: 'example/repo' } },
            });
          },
        }),
      }
    );
    assert.equal(res.status, 'unknown');
    assert.match(res.reason, /head branch changed/);
  } finally {
    rmSync(raceRoot, { recursive: true, force: true });
  }
});
