import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitForPagesCi } from '../release/wait-for-pages-ci.mjs';
const sha = 'a'.repeat(40);
const env = { CF_PAGES: '1', CF_PAGES_BRANCH: 'main', CF_PAGES_COMMIT_SHA: sha };
const run = {
  id: 26,
  event: 'push',
  path: '.github/workflows/ci.yml',
  head_branch: 'main',
  head_repository: { id: 1098874862 },
  head_sha: sha,
  status: 'completed',
  conclusion: 'success',
};
function fixture(samples, variables = env) {
  let now = 0;
  const requests = [];
  return {
    requests,
    options: {
      env: variables,
      fetchImpl: async (url) => {
        requests.push(String(url));
        assert.equal(url.origin, 'https://api.github.com');
        assert.equal(url.searchParams.get('head_sha'), sha);
        assert.equal(url.searchParams.get('branch'), 'main');
        return samples.shift() ?? Response.json({ workflow_runs: [] });
      },
      time: () => now,
      wait: async (ms) => {
        now += ms;
      },
      maxWaitMs: 30,
      intervalMs: 10,
      log() {},
    },
  };
}
test('Pages waits for the exact trusted main run and accepts normal recovery dispatches', async () => {
  const f = fixture([
    Response.json({ workflow_runs: [{ ...run, event: 'merge_group' }] }),
    Response.json({ workflow_runs: [{ ...run, status: 'in_progress', conclusion: null }] }),
    Response.json({ workflow_runs: [{ ...run, event: 'workflow_dispatch' }] }),
  ]);
  await waitForPagesCi(f.options);
  assert.equal(f.requests.length, 3);
});
test('Pages blocks on a newer failed CI attempt even if an older run passed', async () => {
  const f = fixture([
    Response.json({ workflow_runs: [run, { ...run, id: 27, conclusion: 'failure' }] }),
  ]);
  await assert.rejects(waitForPagesCi(f.options), /Latest main CI.*failure/);
  assert.equal(f.requests.length, 1);
});
test('Pages fails closed on an API outage, and local and preview builds make no network requests', async () => {
  const unavailable = fixture([
    new Response(null, { status: 429 }),
    new Response(null, { status: 503 }),
  ]);
  await assert.rejects(waitForPagesCi(unavailable.options), /Timed out/);
  for (const variables of [{}, { ...env, CF_PAGES_BRANCH: 'preview-pr-3' }]) {
    const skipped = fixture([], variables);
    await waitForPagesCi(skipped.options);
    assert.equal(skipped.requests.length, 0);
  }
  await assert.rejects(
    waitForPagesCi(fixture([], { ...env, CF_PAGES_COMMIT_SHA: '' }).options),
    /commit SHA/
  );
});
