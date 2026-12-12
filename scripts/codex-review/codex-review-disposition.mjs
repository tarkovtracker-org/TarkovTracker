import { createHash, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isSecurity } from './codex-review-state.mjs';
const BOT = 'chatgpt-codex-connector[bot]';
const FULL_SHA = /^[0-9a-f]{40}$/i;
const FULL_SHA256 = /^[0-9a-f]{64}$/;
const MAX_ACTIVITY_PAGES = 20;
const REQUEST_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const ALLOWED_ACTIVITY_TYPES = new Set([
  'branch_creation',
  'push',
  'force_push',
  'pr_merge',
  'merge_queue_merge',
]);
const prefix = (repo, pr) => `${repo.replaceAll('/', '_')}-${pr}-`.toLowerCase();
const digest = (body) => createHash('sha256').update(body).digest('hex');
const matchesPattern = (pattern, value) => typeof value === 'string' && pattern.test(value);
const isPlainObject = (value) => Boolean(value) && typeof value === 'object';
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;
function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Could not parse ${label} returned by gh`);
  }
}
function isPositiveSafeId(value) {
  return Number.isSafeInteger(value) && value > 0;
}
function validateReceiptShape(receipt, name) {
  if (!isPlainObject(receipt)) throw new Error(`Invalid historical disposition receipt: ${name}`);
  const valid = [
    receipt.version === 1,
    isPositiveSafeId(receipt.commentId),
    isPositiveSafeId(receipt.activityId),
    matchesPattern(FULL_SHA, receipt.sha),
    isNonEmptyString(receipt.branch),
    Number.isFinite(Date.parse(String(receipt.createdAt))),
    matchesPattern(FULL_SHA256, receipt.bodyHash),
  ];
  if (!valid.every(Boolean)) {
    throw new Error(`Invalid historical disposition receipt: ${name}`);
  }
}
function readReceipts(directory, repo, pr) {
  const expectedPrefix = prefix(repo, pr);
  let files;
  try {
    files = readdirSync(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return files
    .filter((name) => name.toLowerCase().startsWith(expectedPrefix) && name.endsWith('.json'))
    .map((name) => {
      const receipt = parseJson(readFileSync(join(directory, name), 'utf8'), `receipt ${name}`);
      validateReceiptShape(receipt, name);
      return receipt;
    });
}
function originalUntaggedRequest(comment) {
  return [
    REQUEST_ASSOCIATIONS.has(comment.author_association),
    comment.user?.type === 'User',
    comment.updated_at === comment.created_at,
    /^@codex[ \t]+review[ \t\r\n]*$/i.test(comment.body ?? ''),
  ].every(Boolean);
}
function isAuthenticatedBotReview(review) {
  const user = review.user ?? {};
  return [user.login === BOT, user.type === 'Bot', review.state !== 'PENDING'].every(Boolean);
}
function completedFormalReview(review, sha, requestedAt) {
  const body = review.body ?? '';
  const submittedAt = Date.parse(review.submitted_at);
  return [
    isAuthenticatedBotReview(review),
    String(review.commit_id).toLowerCase() === sha,
    /^#{1,3}\s+.*Codex Review/im.test(body),
    !isSecurity(body),
    Number.isFinite(submittedAt) && submittedAt >= requestedAt,
  ].every(Boolean);
}
function validateCommand(comments, receipt) {
  const comment = comments.find((item) => item.id === receipt.commentId);
  if (!comment) throw new Error('Historical request is missing');
  if (!originalUntaggedRequest(comment)) {
    throw new Error('Historical request is edited or not an untagged trusted command');
  }
  const matches = [
    comment.created_at === receipt.createdAt,
    digest(comment.body) === receipt.bodyHash,
  ];
  if (!matches.every(Boolean)) {
    throw new Error('Historical request no longer matches its disposition receipt');
  }
  return comment;
}
function validateEditMetadata(node, command) {
  const matches = [
    node.id === command.node_id,
    node.body === command.body,
    node.createdAt === command.created_at,
    node.lastEditedAt === null,
  ];
  if (!matches.every(Boolean)) {
    throw new Error('Historical request is edited or its live edit metadata is unavailable');
  }
}
function validateUneditedCommand(context, command) {
  if (!command.node_id) throw new Error('Historical request has no GitHub node identity');
  const query = 'query($id:ID!){node(id:$id){... on IssueComment{id body createdAt lastEditedAt}}}';
  const response = parseJson(
    context.runGh(['api', 'graphql', '-f', `query=${query}`, '-f', `id=${command.node_id}`]),
    'historical request GraphQL state'
  );
  validateEditMetadata(response.data?.node ?? {}, command);
}
function validateCompletion(reviews, receipt) {
  const requestedAt = Date.parse(receipt.createdAt);
  if (!reviews.some((review) => completedFormalReview(review, receipt.sha, requestedAt))) {
    throw new Error(
      'Historical request has no authenticated later exact-SHA formal code-review completion'
    );
  }
}
function checkBranchMatch(branch, expectedBranch) {
  if (expectedBranch && branch !== expectedBranch) {
    throw new Error('Pull request branch changed since historical disposition receipt');
  }
}
function checkHeadMetadata(head) {
  if (!isNonEmptyString(head.ref) || !matchesPattern(FULL_SHA, head.sha)) {
    throw new Error('Pull request branch metadata is missing or invalid');
  }
}
function extractRepoId(repo) {
  return repo && isPositiveSafeId(repo.id) ? repo.id : null;
}
function validateSameRepoPull(context, pull, expectedBranch) {
  const head = pull.head ?? {};
  const headRepo = head.repo?.full_name?.toLowerCase();
  if (headRepo !== context.repo) {
    throw new Error('Historical request disposition does not support fork pull requests');
  }
  checkHeadMetadata(head);
  checkBranchMatch(head.ref, expectedBranch);
  return { branch: head.ref, headSha: head.sha.toLowerCase(), repoId: extractRepoId(head.repo) };
}
const ALLOWED_ACTIVITY_PARAMS = new Set([
  'ref',
  'per_page',
  'after',
  'direction',
  'time_period',
  'actor',
]);
function isActivityEndpointPath(pathname, expectedRepo, expectedRepoId) {
  const lower = pathname.toLowerCase();
  if (lower === `/repos/${expectedRepo}/activity`) return true;
  return isPositiveSafeId(expectedRepoId) && lower === `/repositories/${expectedRepoId}/activity`;
}
function hasSingleParam(searchParams, name, expected) {
  const values = searchParams.getAll(name);
  return values.length === 1 && values[0] === expected;
}
function hasValidActivityQuery(searchParams, expectedRef) {
  const keys = [...searchParams.keys()];
  return [
    hasSingleParam(searchParams, 'ref', expectedRef),
    hasSingleParam(searchParams, 'per_page', '100'),
    searchParams.getAll('after').length === 1,
    isNonEmptyString(searchParams.get('after')),
    keys.every((key) => ALLOWED_ACTIVITY_PARAMS.has(key)),
  ].every(Boolean);
}
function parseActivityUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('GitHub activity pagination returned an invalid Link URL');
  }
  if (parsed.origin !== 'https://api.github.com') {
    throw new Error('GitHub activity pagination returned an untrusted Link origin');
  }
  return parsed;
}
function parseNextPath(rawUrl, expectedRepo, expectedRepoId, expectedRef) {
  const parsed = parseActivityUrl(rawUrl);
  if (!isActivityEndpointPath(parsed.pathname, expectedRepo, expectedRepoId)) {
    throw new Error('GitHub activity pagination left the repository activity endpoint');
  }
  if (!hasValidActivityQuery(parsed.searchParams, expectedRef)) {
    throw new Error('GitHub activity pagination changed branch scope or cursor parameters');
  }
  return `${parsed.pathname.slice(1)}${parsed.search}`;
}
function nextLinkFromPart(part, expectedRepo, expectedRepoId, expectedRef) {
  const match = part.match(/<([^>]+)>\s*;\s*([^]*)/);
  if (!match) return null;
  const params = match[2].split(';').map((segment) => segment.trim().toLowerCase());
  return params.includes('rel="next"')
    ? parseNextPath(match[1], expectedRepo, expectedRepoId, expectedRef)
    : null;
}
function parseNextLink(headers, expectedRepo, expectedRepoId, expectedRef) {
  const linkLine = headers.match(/^link:\s*(.+)$/im)?.[1];
  if (!linkLine) return null;
  return (
    linkLine
      .split(',')
      .map((part) => nextLinkFromPart(part, expectedRepo, expectedRepoId, expectedRef))
      .find(Boolean) ?? null
  );
}
function parseActivityResponse(raw, expectedRepo, expectedRepoId, expectedRef) {
  const normalized = raw.replaceAll('\r\n', '\n');
  const separator = normalized.indexOf('\n\n');
  if (separator === -1) throw new Error('GitHub activity response lacked HTTP headers');
  const headers = normalized.slice(0, separator);
  const body = normalized.slice(separator + 2);
  const entries = parseJson(body, 'repository activity');
  if (!Array.isArray(entries)) throw new Error('Repository activity response was not an array');
  return { entries, nextPath: parseNextLink(headers, expectedRepo, expectedRepoId, expectedRef) };
}
function isValidActivityEntry(entry, expectedRef, seenIds) {
  if (!isPlainObject(entry)) return false;
  return [
    isPositiveSafeId(entry.id),
    !seenIds.has(entry.id),
    entry.ref === expectedRef,
    ALLOWED_ACTIVITY_TYPES.has(entry.activity_type),
    matchesPattern(FULL_SHA, entry.before),
    matchesPattern(FULL_SHA, entry.after),
    Number.isFinite(Date.parse(String(entry.timestamp))),
  ].every(Boolean);
}
function checkChainContinuity(entry, prev) {
  if (!prev) return;
  if (prev.before !== entry.after) {
    throw new Error('Repository activity chain is not contiguous with current PR head');
  }
  if (entry.at > prev.at) {
    throw new Error('Repository activity timestamps are not ordered newest-first');
  }
}
function validateActivityEntry(rawEntry, expectedRef, seenIds, prev) {
  if (!isValidActivityEntry(rawEntry, expectedRef, seenIds)) {
    throw new Error('Repository activity history contains unsupported or non-contiguous entries');
  }
  seenIds.add(rawEntry.id);
  const entry = {
    id: rawEntry.id,
    before: rawEntry.before.toLowerCase(),
    after: rawEntry.after.toLowerCase(),
    at: Date.parse(rawEntry.timestamp),
  };
  checkChainContinuity(entry, prev);
  return entry;
}
function verifyProvingEntry(entry, receipt, expectedActivityId) {
  if (entry.after !== receipt.sha) {
    throw new Error(
      'Historical request head is unproven: branch activity shows a different commit at request time'
    );
  }
  if (expectedActivityId !== null && entry.id !== expectedActivityId) {
    throw new Error('Repository activity entry no longer matches its disposition receipt');
  }
  return entry;
}
function checkEntryOrder(entry, state) {
  if (!state.prev && entry.after !== state.headSha) {
    throw new Error('Repository activity head does not match current PR head');
  }
  if (entry.at === state.requestTime) {
    throw new Error('Repository activity timestamp ties the historical request timestamp');
  }
}
function stepActivityEntry(rawEntry, state, receipt, expectedActivityId) {
  const entry = validateActivityEntry(rawEntry, state.expectedRef, state.seenIds, state.prev);
  checkEntryOrder(entry, state);
  if (entry.at < state.requestTime) {
    return verifyProvingEntry(entry, receipt, expectedActivityId);
  }
  state.prev = entry;
  return null;
}
function walkActivityPage(entries, state, receipt, expectedActivityId) {
  for (const rawEntry of entries) {
    const matched = stepActivityEntry(rawEntry, state, receipt, expectedActivityId);
    if (matched) return matched;
  }
  return null;
}
function fetchActivityPage(context, endpoint, visited, expectedRepoId, expectedRef) {
  if (visited.has(endpoint)) throw new Error('Repository activity pagination looped');
  visited.add(endpoint);
  return parseActivityResponse(
    context.runGh(['api', '--include', endpoint]),
    context.repo,
    expectedRepoId,
    expectedRef
  );
}
function verifyActivityHistory(context, receipt, expectedActivityId = null) {
  const { branch, headSha, repoId } = validateSameRepoPull(context, context.pull, receipt.branch);
  const expectedRef = `refs/heads/${branch}`;
  let endpoint = `repos/${context.repo}/activity?ref=${encodeURIComponent(expectedRef)}&per_page=100`;
  const visited = new Set();
  const state = {
    expectedRef,
    headSha,
    requestTime: Date.parse(receipt.createdAt),
    seenIds: new Set(),
    prev: null,
  };
  for (let page = 0; page < MAX_ACTIVITY_PAGES && endpoint; page++) {
    const { entries, nextPath } = fetchActivityPage(
      context,
      endpoint,
      visited,
      repoId,
      expectedRef
    );
    const matched = walkActivityPage(entries, state, receipt, expectedActivityId);
    if (matched) return matched;
    endpoint = nextPath;
  }
  throw new Error('Repository activity history is incomplete or exceeds the bounded page limit');
}
function validateReceipt(context, inputs, receipt) {
  const normalizedReceipt = { ...receipt, sha: String(receipt.sha).toLowerCase() };
  if (!FULL_SHA.test(normalizedReceipt.sha)) throw new Error('Historical request needs a full SHA');
  const command = validateCommand(inputs.comments, normalizedReceipt);
  validateUneditedCommand(context, command);
  validateCompletion(inputs.reviews, normalizedReceipt);
  verifyActivityHistory(context, normalizedReceipt, normalizedReceipt.activityId);
}
function newReceipt(context, inputs) {
  const comment = inputs.comments.find((item) => item.id === context.retireRequest);
  if (!comment) throw new Error('Historical review request was not found');
  const sha = String(context.requestSha).toLowerCase();
  if (!FULL_SHA.test(sha)) throw new Error('Historical request needs a full SHA');
  const { branch } = validateSameRepoPull(context, inputs.pull);
  const draftReceipt = {
    version: 1,
    commentId: comment.id,
    sha,
    branch,
    activityId: 0,
    createdAt: comment.created_at,
    bodyHash: digest(comment.body),
  };
  const command = validateCommand(inputs.comments, draftReceipt);
  validateUneditedCommand(context, command);
  validateCompletion(inputs.reviews, draftReceipt);
  const provingEntry = verifyActivityHistory({ ...context, pull: inputs.pull }, draftReceipt);
  return { ...draftReceipt, activityId: provingEntry.id };
}
/** Publish complete JSON atomically without replacing any existing receipt. */
export function publishReceipt(path, receipt) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(receipt)}\n`, { flag: 'wx', mode: 0o600 });
    linkSync(temporary, path);
  } finally {
    removeTemporary(temporary);
  }
}
function removeTemporary(path) {
  try {
    unlinkSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
function existingReceiptMatch(receipts, context) {
  const existing = receipts.find((receipt) => receipt.commentId === context.retireRequest);
  if (!existing) return false;
  if (existing.sha.toLowerCase() !== String(context.requestSha).toLowerCase()) {
    throw new Error('Historical request already has a disposition receipt for a different SHA');
  }
  return true;
}
function createNewReceipt(context, inputs, directory, receipts) {
  if (!context.retireRequest) return;
  if (existingReceiptMatch(receipts, context)) return;
  const receipt = newReceipt(context, inputs);
  mkdirSync(directory, { recursive: true });
  publishReceipt(
    join(directory, `${prefix(context.repo, context.pr)}${receipt.commentId}.json`),
    receipt
  );
  receipts.push(receipt);
}
function tagRetiredComment(comment, receipts) {
  const receipt = receipts.find((item) => item.commentId === comment.id);
  return receipt
    ? { ...comment, body: `${comment.body}\n<!-- codex-review-request:${receipt.sha} -->` }
    : comment;
}
/** Explicit historical disposition never establishes review completion for a new head. */
export function applyRequestDispositions(context, inputs) {
  const directory = join(context.stateDirectory, 'dispositions');
  const receipts = readReceipts(directory, context.repo, context.pr);
  for (const receipt of receipts) {
    validateReceipt({ ...context, pull: inputs.pull }, inputs, receipt);
  }
  createNewReceipt(context, inputs, directory, receipts);
  if (receipts.length === 0) return inputs;
  return {
    ...inputs,
    comments: inputs.comments.map((comment) => tagRetiredComment(comment, receipts)),
  };
}
