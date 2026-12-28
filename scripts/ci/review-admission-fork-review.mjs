import { allPages, requirePrIdentity } from './review-admission-api.mjs';
import {
  recoverMergedReview,
  repositoryIdentity,
  requireRecoverySource,
  sameRepository,
} from './review-admission-merged-review.mjs';
import { requireEvidence } from './review-admission-policy.mjs';
// For review events on fork PRs, GitHub links no pull request and reports the base repository as
// head_repository. head_branch and head_sha still name the fork's head. If the run does name a
// fork, only that fork can match.
function forkSource(repository, run) {
  if (!repositoryIdentity(repository) || repository.id === run.repository.id) return false;
  return [run.repository, repository].some((source) => sameRepository(run.head_repository, source));
}
function sameHead(pr, run) {
  return pr.head?.ref === run.head_branch && pr.head?.sha === run.head_sha;
}
function requireForkTarget(pr, context, run, expected) {
  requirePrIdentity(pr, context.repo);
  requireEvidence(
    [
      Number.isSafeInteger(pr.number),
      pr.number > 0,
      pr.number === expected.number,
      pr.url === `${run.repository.url}/pulls/${pr.number}`,
      sameRepository(pr.base.repo, run.repository),
      forkSource(pr.head.repo, run),
      sameRepository(pr.head.repo, expected.head.repo),
      sameHead(pr, run),
      pr.state === 'open',
    ].every(Boolean),
    'Fork review signal PR identity mismatch.'
  );
}
// The signal only selects which PR to recheck. Admission rereads all live evidence for it.
export async function unlinkedReviewTarget(github, context, run) {
  requireRecoverySource(context, run);
  const open = await allPages(github, github.rest.pulls.list, {
    ...context.repo,
    state: 'open',
    base: 'main',
  });
  const matches = open.filter((pr) => sameHead(pr, run));
  if (!matches.some((pr) => forkSource(pr.head.repo, run))) {
    return recoverMergedReview(github, context, run);
  }
  requireEvidence(matches.length === 1, 'Fork review signal matches several open PRs.');
  const [candidate] = matches;
  requireForkTarget(candidate, context, run, candidate);
  const { data: current } = await github.rest.pulls.get({
    ...context.repo,
    pull_number: candidate.number,
  });
  requireForkTarget(current, context, run, candidate);
  return { number: current.number };
}
