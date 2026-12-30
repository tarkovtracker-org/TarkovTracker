import { previewRolloutStart, previewGrant, readPreviewRequest } from './request-authorization.mjs';
export async function dependabotPreviewInput(github, repo, number) {
  const request = await readPreviewRequest(github, repo, number);
  if (!request) return 'authorization=readiness';
  if (!request.enabled) throw new Error('Dependabot preview stopped by a maintainer.');
  return `request_comment_id=${previewGrant(request).commentId}`;
}
/** Automation-owned candidates retain their dedicated dispatchers. */
export function readinessEligible(pull, repo, request) {
  const current = pull ?? {};
  return [
    Number.isFinite(previewRolloutStart()),
    readyPull(current),
    sameRepositoryPull(current, repo),
    ordinaryPull(current) || dependabotPull(current),
    // Any live manual control owns authorization, including a fresh enable after a stop.
    // A queued readiness run must never borrow that grant; only its bound dispatch may resume.
    !request,
  ].every(Boolean);
}
function readyPull(pull) {
  const base = pull.base ?? {};
  return [pull.state === 'open', pull.draft === false, base.ref === 'main'].every(Boolean);
}
function sameRepositoryPull(pull, repo) {
  const head = pull.head ?? {};
  return head.repo?.full_name === `${repo.owner}/${repo.repo}`;
}
// The merge workflow still owns dispatch. This checks the PR author and branch family, not who
// wrote the head commit: a maintainer push to a Dependabot PR stays eligible.
function dependabotPull(pull) {
  return [
    pull.user?.id === 49699333,
    pull.user?.type === 'Bot',
    String(pull.head?.ref).startsWith('dependabot/'),
  ].every(Boolean);
}
function ordinaryPull(pull) {
  const user = pull.user ?? {};
  const head = pull.head ?? {};
  return [
    user.type === 'User',
    user.id !== 49699333,
    !String(head.ref).startsWith('wip/release-'),
    head.ref !== 'locales',
  ].every(Boolean);
}
/** Readiness uses current PR CI, never an independently authorized branch CI dispatch. */
export function assertReadinessCi(run, pull) {
  const snapshots = run.pull_requests ?? [];
  const matching = snapshots.some((item) =>
    [
      item.number === pull.number,
      item.head?.sha === pull.head.sha,
      item.base?.sha === pull.base.sha,
    ].every(Boolean)
  );
  if (run.event !== 'pull_request' || !matching)
    throw new Error('Readiness requires CI for the current PR head and base.');
}
