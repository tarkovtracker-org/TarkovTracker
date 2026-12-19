import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { jobBlock, permissionsBlock, workflowStep } from './helpers/workflow-blocks.mjs';
const workflow = readFileSync('.github/workflows/pr-checks.yml', 'utf8').replaceAll('\r\n', '\n');
const meta = jobBlock(workflow, 'pr-meta');
const step = workflowStep(meta, 'Assign DysektAI on opened PRs');
const script = step.split('          script: |\n')[1];
assert.ok(script?.trim(), 'missing assignment step script');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const assign = new AsyncFunction('context', 'github', script);
const upstream = { owner: 'tarkovtracker-org', repo: 'TarkovTracker' };
const head = { repo: { full_name: 'tarkovtracker-org/TarkovTracker' } };
const params = { ...upstream, pull_number: 42 };
async function run({ action = 'opened', pr = {}, repo = upstream, assignedNow = [] } = {}) {
  const calls = [];
  await assign(
    {
      repo,
      issue: { number: 42 },
      payload: {
        action,
        pull_request: { head, user: { login: 'DysektAI' }, assignees: [], ...pr },
      },
    },
    {
      rest: {
        pulls: {
          get: async (args) => {
            calls.push(['get', args]);
            return { data: { assignees: assignedNow } };
          },
        },
        issues: { addAssignees: async (args) => calls.push(['assign', args]) },
      },
    }
  );
  return calls;
}
test('PR Meta retains the existing permission scopes', () => {
  assert.equal(permissionsBlock(workflow).trim(), 'contents: read');
  assert.deepEqual(
    permissionsBlock(meta, '    ')
      .trim()
      .split('\n')
      .map((line) => line.trim()),
    ['contents: read', 'pull-requests: write']
  );
});
test('assigns only the author of an eligible newly opened PR', async () => {
  assert.deepEqual(await run(), [
    ['get', params],
    ['assign', { ...upstream, issue_number: 42, assignees: ['DysektAI'] }],
  ]);
});
test('a PR assigned while the job was queued keeps its assignees', async () => {
  assert.deepEqual(await run({ assignedNow: [{ login: 'existing' }] }), [['get', params]]);
});
for (const [reason, input] of Object.entries({
  'already assigned': { pr: { assignees: [{ login: 'existing' }] } },
  'another author': { pr: { user: { login: 'someone-else' } } },
  'a fork PR': { pr: { head: { repo: { full_name: 'DysektAI/TarkovTracker' } } } },
  'a deleted head repository': { pr: { head: { repo: null } } },
  'missing assignment metadata': { pr: { assignees: undefined } },
  'a workflow copied into a fork': {
    repo: { owner: 'DysektAI', repo: 'TarkovTracker' },
    pr: { head: { repo: { full_name: 'DysektAI/TarkovTracker' } } },
  },
  'a synchronize event': { action: 'synchronize' },
  'a reopen event': { action: 'reopened' },
})) {
  test(`no API calls for ${reason}`, async () => {
    assert.deepEqual(await run(input), []);
  });
}
