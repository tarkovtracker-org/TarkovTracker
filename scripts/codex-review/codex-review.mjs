#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs as parseOptions } from 'node:util';
import { acquireLock, releaseLock } from './codex-review-lock.mjs';
import { collapseReviewCommands } from './codex-review-collapse.mjs';
import { applyRequestDispositions } from './codex-review-disposition.mjs';
import { classifyState, evidenceShas } from './codex-review-state.mjs';
export { classifyState } from './codex-review-state.mjs';
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const POLL_INTERVAL_MS = 30_000;
function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}
function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  }).trim();
}
function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Could not parse ${label} returned by gh`);
  }
}
function listPages(text, label) {
  try {
    return text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    throw new Error(`${label} pagination returned an unexpected shape`);
  }
}
function readPull(runGh, endpoint) {
  const response = runGh(['api', '--include', endpoint]).replaceAll('\r\n', '\n');
  const [headers, ...body] = response.split('\n\n');
  const serverTime = Date.parse(headers.match(/^date:\s*(.+)$/im)?.[1]);
  if (!Number.isFinite(serverTime)) throw new Error('GitHub response has no valid server Date');
  return { pull: parseJson(body.join('\n\n'), 'pull request'), serverTime };
}
function fetchState(context) {
  const { repo, pr, runGh, intents } = context;
  const prefix = `repos/${repo}`;
  const { pull } = readPull(runGh, `${prefix}/pulls/${pr}`);
  const comments = listPages(
    runGh(['api', '--paginate', '--jq', '.[] | @json', `${prefix}/issues/${pr}/comments`]),
    'issue comments'
  );
  const reviews = listPages(
    runGh(['api', '--paginate', '--jq', '.[] | @json', `${prefix}/pulls/${pr}/reviews`]),
    'pull request reviews'
  );
  const requestedReviewers = parseJson(
    runGh(['api', `${prefix}/pulls/${pr}/requested_reviewers`]),
    'requested reviewers'
  );
  const resolvedShas = resolveEvidence(prefix, evidenceShas(comments, reviews), runGh);
  const { pull: refreshed, serverTime } = readPull(runGh, `${prefix}/pulls/${pr}`);
  const changed = changedSnapshot(pull, refreshed);
  if (changed) return changed;
  const inputs = {
    pull: refreshed,
    comments,
    reviews,
    requestedReviewers,
    intents,
    resolvedShas,
    retryUnavailable: Boolean(context.request && context.retryUnavailable),
  };
  if (context.collapseRequests) collapseReviewCommands(context, inputs);
  const resolvedInputs = applyRequestDispositions(context, inputs);
  context.retireRequest = null;
  context.requestSha = null;
  return classifyState(resolvedInputs, serverTime);
}
function baseOf(pull) {
  return pull.base ?? {};
}
function baseChanged(pull, refreshed) {
  const originalBase = baseOf(pull);
  const refreshedBase = baseOf(refreshed);
  return originalBase.ref !== refreshedBase.ref || originalBase.sha !== refreshedBase.sha;
}
function headRefOf(pull) {
  return pull.head?.ref ?? '';
}
function changedSnapshot(pull, refreshed) {
  if (headOf(pull) !== headOf(refreshed)) {
    return {
      status: 'unknown',
      headSha: headOf(refreshed),
      reason: 'PR head changed while collecting review evidence; inspect the new revision',
    };
  }
  if (headRefOf(pull) !== headRefOf(refreshed)) {
    return {
      status: 'unknown',
      headSha: headOf(refreshed),
      reason: 'PR head branch changed while collecting review evidence; inspect the new branch',
    };
  }
  if (baseChanged(pull, refreshed)) {
    return {
      status: 'unknown',
      headSha: headOf(refreshed),
      reason: 'PR base changed while collecting review evidence; inspect the new target',
    };
  }
  return null;
}
function headOf(pull) {
  return pull.head?.sha ?? '';
}
function resolveEvidence(prefix, shas, runGh) {
  return Object.fromEntries(shas.map((sha) => [sha, resolveCommit(prefix, sha, runGh)]));
}
function resolveCommit(prefix, sha, runGh) {
  const commit = parseJson(runGh(['api', `${prefix}/commits/${sha}`]), 'review commit');
  if (!/^[0-9a-f]{40}$/i.test(commit.sha) || !commit.sha.toLowerCase().startsWith(sha)) {
    throw new Error('GitHub did not uniquely resolve the reviewed commit');
  }
  return commit.sha.toLowerCase();
}
function readIntents(directory, repo, pr) {
  const prefix = `${repo.replaceAll('/', '_')}-${pr}-`.toLowerCase();
  let files;
  try {
    files = readdirSync(directory).filter(
      (name) => name.toLowerCase().startsWith(prefix) && name.endsWith('.json')
    );
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return files.map((name) => {
    const intent = parseJson(readFileSync(join(directory, name), 'utf8'), 'local request intent');
    if (!/^[0-9a-f]{40}$/i.test(intent.sha) || !Number.isFinite(intent.createdAt)) {
      throw new Error(`Invalid request intent file: ${name}`);
    }
    return intent;
  });
}
function persistIntent(directory, repo, pr, sha, createdAt, requestedAt = null) {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, `${repo.replaceAll('/', '_')}-${pr}-${sha}.json`);
  const temporaryPath = `${path}.${process.pid}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify({ repo, pr, sha, createdAt, requestedAt })}\n`, {
    flag: 'wx',
    mode: 0o600,
  });
  renameSync(temporaryPath, path);
  return path;
}
function usage() {
  return 'Usage: node scripts/codex-review/codex-review.mjs PR [--repo owner/name] [--request] [--retry-unavailable] [--collapse-requests] [--wait-seconds N] [--retire-request COMMENT_ID --request-sha SHA]';
}
function parsePositiveSafeId(raw) {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new Error('Historical disposition comment ID must be a positive integer');
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new Error('Historical disposition comment ID must be a positive safe integer');
  }
  return value;
}
function parseFullSha(raw) {
  const sha = raw.toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error('Historical disposition needs a full 40-character SHA');
  }
  return sha;
}
function dispositionOptions(values) {
  const retireRaw = values['retire-request'];
  const shaRaw = values['request-sha'];
  if (retireRaw === undefined && shaRaw === undefined) {
    return { retireRequest: null, requestSha: null };
  }
  validateDispositionFlags(retireRaw, shaRaw, values.request);
  return {
    retireRequest: parsePositiveSafeId(retireRaw),
    requestSha: parseFullSha(shaRaw),
  };
}
function validateDispositionFlags(retireRaw, shaRaw, requestFlag) {
  if (!retireRaw || !shaRaw) {
    throw new Error('Historical disposition requires both --retire-request and --request-sha');
  }
  if (requestFlag) throw new Error('Historical disposition cannot post a review');
}
function validateWait(waitSeconds) {
  if (!Number.isSafeInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > 3600) {
    throw new Error('--wait-seconds must be an integer from 0 to 3600');
  }
}
function validateRepo(repo) {
  if (repo && !/^[^/\s]+\/[^/\s]+$/.test(repo)) throw new Error('--repo must be owner/name');
}
function validatePr(positionals) {
  if (positionals.length !== 1 || !/^[1-9]\d*$/.test(positionals[0])) throw new Error(usage());
  const pr = Number(positionals[0]);
  if (!Number.isSafeInteger(pr)) throw new Error(usage());
  return pr;
}
export function parseArgs(argv) {
  const { values, positionals } = parseOptions({
    args: argv,
    allowPositionals: true,
    options: {
      repo: { type: 'string' },
      request: { type: 'boolean', default: false },
      'retry-unavailable': { type: 'boolean', default: false },
      'collapse-requests': { type: 'boolean', default: false },
      'wait-seconds': { type: 'string', default: '0' },
      'retire-request': { type: 'string' },
      'request-sha': { type: 'string' },
    },
  });
  const waitSeconds = Number(values['wait-seconds']);
  validateWait(waitSeconds);
  validateRepo(values.repo);
  if (values['retry-unavailable'] && !values.request)
    throw new Error('--retry-unavailable requires --request');
  return {
    request: values.request,
    retryUnavailable: values['retry-unavailable'],
    collapseRequests: values['collapse-requests'],
    repo: values.repo ?? null,
    waitSeconds,
    pr: validatePr(positionals),
    ...dispositionOptions(values),
  };
}
function commandRepo(runGh) {
  const value = runGh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
  if (!/^[^/\s]+\/[^/\s]+$/.test(value))
    throw new Error('Could not determine repository owner/name');
  return value;
}
function commonGitDir(runGit) {
  const path = runGit(['rev-parse', '--git-common-dir']);
  return resolve(isAbsolute(path) ? path : join(process.cwd(), path));
}
function outputState(state) {
  const results = {
    clean: 'no findings',
    findings: 'findings recorded',
    unknown: 'findings status unknown',
  };
  if (state.status === 'complete')
    return `Codex review complete for ${state.headSha}: ${results[state.result]}`;
  if (state.status === 'unreviewed') return `No completed Codex review found for ${state.headSha}`;
  return `Codex review ${state.status} for ${state.headSha}: ${state.reason}`;
}
function guardPaths(gitCommon) {
  const stateDirectory = join(gitCommon, 'codex-review-guard');
  return {
    stateDirectory,
    intentDirectory: join(stateDirectory, 'intents'),
    lockPath: join(stateDirectory, 'request.lock'),
  };
}
function dependencies(deps) {
  return {
    runGh: gh,
    runGit: git,
    now: Date.now,
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    warn: (message) => console.warn(message),
    ...deps,
  };
}
function contextFor(options, deps) {
  const repo = (options.repo ?? commandRepo(deps.runGh)).toLowerCase();
  const gitCommon = deps.gitCommonDir ?? commonGitDir(deps.runGit);
  return {
    ...options,
    ...deps,
    repo,
    ...guardPaths(gitCommon),
    collapseRequests: Boolean(options.request || options.collapseRequests),
    minimizedNodes: new Set(),
  };
}
function observe(context) {
  const intents = readIntents(context.intentDirectory, context.repo, context.pr);
  return fetchState({ ...context, intents });
}
function postRequest(context, headSha) {
  const createdAt = context.now();
  persistIntent(context.intentDirectory, context.repo, context.pr, headSha, createdAt);
  const body = `@codex review\n\n<!-- codex-review-request:${headSha} -->`;
  const response = context.runGh([
    'api',
    `repos/${context.repo}/issues/${context.pr}/comments`,
    '--method',
    'POST',
    '-f',
    `body=${body}`,
  ]);
  const posted = parseJson(response, 'posted review request');
  const requestedAt = Date.parse(posted.created_at);
  if (Number.isFinite(requestedAt)) {
    persistIntent(
      context.intentDirectory,
      context.repo,
      context.pr,
      headSha,
      createdAt,
      requestedAt
    );
  }
  context.request = false;
  return {
    status: 'pending',
    headSha,
    reason: 'Codex review requested; completion has not been observed',
  };
}
function lockedRequest(context, previous) {
  const refreshed = observe(context);
  if (refreshed.status !== 'unreviewed') return refreshed;
  if (refreshed.headSha !== previous.headSha) {
    return {
      status: 'unknown',
      headSha: refreshed.headSha,
      reason: 'PR head changed; inspect the new revision before requesting',
    };
  }
  return postRequest(context, refreshed.headSha);
}
function requestOnce(context, state) {
  mkdirSync(context.stateDirectory, { recursive: true });
  const token = acquireLock(context.lockPath);
  if (!token) {
    return {
      status: 'pending',
      headSha: state.headSha,
      reason: 'Shared lock has a live or uncertain owner; inspect before manual recovery',
    };
  }
  try {
    return lockedRequest(context, state);
  } finally {
    releaseLock(context.lockPath, token);
  }
}
function step(context) {
  const state = observe(context);
  if (state.status === 'unreviewed' && context.request) return requestOnce(context, state);
  return state;
}
function shouldStop(state, now, deadline) {
  return (
    ['complete', 'unreviewed', 'unknown', 'unavailable'].includes(state.status) || now >= deadline
  );
}
export async function runGuard(options, deps = {}) {
  const context = contextFor(options, dependencies(deps));
  const deadline = context.now() + options.waitSeconds * 1000;
  while (true) {
    const state = step(context);
    if (shouldStop(state, context.now(), deadline))
      return { ...state, message: outputState(state) };
    await context.sleep(Math.min(POLL_INTERVAL_MS, deadline - context.now()));
  }
}
export function guardExitCode(state) {
  if (state.status === 'complete') return 0;
  return state.status === 'unavailable' ? 3 : 2;
}
async function main(argv) {
  try {
    const result = await runGuard(parseArgs(argv));
    process.stdout.write(`${result.message}\n`);
    process.exitCode = guardExitCode(result);
  } catch (error) {
    process.stderr.write(`Codex review guard failed closed: ${error.message}\n`);
    process.exitCode = 2;
  }
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === pathToFileURL(SCRIPT_PATH).href
) {
  await main(process.argv.slice(2));
}
