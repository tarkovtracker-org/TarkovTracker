import {
  codexCommentReview,
  codeRabbitCommentReview,
  codeRabbitOutstandingFindings,
} from './review-admission-coderabbit.mjs';
// This policy is loaded from trusted main, never from a candidate checkout.
export const CONTEXT = 'Review Admission';
export const SHA = /^[0-9a-f]{40}$/;
export const CROWDIN_REPOSITORY = Object.freeze({
  full_name: 'tarkovtracker-org/TarkovTracker',
  id: 1098874862,
});
export function isCrowdinRepository(repository) {
  return [
    repository?.full_name === CROWDIN_REPOSITORY.full_name,
    repository?.id === CROWDIN_REPOSITORY.id,
  ].every(Boolean);
}
// Deliberately pinned: new locale codes require an explicit review of exemption scope. A code may
// be listed before the app loads it (`tr` is a Crowdin target awaiting translations).
const CROWDIN_TRANSLATIONS = new Set(
  ['cs', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pl', 'pt', 'ru', 'tr', 'uk', 'zh'].map(
    (code) => `app/locales/${code}.json`
  )
);
function translationFile(file) {
  return [
    CROWDIN_TRANSLATIONS.has(file.filename),
    ['added', 'modified'].includes(file.status),
    !file.previous_filename,
    SHA.test(file.sha ?? ''),
  ].every(Boolean);
}
function completeFiles(pr, files) {
  if (!Array.isArray(files)) return false;
  return [
    files.length > 0,
    files.length <= 300,
    files.length === pr.changed_files,
    new Set(files.map((file) => file.filename)).size === files.length,
    files.every(translationFile),
  ].every(Boolean);
}
function sourceBranch(branch, ref) {
  if (!branch) return false;
  return [isCrowdinRepository(branch.repo), branch.ref === ref, SHA.test(branch.sha)].every(
    Boolean
  );
}
function botAuthor(user) {
  if (!user) return false;
  return [user.id === 41898282, user.type === 'Bot', user.login === 'github-actions[bot]'].every(
    Boolean
  );
}
/** Bot names, titles and labels alone never select the exemption. */
function crowdinSource(pr) {
  return [
    botAuthor(pr.user),
    sourceBranch(pr.head, 'locales'),
    sourceBranch(pr.base, 'main'),
  ].every(Boolean);
}
export function crowdinCandidate(pr, files) {
  return [
    pr.state === 'open',
    pr.draft === false,
    crowdinSource(pr),
    completeFiles(pr, files),
  ].every(Boolean);
}
export const INDEPENDENT_REVIEW_REQUIRED = 'Completed exact-head independent review is required.';
export const SENSITIVE_APPROVAL_REQUIRED =
  'Sensitive change needs exact-head collaborator approval.';
const PROVIDERS = Object.freeze([
  {
    name: 'CodeRabbit',
    botId: 136622811,
    appId: 347564,
    summary: /\*\*Actionable comments posted: \d+\*\*/,
  },
  {
    name: 'Cubic',
    botId: 191113872,
    appId: 1082092,
    summary: /<!-- cubic:review-summary:start -->[\s\S]+<!-- cubic:review-summary:end -->/,
  },
]);
class AdmissionDenied extends Error {}
export class AdmissionPending extends Error {}
// An expected policy hold (draft or closed PR, missing review, open findings, missing sensitive approval).
// It still denies and fails the published status; only the controller run itself may succeed.
export class AdmissionHeld extends AdmissionDenied {}
export function requireEvidence(condition, message) {
  if (!condition) throw new AdmissionDenied(message);
}
// A just-dispatched run can return 404 briefly before the API shows it. Treat that as pending so
// the caller's bounded poll retries; every other read failure stays fatal.
export function pendingWhileMissing(read) {
  try {
    return read();
  } catch (error) {
    if (/\(HTTP 404\)/.test(String(error?.stderr)))
      throw new AdmissionPending('Admission run is not visible yet.');
    throw error;
  }
}
function requirePolicy(condition, message) {
  if (!condition) throw new AdmissionHeld(message);
}
// Changes that need exact-head review and approval. Everything else is gated by CI alone.
// Keep this list in step with the sensitive-area table in docs/merge-queue-rollout.md.
const SENSITIVE_LOCATIONS = [
  // Database: migrations, RLS, SQL functions, Edge Functions and their tests.
  /^(?:supabase|workers|shared)\//,
  // The gate itself, trusted previews, production operations, and the scheduled data pipeline.
  /^\.github\//,
  /^scripts\/(?:ci|ops|precompute|preview|production|release|codex-review|checks|signed-in)\//,
  /^scripts\/workflow-tests\/review-admission[^/]*\.mjs$/,
  /(?:^|\/)(?:AGENTS|CLAUDE|SECURITY|code_review)\.md$/,
  /^docs\/(?:code-review|workflow-automation|merge-queue-rollout)\.md$/,
  /^(?:nuxt|eslint|vitest|commitlint)\.config\.[^/]+$/,
  /^(?:tsconfig\.json|\.fallowrc\.json|\.releaserc\.json|\.gitleaksignore|\.coderabbit\.yaml|socket\.yml)$/,
  /^patches\//,
  /(?:^|\/)wrangler[^/]*\.(?:toml|jsonc?)$/,
  // Dependency manifests, unless proven safe below: an upgrade can reach auth, database or billing.
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc)$/,
  // Access checks and supporter entitlements whose names carry no sensitive word.
  /^app\/server\/middleware\//,
  /^app\/middleware\/(?:auth|admin)\.ts$/,
  /^app\/server\/.*supporter/i,
  /^app\/server\/api\/(?:profile|security|team|streamer|tarkov-dev)\//,
  /^app\/server\/utils\/(?:requestIdentity|tarkovAccessConfig|sharedEdgeStore|sharedProfile[^/]*|serveProfileShell|seasonalPerks)\.ts$/,
  /^app\/stores\/(?:team\/|useTeamStore\.ts$|useSystemStore\.ts$)/,
  /^app\/utils\/(?:teamMemberships|seasonalPerks|profile|profileHandle|csp)\.ts$/,
  /^app\/features\/team\/(?:useTeamInviteLink\.ts|TeamDangerZone\.vue|TeamVisibilitySwitch\.vue)$/,
  // Server code that uses the admin database key. A workflow test scans for new ones.
  /^app\/server\/routes\/_internal\//,
  /^app\/server\/api\/twitch\/config\.get\.ts$/,
  /^app\/server\/utils\/(?:gameModeSeason|tarkovCachePurge)\.ts$/,
  // Where user progress is stored, merged, migrated and synced.
  /^app\/stores\/(?:tarkov\/|progress\/|progressState\.ts$|useProgress\.ts$|useTarkov\.ts$|useEftLogLiveSyncStore\.ts$|useActionHistoryStore\.ts$)/,
  /^app\/utils\/(?:backup\/|storyline\/migration\.ts$|eft-logs\/|stash-import\/)/,
  /^app\/composables\/(?:useAppInitialization|useDataBackup|useGameModeSwitch|useSupporter|useSupporterActivity|useOwnProfileHandle)\.ts$/,
  /^app\/utils\/(?:storage\/|(?:clientStorage|preferencesStorage|progressSanitizers|storageKeys|userScopedStorage)\.ts$)/,
  /^app\/features\/(?:settings\/useEftLogsImport|stash-import\/useStashImport|profile\/usePublishedProfileAppearance)\.ts$/,
  /^app\/plugins\/(?:[^/]*storage[^/]*|01\.pinia\.client|zz\.preferences-sync\.client)\.ts$/,
];
const SENSITIVE_WORD =
  /^(?:o?auth|authentication|authorization|login|sessions?|permissions?|tokens?|credentials?|secrets?|accounts?|admin|turnstile|supabase|billing|payments?|stripe|entitlements?)$/;
// Sensitive words in a test or document name do not change what ships. Locations still apply.
const NAME_EXEMPT =
  /\.md$|^app\/locales\/|(?:^|\/)__tests__\/|\.(?:test|spec)\.[cm]?[jt]s$|^scripts\/workflow-tests\//;
/** Splits a path into lowercase words: `useOAuthLogin.ts` yields `use`, `oauth`, `login`, `ts`. */
function pathWords(path) {
  return path
    .replaceAll('OAuth', 'Oauth')
    .replaceAll(/([a-z\d])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, '$1$3 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/);
}
function sensitiveName(path) {
  return !NAME_EXEMPT.test(path) && pathWords(path).some((word) => SENSITIVE_WORD.test(word));
}
function sensitivePath(path) {
  return SENSITIVE_LOCATIONS.some((location) => location.test(path)) || sensitiveName(path);
}
/** A change is sensitive when any current or previous path is in a sensitive area. */
export function classifyRisk(files, metadataSafe = false) {
  requireEvidence(Array.isArray(files), 'Changed files must be a list.');
  requireEvidence(files.length > 0, 'Complete changed files are required.');
  const paths = files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean));
  if (metadataSafe && files.every(safeMetadataFile)) return { sensitive: false, paths };
  return { sensitive: paths.some(sensitivePath), paths };
}
function safeMetadataFile(file) {
  return [
    file.status === 'modified',
    !file.previous_filename,
    ['package.json', 'pnpm-lock.yaml', 'CHANGELOG.md'].includes(file.filename),
  ].every(Boolean);
}
function latestReviews(reviews) {
  const latest = new Map();
  for (const review of reviews) keepLatestReview(latest, review);
  return [...latest.values()];
}
function keepLatestReview(latest, review) {
  if (!['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) return;
  if (!review.user?.id) return keepAnonymousRequest(latest, review);
  keepLatestUserReview(latest, review);
}
function keepAnonymousRequest(latest, review) {
  if (review.state === 'CHANGES_REQUESTED') latest.set(review, review);
}
function keepLatestUserReview(latest, review) {
  const old = latest.get(review.user.id);
  if (!old || review.id > old.id) latest.set(review.user.id, review);
}
function providerReview(review, provider, head) {
  return [
    review.user?.id === provider.botId,
    review.user?.type === 'Bot',
    review.commit_id === head,
    ['APPROVED', 'COMMENTED'].includes(review.state),
    Boolean(review.submitted_at),
    provider.summary.test(review.body ?? ''),
  ].every(Boolean);
}
function providerChecks(checks, provider, head) {
  const own = checks.filter((check) => check.app?.id === provider.appId);
  return own.every((check) =>
    [
      check.head_sha === head,
      check.status === 'completed',
      ['success', 'neutral'].includes(check.conclusion),
    ].every(Boolean)
  );
}
function cleanCubicSummary(body) {
  const summaries = [
    ...body.matchAll(
      /<!-- cubic:review-summary:start -->([\s\S]*?)<!-- cubic:review-summary:end -->/g
    ),
  ];
  if (summaries.length !== 1) return false;
  const summary = summaries[0][1]
    .trim()
    .replace(/^<!-- cubic:review-summary:confidence-score:[0-5]\/5 -->\s*/, '');
  const overall = summary.split('\n')[0].trim();
  const clean =
    /^\*\*(?:No issues found|0 issues found|All reported issues were addressed)(?:\*\*(?: across [1-9]\d* files?)?| across [1-9]\d* files?(?: \(changes from recent commits\))?\.?\*\*)$/;
  return [
    clean.test(overall),
    !/\b[1-9]\d* issues? found\b/i.test(body),
    !/^\s*(?:[-*]\s*)?(?:>\s*)?(?:\*\*)?Review skipped\b/im.test(body),
    !/^\s*(?:[-*]\s*)?>\s*\*\*(?:No issues found|0 issues found|All reported issues were addressed)\b/im.test(
      body
    ),
  ].every(Boolean);
}
function zeroOutsideFindings(review, provider) {
  if (provider.name === 'Cubic') return cleanCubicSummary(review.body ?? '');
  // Findings outside the diff have no resolvable GitHub thread; require a clean re-review.
  return /Actionable comments posted: 0\*\*/.test(review.body ?? '');
}
function completedProvider(reviews, checks, head, provider) {
  const review = reviews.findLast((item) => providerReview(item, provider, head));
  if (!review) return null;
  if (
    ![providerChecks(checks, provider, head), zeroOutsideFindings(review, provider)].every(Boolean)
  )
    return null;
  return { provider: provider.name, reviewId: review.id, commit: head };
}
function verifiedProvider(reviews, checks, head, comments) {
  const review = PROVIDERS.map((provider) =>
    completedProvider(reviews, checks, head, provider)
  ).find(Boolean);
  if (review) return review;
  const provider = PROVIDERS[0];
  if (!providerChecks(checks, provider, head)) return null;
  if (conflictingCodeRabbitReview(reviews, head, provider)) return null;
  return codeRabbitCommentReview(comments, head);
}
function conflictingCodeRabbitReview(reviews, head, provider) {
  return reviews.some((review) =>
    [
      review.user?.id === provider.botId,
      review.user?.type === 'Bot',
      review.commit_id === head,
      Boolean(review.body?.trim()),
      !zeroOutsideFindings(review, provider),
    ].every(Boolean)
  );
}
function approvedHuman(review, head, authorId, trusted) {
  if (!review.user) return false;
  return [
    review.state === 'APPROVED',
    review.commit_id === head,
    review.user.type === 'User',
    review.user.id !== authorId,
    trusted.has(review.user.login),
  ].every(Boolean);
}
export const APPROVAL_COMMANDS = ['/approve', '/approve-sensitive'];
/** True when `body` is exactly one approval command naming `head`; surrounding whitespace is ignored. */
export function approvalCommand(body, head) {
  if (typeof body !== 'string') return false;
  return APPROVAL_COMMANDS.some((command) => body.trim() === `${command} ${head}`);
}
function explicitComment(comment, head, trusted) {
  if (!comment.user) return false;
  return [
    comment.user.type === 'User',
    trusted.has(comment.user.login),
    approvalCommand(comment.body, head),
  ].every(Boolean);
}
function requireReady(pr) {
  requireEvidence(SHA.test(pr.head.sha), 'PR head must be immutable.');
  requirePolicy(pr.state === 'open' && !pr.draft, 'PR must be open and ready.');
}
function requireFindingsResolved(threads, reviews) {
  requirePolicy(
    !threads.some((thread) => !thread.isResolved && !thread.isOutdated),
    'Unresolved review findings remain.'
  );
  requirePolicy(
    !reviews.some((review) => review.state === 'CHANGES_REQUESTED'),
    'Changes requested remain.'
  );
}
function requireSensitiveApproval(sensitive, human, approval) {
  if (!sensitive) return;
  requirePolicy(Boolean(human || approval), SENSITIVE_APPROVAL_REQUIRED);
}
function approvalId(human, approval) {
  if (human) return human.id;
  return approval?.id ?? null;
}
function reviewProvider(input) {
  const { pr, checks, reviews, comments } = input;
  return (
    verifiedProvider(reviews, checks, pr.head.sha, comments) ??
    codexCommentReview(comments, pr.head.sha) ??
    exemptProvider(input)
  );
}
function reviewedHead(input, latest) {
  const { pr, trusted } = input;
  requireCrowdinFindingsResolved(input);
  const human = latest.find((review) => approvedHuman(review, pr.head.sha, pr.user.id, trusted));
  const provider = reviewProvider(input);
  requirePolicy(
    Boolean(provider || human || adminReview(input.adminAttestation, pr.head.sha)),
    reviewRequirement(input)
  );
  return { human, provider };
}
function reviewRequirement(input) {
  return crowdinCandidate(input.pr, input.files)
    ? 'Trusted Crowdin validation for this exact head is required; rerun Crowdin Sync on main.'
    : INDEPENDENT_REVIEW_REQUIRED;
}
function outstandingProviderFinding(review, head) {
  const provider = PROVIDERS.find((item) => item.botId === review.user?.id);
  if (!provider) return false;
  return [
    review.user.type === 'Bot',
    review.commit_id === head,
    Boolean(review.submitted_at),
    ['APPROVED', 'COMMENTED'].includes(review.state),
    /(?:Actionable comments posted|Outside diff range comments)\s*[:(]\s*\*{0,2}0*[1-9]\d*|\b0*[1-9]\d* (?:issues?|findings?) (?:found|remain)\b/i.test(
      review.body ?? ''
    ),
  ].every(Boolean);
}
function currentCrowdinProof(proof, head) {
  if (!proof) return false;
  return [
    proof.commit === head,
    proof.provider === 'crowdin-policy',
    proof.kind === 'review-exempt',
  ].every(Boolean);
}
function crowdinExemption(input) {
  if (!crowdinCandidate(input.pr, input.files)) return null;
  const proof = input.crowdinSafe;
  if (!currentCrowdinProof(proof, input.pr.head.sha)) return null;
  return proof;
}
/**
 * Generated release version PRs change only the manifest version and CHANGELOG, authored by
 * GitHub Actions on a canonical `wip/release-*` branch (review-admission-release.mjs). No review
 * provider covers them, so they are exempt; threads, changes requested and queue proof still apply.
 */
function exemptProvider(input) {
  return crowdinExemption(input) ?? releaseExemption(input);
}
function releaseExemption(input) {
  if (!input.releaseSafe) return null;
  return { provider: 'release-policy', kind: 'review-exempt', commit: input.pr.head.sha };
}
function latestCleanProviderReview(reviews, checks, head, provider) {
  if (!providerChecks(checks, provider, head)) return null;
  return reviews.findLast((review) =>
    [providerReview(review, provider, head), zeroOutsideFindings(review, provider)].every(Boolean)
  );
}
function providerStillHasFindings(input, provider) {
  const own = input.reviews
    .filter((review) => review.user?.id === provider.botId)
    .toSorted((a, b) => a.id - b.id);
  const finding = own.findLast((review) => outstandingProviderFinding(review, input.pr.head.sha));
  if (!finding) return false;
  const clean = latestCleanProviderReview(own, input.checks, input.pr.head.sha, provider);
  return !clean || clean.id <= finding.id;
}
function requireCrowdinFindingsResolved(input) {
  if (!crowdinCandidate(input.pr, input.files)) return;
  requirePolicy(
    !PROVIDERS.some((provider) => providerStillHasFindings(input, provider)),
    'Substantive provider findings remain.'
  );
  requirePolicy(
    !codeRabbitOutstandingFindings(input.comments, input.pr.head.sha),
    'Substantive provider findings remain.'
  );
}
function positiveReviewId(value) {
  return [Number.isSafeInteger(value), value > 0].every(Boolean);
}
function adminReview(review, head) {
  if (!review) return null;
  return [
    review.provider === 'admin-attestation',
    review.commit === head,
    positiveReviewId(review.actorId),
    positiveReviewId(review.reviewId),
  ].every(Boolean)
    ? review
    : null;
}
function humanReview(human, head) {
  return human ? { provider: 'human', reviewId: human.id, commit: head } : null;
}
/** Ordinary changes need no review: threads, requested changes and required CI still gate them. */
function ordinaryDecision(input) {
  const head = input.pr.head.sha;
  return {
    approved: true,
    risk: 'low',
    // Stable across later bot reviews and comments, so the published receipt keeps matching.
    review: releaseExemption(input) ?? {
      provider: 'ordinary-policy',
      kind: 'review-exempt',
      commit: head,
    },
    sensitiveApprovalId: null,
  };
}
function reviewedDecision(input, latest, sensitive) {
  const { pr, comments, trusted } = input;
  const { human, provider } = reviewedHead(input, latest);
  const approval = comments.findLast((comment) => explicitComment(comment, pr.head.sha, trusted));
  requireSensitiveApproval(sensitive, human, approval);
  return {
    approved: true,
    risk: sensitive ? 'sensitive' : 'low',
    review: provider ?? humanReview(human, pr.head.sha) ?? input.adminAttestation,
    sensitiveApprovalId: approvalId(human, approval),
  };
}
export function admissionDecision(input) {
  const { pr, files, threads, reviews } = input;
  requireReady(pr);
  const latest = latestReviews(reviews);
  requireFindingsResolved(threads, latest);
  const { sensitive } = classifyRisk(
    files,
    [input.dependencySafe, input.releaseSafe].some(Boolean)
  );
  // A canonical Crowdin sync may use its validated proof, but malformed scope or a
  // missing receipt must never fall through to the ordinary exemption.
  if (crowdinSource(pr)) {
    return reviewedDecision(input, latest, sensitive || !crowdinExemption(input));
  }
  if (sensitive) return reviewedDecision(input, latest, true);
  return ordinaryDecision(input);
}
