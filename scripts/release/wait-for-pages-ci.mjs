import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { mainCiState } from './release-gate.mjs';
const repo = { owner: 'tarkovtracker-org', repo: 'TarkovTracker' };
const repository = { id: 1098874862 };
const shaPattern = /^[a-f0-9]{40}$/;
function isProductionPages(env) {
  if (env.CF_PAGES !== '1') return false;
  if (!env.CF_PAGES_BRANCH) throw new Error('Cloudflare Pages branch is missing.');
  return env.CF_PAGES_BRANCH === 'main';
}
function productionSha(env) {
  if (!shaPattern.test(env.CF_PAGES_COMMIT_SHA)) {
    throw new Error('Cloudflare Pages production commit SHA is missing or invalid.');
  }
  return env.CF_PAGES_COMMIT_SHA;
}
// Public, read-only workflow metadata is enough. The Pages builder needs no new credential.
class AccessDenied extends Error {}
function workflowRuns(fetchImpl) {
  return async ({ branch, head_sha, per_page }) => {
    const url = new URL(
      'https://api.github.com/repos/tarkovtracker-org/TarkovTracker/actions/workflows/ci.yml/runs'
    );
    url.search = new URLSearchParams({ branch, head_sha, per_page });
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if ([403, 429].includes(response.status)) {
      throw new AccessDenied('GitHub Actions API denied access: HTTP ' + response.status);
    }
    if (!response.ok) throw new Error('GitHub Actions API returned HTTP ' + response.status + '.');
    const data = await response.json();
    if (data.total_count !== data.workflow_runs.length) throw new Error('Incomplete CI results.');
    return { data };
  };
}
async function readCiState(evidence, log) {
  try {
    return await mainCiState(evidence);
  } catch (error) {
    if (error instanceof AccessDenied) throw error;
    log('Cannot read main CI evidence: ' + error.message);
    return { run: null, problem: 'Main CI evidence is unavailable.' };
  }
}
export async function waitForPagesCi({
  env = process.env,
  fetchImpl = globalThis.fetch,
  wait = delay,
  log = console.log,
} = {}) {
  if (!isProductionPages(env)) return;
  const sha = productionSha(env);
  const github = { rest: { actions: { listWorkflowRuns: workflowRuns(fetchImpl) } } };
  const context = { repo, payload: { repository } };
  const evidence = { github, context, sha };
  log('Waiting for main CI before publishing Pages commit ' + sha + '.');
  for (const pause of [0, 120_000, 120_000, 120_000]) {
    await wait(pause);
    if (await passed(evidence, log)) return;
  }
  throw new Error(
    'Timed out waiting for main CI for Pages commit ' + sha + '. Retry after CI is green.'
  );
}
async function passed(evidence, log) {
  const { run, problem } = await readCiState(evidence, log);
  if (!problem) {
    log('Main CI passed for Pages commit ' + evidence.sha + ' in run ' + run.id + '.');
    return true;
  }
  if (run?.status === 'completed') {
    throw new Error('Latest main CI blocked Pages (' + run.conclusion + '). ' + problem);
  }
  return false;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await waitForPagesCi().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
