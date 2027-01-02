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
function sample(data) {
  return Response.json({ total_count: data.workflow_runs.length, ...data });
}
function fixture(samples, variables = env) {
  const pauses = [];
  const requests = [];
  return {
    requests,
    pauses,
    options: {
      env: variables,
      fetchImpl: async (url) => {
        requests.push(String(url));
        assert.equal(url.origin, 'https://api.github.com');
        assert.equal(url.searchParams.get('head_sha'), sha);
        assert.equal(url.searchParams.get('branch'), 'main');
        return samples.shift() ?? sample({ workflow_runs: [] });
      },
      wait: async (ms) => {
        pauses.push(ms);
      },
      log() {},
    },
  };
}
test('Pages waits for the exact trusted main run and accepts normal recovery dispatches', async () => {
  const f = fixture([
    sample({ workflow_runs: [{ ...run, event: 'merge_group' }] }),
    sample({ workflow_runs: [{ ...run, status: 'in_progress', conclusion: null }] }),
    sample({ workflow_runs: [{ ...run, event: 'workflow_dispatch' }] }),
  ]);
  await waitForPagesCi(f.options);
  assert.equal(f.requests.length, 3);
});
test('Pages blocks on a newer failed CI attempt even if an older run passed', async () => {
  const f = fixture([sample({ workflow_runs: [run, { ...run, id: 27, conclusion: 'failure' }] })]);
  await assert.rejects(waitForPagesCi(f.options), /Latest main CI.*failure/);
  assert.equal(f.requests.length, 1);
});
test('Pages fails closed on an API outage, and local and preview builds make no network requests', async () => {
  const unavailable = fixture([new Response(null, { status: 503 })]);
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
test('an unstarted trusted run blocks older green evidence', async () => {
  const previous = { ...run, run_started_at: '2026-12-01T00:00:00Z' };
  const queued = { ...run, id: 27, status: 'queued', conclusion: null, run_started_at: null };
  const f = fixture([sample({ workflow_runs: [previous, queued] })]);
  await assert.rejects(waitForPagesCi(f.options), /Timed out/);
});
test('rate limits stop reads immediately', async () => {
  for (const status of [403, 429]) {
    const f = fixture([new Response(null, { status })]);
    await assert.rejects(waitForPagesCi(f.options), new RegExp('HTTP ' + status));
    assert.equal(f.requests.length, 1);
  }
});
test('concurrent builds each have a four-read cap and never share evidence', async () => {
  const builds = [fixture([]), fixture([])];
  await Promise.all(
    builds.map(async ({ options, requests, pauses }) => {
      assert.equal(pauses.length, 0);
      await assert.rejects(waitForPagesCi(options), /Timed out/);
      assert.equal(requests.length, 4);
      assert.equal(
        pauses.reduce((sum, ms) => sum + ms),
        360_000
      );
    })
  );
});
test('incomplete results cannot establish the latest run', async () => {
  const f = fixture([Response.json({ total_count: 101, workflow_runs: [run] })]);
  await assert.rejects(waitForPagesCi(f.options), /Timed out/);
});
test('successful runs for another SHA, repository, branch or workflow cannot authorize Pages', async () => {
  const workflow_runs = [
    { ...run, head_sha: 'b'.repeat(40) },
    { ...run, head_repository: { id: 1 } },
    { ...run, head_branch: 'preview' },
    { ...run, path: '.github/workflows/release.yml' },
  ];
  const f = fixture([sample({ workflow_runs })]);
  await assert.rejects(waitForPagesCi(f.options), /Timed out/);
});
