import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { requireCurrentAdminAttestation } from '../ci/review-admission-attestation.mjs';
import { adapter } from '../ci/review-admission-cli.mjs';
import { AdmissionPending, pendingWhileMissing } from '../ci/review-admission-policy.mjs';
const failure = (stderr) => () => {
  throw Object.assign(new Error('Command failed: gh api'), { stderr });
};
test('a run that is not visible yet stays pending; other read failures stay fatal', () => {
  assert.deepEqual(
    pendingWhileMissing(() => ({ data: { id: 1 } })),
    { data: { id: 1 } }
  );
  assert.throws(
    () => pendingWhileMissing(failure('gh: Not Found (HTTP 404)')),
    (error) => error instanceof AdmissionPending
  );
  for (const stderr of ['gh: Forbidden (HTTP 403)', 'gh: Server Error (HTTP 500)', undefined])
    assert.throws(
      () => pendingWhileMissing(failure(stderr)),
      (error) => !(error instanceof AdmissionPending),
      String(stderr)
    );
});
test('the CLI retries only workflow-run lookups and keeps pending as exit code 2', () => {
  const cli = readFileSync('scripts/ci/review-admission-cli.mjs', 'utf8');
  assert.equal(cli.match(/pendingWhileMissing\(/g)?.length, 1);
  assert.match(cli, /getWorkflowRun: async \(params\) =>\r?\n\s+pendingWhileMissing\(/);
  assert.match(cli, /process\.exitCode = error instanceof AdmissionPending \? 2 : 1;/);
  assert.match(read('scripts/ci/github-ci-gate.sh'), /2\) sleep 5 ;;/);
});
function read(path) {
  return readFileSync(path, 'utf8');
}
test('the CLI verifies the live approval comment and the same admin account', async () => {
  const repo = { owner: 'org', repo: 'tracker' };
  const review = { reviewId: 123, actorId: 7, commit: 'a'.repeat(40) };
  const user = { type: 'User', login: 'owner', id: 7 };
  const comment = { user, body: '/approve ' + review.commit, created_at: 'now', updated_at: 'now' };
  const github = adapter((endpoint) => {
    if (endpoint === 'repos/org/tracker/issues/comments/123') return { data: comment };
    assert.equal(endpoint, 'repos/org/tracker/collaborators/owner/permission');
    return { data: { user, role_name: 'admin' } };
  });
  await requireCurrentAdminAttestation(github, repo, review);
  comment.updated_at = 'later';
  await assert.rejects(requireCurrentAdminAttestation(github, repo, review), /revoked/);
  await assert.rejects(
    requireCurrentAdminAttestation(adapter(failure('gh: Not Found (HTTP 404)')), repo, review),
    /revoked/
  );
  await assert.rejects(
    requireCurrentAdminAttestation(adapter(failure('gh: Forbidden (HTTP 403)')), repo, review),
    { status: 403 }
  );
});
