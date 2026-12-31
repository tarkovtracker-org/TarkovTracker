# Merge queue operations

## Current state

Main requires the native squash queue. The active ruleset `25157234` requires `CI Result` and
`Preview Result` from GitHub Actions (`15368`), plus `Review Admission` from its dedicated App
(`5328610`). It uses `ALLGREEN`, one entry at a time, a 60-minute response timeout, resolved
review threads and no bypass actors. Main ruleset `11256377` still protects deletion and
non-fast-forwards. Strict freshness ruleset `23539975` is disabled, so the policy is `queue`.

The [disabled queue template](../.github/main-merge-queue-ruleset.json) and
[strict freshness template](../.github/main-ci-ruleset.json) are references. Committing them
does not update GitHub.

### Rollback

With explicit authorization, restore strict freshness and read back the live rulesets. Confirm
`strict-queue`, all three required contexts, and review-thread resolution.

```sh
gh api -X PUT repos/tarkovtracker-org/TarkovTracker/rulesets/23539975 -f enforcement=active
```

This rollback keeps the queue active. The strict freshness ruleset alone lacks App-pinned
`Review Admission` and thread resolution. Queue retirement requires a separately approved
replacement that preserves those gates, `CI Result`, and `Preview Result` before disabling
the queue ruleset.

## Review Admission

Trusted main verifies the current PR head and its native queue integration separately. The check
reports on every PR, but it requires review and approval only when a changed file, or the previous
path of a renamed one, is in a sensitive area:

| Sensitive area      | Covers                                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database            | `supabase/`, Worker contracts and shared code                                                                                                                                                                                                                      |
| Sign-in and access  | Files named for auth, login, sessions, permissions, tokens, credentials, secrets, accounts or admin; server middleware, team, shared-profile, access configuration, bot-check and request-identity code; server files that use the admin database key              |
| Billing             | Files named for billing, payments, Stripe or entitlements; server supporter and seasonal entitlement code                                                                                                                                                          |
| User progress       | Progress and team stores; storage, storyline migration, backup and import helpers; progress initialization and mode-switch owners                                                                                                                                  |
| Gate and production | `.github/`, `scripts/ci`, `scripts/ops`, `scripts/precompute`, `scripts/preview`, `scripts/production`, `scripts/release`, check and review scripts, signed-in evidence, review policy docs, root runtime/test/lint config, Wrangler config and dependency patches |
| Dependencies        | `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, except verified Dependabot minor/patch bumps and generated releases                                                                                                                             |

The verified Dependabot exemption compares package records byte for byte, except for the
addition of one unambiguous single-line `deprecated` string to an otherwise byte-identical,
non-sensitive package record. Unsupported record syntax, existing notice edits, new package names,
major or `0.x` minor moves, and changed dependency edges still need review.

A sensitive PR needs both an exact-head review (completed CodeRabbit/Cubic evidence, an independent
collaborator review, or an admin attestation) and exact-head approval. Every other PR is admitted as
`ordinary-policy` / `review-exempt`: required CI and preview are its proof, and it does not wait for
review bots. Only the path decides; patch size and content do not. Tests, locale files and Markdown
are not sensitive by name, but still are inside a sensitive directory. Name matching can flag a
harmless file, which costs one approval. Put new sensitive code under a listed path or name, or add
it to the policy and this table together. A workflow test fails if a server file that uses the admin
database key is not covered.

For every PR, unresolved review threads, changes requested, drafts and unmerged closed PRs hold
admission. A bot finding without a thread does not itself hold an ordinary PR. For sensitive PRs it cannot count as clean provider review; independent human review or an admin attestation remains an alternative. Crowdin retains the stricter substantive-finding hold.
Delayed events for a confirmed completed merge leave statuses untouched. A lingering queue
ref must match the live PR's merge commit exactly. Incomplete evidence still blocks admission.
GitHub links no PR to review events on fork PRs, so the
[fork review resolver](../scripts/ci/review-admission-fork-review.mjs) selects the open PR to
recheck. An unresolved signal fails the run and leaves statuses untouched. The scheduled recovery
sweep does not retry it: the sweep covers only admission jobs that never reached a runner. Recheck
by dispatching `review-admission.yml` with the PR number.
A green provider check alone is insufficient. The authenticated CodeRabbit summary may report a
clean result inline or in its dedicated status section. In both formats, the source and covered
commit IDs must match the current head and the result must report no actionable findings.
Scope and provider provenance are enforced in
[`review-admission-policy.mjs`](../scripts/ci/review-admission-policy.mjs). Crowdin sync PRs keep
their own [validation proof](#crowdin-translation-admission); a canonical sync with malformed scope or missing proof needs independent review and exact-head approval rather than the ordinary exemption.

A policy hold publishes failure on the head and live queue commit while the controller run can
succeed. Integrity, identity and API failures fail the run. Consumers require the successful
App-pinned status, trusted source run and authenticated receipt. Approval edits or deletions
and relevant provider changes re-evaluate live evidence. Obsolete signals cannot authorize a
replacement head or queue entry. [CI and release](systems/ci-and-release.md) owns release promotion
and CI provenance.

### Approval commands

Only sensitive PRs need these commands. Approvals are plain PR comments, read by Review Admission
from trusted main ([`review-admission-attestation.mjs`](../scripts/ci/review-admission-attestation.mjs)). Each is a
single line naming the exact 40-character head; surrounding whitespace is ignored:

```text
/approve <40-character-reviewed-PR-head-SHA>
```

- From a current repository **admin**, in an unedited comment, it is the exact-head **review attestation**: the explicit
  alternative to a completed provider or non-author human review, including when the admin
  authored the PR. It also counts as the sensitive-change approval.
- From any other write collaborator, it is only the sensitive-change approval; the review
  requirement still needs a provider or non-author review.
- `/approve-sensitive <head>` is accepted as the older spelling of the same command.

An attestation never resolves findings, dismisses changes requested, or skips CI, preview,
native queue integration or the App-pinned admission gate. A new head needs a new comment.
Editing or deleting the comment withdraws it: comment edits and deletions wake admission, which
rereads live comments, and receipt consumers (release promotion, Crowdin, Dependabot) recheck the
attesting comment, its unchanged body and the author's current admin role before trusting a
receipt. When a sensitive PR has green CI/preview but admission reports
`Completed exact-head independent review is required.`, ask a non-author write collaborator for an
approving review or post the admin command after reviewing the head. Skipped, rate-limited, and
"no reviewable files" provider results do not count as completed review.

Generated release version PRs (`wip/release-*`, authored by GitHub Actions, changing only the
manifest version and `CHANGELOG.md`, verified by
[`review-admission-release.mjs`](../scripts/ci/review-admission-release.mjs)) are admitted as
`release-policy` / `review-exempt`: no review provider covers them, so requiring one stalled every
release. Threads, changes requested, CI, preview and queue proof still apply, and release
promotion still authenticates its source run receipt.

## Admission publisher provisioning

Generic GitHub Actions identity cannot secure native queue admission: a candidate
workflow can request status-write permission and publish the same context. Receipt validation
protects automation consumers but is not evaluated by GitHub's native merge gate.

Queue activation therefore requires an isolated GitHub App. The reviewable registration
manifest is [`.github/review-admission-app-manifest.json`](../.github/review-admission-app-manifest.json):

- Register an organization-owned App with repository **Commit statuses: write** and implicit
  **Metadata: read** only, webhooks disabled, and install it on this repository alone.
- Create/protect the `review-admission` environment with a custom branch policy allowing only
  the exact `main` branch. Verify a non-main workflow is denied before adding its private key.
- Store `REVIEW_ADMISSION_PRIVATE_KEY` only in that environment. Set the public repository
  variables `REVIEW_ADMISSION_APP_ID`, `REVIEW_ADMISSION_BOT_ID`, and
  `REVIEW_ADMISSION_INSTALLATION_ID` from the verified App/installation identity.
- The trusted publisher validates the App, bot, selected installation and repository before
  minting a short-lived statuses-only token. Candidate jobs never receive that key/token;
  CI, release and queue consumers receive only the public IDs.
- Bot identity is read through the workflow's existing authenticated metadata client, avoiding
  the anonymous API quota. The [publisher implementation](../scripts/ci/review-admission-issuer.mjs)
  owns request deadlines and diagnostic filtering. Inspect the reported rate-limit reset or
  `retry-after` time before retrying a denied run.
- With no App variables, strict-mode head receipts retain their legacy Actions issuer.
  Queue-group admission is denied. Partial configuration or a missing configured key fails
  closed; there is no fallback from a configured App to Actions.

## Queue submitter provisioning

The scoped App submits native queue entries because the job token cannot start merge-group CI. The registration
manifest is [`.github/queue-submitter-app-manifest.json`](../.github/queue-submitter-app-manifest.json):

- Register an organization-owned App with repository **Contents: write** and **Pull requests:
  write** (implicit **Metadata: read**), webhooks disabled, and install it on this repository
  alone. Keep it separate from the statuses-only Review Admission App, so the identity that
  admits a head cannot also submit it.
- Store `QUEUE_SUBMITTER_PRIVATE_KEY` only in the `merge-queue` environment, whose custom branch
  policy allows only `main`. Set the public repository variable `QUEUE_SUBMITTER_APP_ID`.
- [`queue-submitter.mjs`](../scripts/ci/queue-submitter.mjs) verifies the App's selected
  installation for this repository and mints a selected-repository token restricted to this
  repository and those two permissions. [`enqueue-pr-cli.mjs`](../scripts/ci/enqueue-pr-cli.mjs)
  uses it for the guarded PR check, queue-entry query and enqueue mutation, and only the
  submitting step receives the key.
- The submitting steps set `QUEUE_SUBMITTER_REQUIRED=true`: without the App variable and key they
  fail before submitting instead of using the job token. Without that flag (local maintainer
  runs) the helper keeps the inherited `gh` credential. Partial configuration always fails
  closed.

The committed queue template uses admission App ID `0` as an unprovisioned sentinel and stays
**disabled**. Render a disabled, App-pinned candidate only after provisioning:

```sh
node scripts/ci/render-merge-queue-ruleset.mjs <verified-App-ID>
```

The renderer rejects GitHub Actions ID `15368`, zero, bypass actors and active templates.
App/key/environment provisioning is a separate approved credential/access change; committing
these files does not create an App, install it, set a variable, or store a credential.

## Agent lifecycle after activation

Follow [AGENTS.md](../AGENTS.md) for merge authority and review. For an authorized merge, submit
the reviewed SHA using head-pinned auto-merge. For a head with green admission, trusted main can
submit directly through the enqueue helper.

```sh
gh pr merge <PR> --auto --match-head-commit <reviewed-head>
node scripts/ci/enqueue-pr-cli.mjs tarkovtracker-org/TarkovTracker <PR> <reviewed-head>
```

GitHub queues the head after required contexts and threads pass, then checks the queue commit
before squash merge. A changed head requires fresh admission. Report the reviewed SHA, findings, validation and
queue state or blocker. Report `QUEUED` for an observed queue entry and `AUTO-MERGE ON` for a
pending auto-merge request. Actions owns the remaining checks.

### Reusing the queue test reports on main

When the exact merged SHA has a successful full queue run, main can merge the six coverage
reports from its latest attempt instead of rerunning the test matrix. Main still runs the merged
coverage threshold check, its production build and the default-branch security scan. Each
selected report must have its own ID and digest. Missing, expired or ambiguous reports select
fresh tests. If the selected queue evidence changes during validation, the aggregate fails closed
and the main workflow can run again.

### Reusing identical PR validation in the queue

A queue entry usually integrates the same tree its PR already tested: PR CI checks out GitHub's
test merge, and when main has not moved since, the squash queue commit has an identical Git tree.
The queue then reuses that work instead of repeating it
([`scripts/preview/queue-reuse.mjs`](../scripts/preview/queue-reuse.mjs)). Reuse requires all of:

- the live queue ref and its single parent (current main) as for any queue candidate;
- an open, same-repository, non-release member PR named by the canonical queue branch;
- the source CI run is the latest attempt of this repository's `pull_request` CI for that head,
  and every full-validation job in it succeeded. A skipped `Supabase DB` counts only when main's
  classifier finds that the queue commit's change cannot affect the database;
- proof that the source run tested the queue tree. When main's classifier says the queue change
  needs a preview, that is the PR head's newest `Preview Result`: a success from the trusted
  `preview.yml` run on main, with a successful `Publish preview result` job and retained
  `preview-deployment-<head>` evidence whose verified `treeSha` equals the queue tree. When no
  preview is needed, it is GitHub's CodeQL record for that CI attempt, whose test merge commit
  must have the queue tree, the same base and the same PR head.

Main's code decides: the CI `Queue validation reuse` job checks out the default branch into
`.trusted-main` for this lookup, and the preview controller repeats it before publishing. A reused
entry runs only the always-selected jobs (`Lint & Format`, `Systems drift check`, `Security`) and
publishes `Preview Result` on the queue commit pointing at the PR's preview run, with no new
deployment. A change that needs no preview publishes the usual not-applicable result. Any missing,
mismatched or unreadable evidence validates the entry in full. Release
version PRs are excluded because finalization needs a queue preview deployment on the merged SHA.
Previews deployed before deployment evidence recorded `treeSha` are not reusable.

The queue still runs dependency and secret checks on every entry. It skips the repeat CodeQL scan
only when the source PR CI attempt completed its CodeQL job and GitHub recorded the analysis for
the same PR test merge tree, with the same base and PR head. Both workflow files for the scan must
match the base versions. Missing, incomplete or unreadable analysis evidence runs CodeQL on the
queue commit. The queue-only lookup holds the permission to read analysis records. PR, main,
manually dispatched and scheduled scans continue as before. To roll back CodeQL reuse alone, remove
the `reuse-codeql` input, `needs` and `if` from the CI Security call, then restore the unconditional
CodeQL job.

GitHub queue guidance: <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue>.

Receipt helpers run in Ubuntu/WSL and require Node and `unzip`; workflow tests also use Python 3.

### Crowdin translation admission

The queue admission exception is limited to verified same-repository `locales` → `main` changes
from the Actions bot, with a complete immutable diff of permitted non-English locale blobs and a
head-owned trusted Crowdin validation receipt. It does not bypass findings, threads, sensitive
approval, CI, preview or queue integration. [CI and release](systems/ci-and-release.md#crowdin-automatic-merges)
owns submission, retry and rollback.

## Updating a PR branch

Being behind `main` is never a reason to change a PR head. Do not merge `main` into the branch,
rebase it, or use `gh pr update-branch` or **Update branch** for that alone. While strict freshness
is off, the queue tests each entry on current main.

Update the branch only when one of these applies, and name it in the commit message or a PR
comment:

- GitHub reports a conflict with `main`.
- A required check on the current head fails for a cause already fixed on `main`, such as a new
  dependency advisory. A rerun keeps the run's original test merge, so it cannot pick up the fix.
- `Preview Result` cannot pass on the current head because `main` moved. Fork and
  command-authorized previews [validate against live main](systems/previews.md).
- The change needs something newer on `main`, such as an API, migration or dependency version.

Rerun a check that failed for a transient reason. A preview request, a wish to test against current
main, or a tidier history does not justify an update. A rollback that re-enables strict freshness
requires current branches for as long as it is active.

After an update, the new head needs its checks and admission again, including a new review and
approval for sensitive changes.

To check integration without changing the branch, use a disposable worktree and push nothing from
it:

```sh
git fetch origin main
git merge-tree --write-tree --name-only origin/main <head-SHA>  # exit 1 means conflicts
git worktree add --detach ../pr-integration <head-SHA>
git -C ../pr-integration merge --no-ff --no-commit origin/main  # install and test there
git worktree remove --force ../pr-integration
```
