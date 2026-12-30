# Pull-request previews

Part of the [systems spec](./README.md): summary, flow, files, and invariants per system.

## Actions-owned Cloudflare previews

Merge-group CI completions also request this trusted pipeline for the live queue integration
commit. They deploy/smoke-test the anonymous build unless an authenticated prior success
for the same SHA and digest is reused, or the queue tree is identical to the tree a member PR's
trusted preview already deployed and smoke-tested after full PR CI
([queue reuse](../merge-queue-rollout.md#reusing-identical-pr-validation-in-the-queue)). Results
publish on that queue SHA, with exact-ref, current-main first-parent and attempt-specific CI proof
repeated before upload and success. Queue builds inherit a member PR's preview only through that
identical-tree proof, never through a status, digest or fork command grant alone. Activation
is staged; see [merge queue rollout](../merge-queue-rollout.md).

Open, ready ordinary same-repository PRs targeting main request a preview after successful
current PR CI, without a command or merge intent. `ready_for_review` and `reopened` reuse
already-passed current CI; they do not request another build. Drafts pause and `/preview stop`
revokes automatic readiness until a fresh maintainer `/preview`. Forks retain their command
or protected environment approval gates. Dependabot, Crowdin and release staging retain
their dedicated owners; non-deployable paths still skip deployment. The state
workflow records the GitHub test merge when same-repository PR CI is requested and again
at completion, including for drafts. The request event only records the ref. Preview decisions
still wait for CI completion or metadata events. Before CI
finishes the status may be absent, or pending if a metadata event has already run. Main-push
CI completions do not start a state job. The deployment workflow remains dispatch-only.
Queued, running, and approval-waiting requests from the trusted `main` preview workflow are
reused when their run ID and continuous command grant match and they were created after that CI
attempt completed; completed failed or cancelled requests can be retried. A stop followed by an
enable gets a fresh dispatch binding, so revoked work cannot suppress the resumed preview.
State events serialize within their concurrency group instead of cancelling a dispatching job.
Manual commands use the same active-run lookup. Repeating an enable command preserves a still-live
original grant; any accepted stop after that grant revokes it even after another enable command.
Readiness requires no live manual command in both planning and upload verification. A stop followed
by a fresh enable therefore cannot revive a queued readiness run; the new bound command resumes it.
Accepted original commands are collapsed with GraphQL `minimizeComment` (`RESOLVED`), using
their original node ID. They are never edited or deleted. Body-edit metadata continues to authorize
collapsed commands; stop receipts remain visible, immutable revocation evidence. Minimization
failures are cosmetic. Readiness creates no comment.

**Summary.** Pull requests and eligible non-main dispatches do not rely on Cloudflare's
automatic Git previews. The candidate `Validate` job builds the actual Pages output once with the
anonymous preview profile (`scripts/preview/profile.mjs`), records a versioned manifest
(`scripts/preview/manifest.mjs`, `scripts/preview/write-manifest.mjs`) inside the output, and
uploads it as the `pages-preview` artifact (seven-day retention). Main pushes keep the production
configuration. The trusted controller in `.github/workflows/preview.yml`
(`scripts/preview/controller.mjs`, `scripts/preview/github-api.mjs`, `scripts/preview/archive.mjs`)
loads from the default branch, resolves the candidate through the GitHub API, requires successful
`CI Result` and current revision evidence, verifies every manifest claim and the recomputed content
digest, uploads the verified output with pinned Wrangler to the existing `tarkovtracker` Pages
project's preview environment under a generated `preview-*` branch, verifies the deployment record
(`scripts/preview/deployment.mjs`, `scripts/preview/verify-deployment.mjs`), runs the Playwright
smoke suite (`scripts/preview/smoke/preview.smoke.mjs`) without Cloudflare credentials, and
publishes the authoritative `Preview Result` commit status. Downstream consumers (the release
gate and interrupted-release recovery) must not trust the status in isolation: commit statuses
are forgeable by write collaborators, so the evidence binds to the controller run behind its
`target_url`. That run must report path `.github/workflows/preview.yml`, event
`workflow_dispatch`, branch `main`, and this repository; its `Publish preview result` job must
succeed and it must retain a `preview-deployment-<sha>` artifact for the exact candidate.

Cloudflare Pages serves prerendered public documents and finite client shells outside the Pages Function routes, so runtime route
rules alone cannot provide browser response headers for those documents. Keep the static
`public/_headers` frame-ancestor policy in the uploaded build output alongside the runtime app
CSP; `frame-src` remains an independent directive for permitted embedded content. The build-time
check requires the `/*` block to set a same-origin `frame-ancestors` and rejects any block that
widens it, because Pages applies every matching block.

### Flow

```text
PR update → CI (selected validation + security + preview build + manifest + artifact)
          → CI Result succeeds
          → Preview State (workflow_run / pull_request_target) publishes pending
          → auto-merge intent, maintainer `/preview`, or trusted merge automation requests Preview
            for the validated PR CI run and attempt
          → ready PR + current head/base/test-merge + attempt + artifact claims verified
          → environment `preview` or `preview-fork` (maintainer approval for forks)
          → recheck → wrangler pages deploy --branch preview-* → deployment record verified
          → shared readiness on the unique deployment URL (5-minute startup window)
          → smoke tests across two file-level workers; existing serial groups stay ordered
          → freshness recheck → Preview Result success [preview <digest12> v<profile>]
```

The trusted smoke suite reads expected SEO copy as JSON from the exact verified deployment revision.
Automatic same-repository readiness previews run the smoke suite from the tested merge's
first parent, verified against main history again before upload. This keeps selectors and UI
contracts in sync when main advances. All other previews use current main.
No smoke checkout uses a PR head, synthetic merge or artifact-supplied ref.

The smoke job installs frozen dependencies and uses a standalone Playwright TypeScript config
for app imports, so test discovery works without running Nuxt preparation. The smoke runner
finishes shared readiness before starting two browser workers. Files may overlap; tests within
each file keep their order and intentional serial groups. Each test starts in a fresh browser
context. Public overflow checks resize the same loaded page for both widths within each route.
Billing options and settings navigation start fresh for each viewport and scenario.
Access sessions remain scoped to the preview origin and process.
Setup and each worker obtain their own session through the existing native HTTPS exchange. The
reusable service token never enters the instrumented browser or API client.

### Result contract

| Situation                                                          | `Preview Result`                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------ |
| Validation running, deployable draft, fork awaiting approval       | pending, with reason                                         |
| Preview-required PR has successful CI but no dispatch yet          | pending, waiting for a maintainer request                    |
| Successful CI and a change set with no deployable paths            | success: not applicable                                      |
| Current deployment and smoke tests succeed                         | success, with digest/profile marker                          |
| Validation, artifact verification, deployment, or smoke tests fail | failure                                                      |
| Revision or attempt becomes obsolete                               | no success is published for that candidate                   |
| Automatic readiness preview, main advances after upload            | success if the verified snapshot and smoke checks still pass |
| Other PR previews, main moves after upload                         | failure requiring a rebuild on current main                  |

Statuses target only the validated head SHA, for pull requests and standalone branch previews
alike, so GitHub shows one required result. They never target the controller's default-branch SHA
or the test-merge commit: GitHub regenerates a PR's test-merge commit (new SHA, same parents and
tree) when a merge is attempted, which dropped test-merge statuses and blocked every merge. The
merge queue requires a separate `Preview Result` on the queue commit built on current main, so a
head-bound result cannot merge against a stale base (strict freshness, if restored for rollback,
instead requires the head to contain current main). The status links to the controller run summary, which
records action, revision, digest, deployment URL, and validation-to-preview duration.
Artifact claims still bind to the test merge. When GitHub has not computed it yet, the controller
retries and leaves the required result pending. A regenerated test merge is the same candidate only
when both commits have the same ordered parents and identical trees. A dispatched branch
build associated with a PR can satisfy that PR only if its Git tree matches the test-merge tree
and its base is current main, including when the change set has no deployable paths. The comparison is
repeated before deployment and final success. An hourly state-only reconciliation re-evaluates a head
with no result or a pending result caused by a missing test merge, an unfinished or missing CI Result,
or the former automatic readiness check reporting that main advanced. It waits for GitHub to compute
the test merge and leaves other pending reasons alone. A `CI Result` check without a completed conclusion stays pending instead of failing.
Because the hourly reconciliation covers only PR heads, the CI `workflow_run` evaluation of a
completed, successful PR or merge-group run re-reads a missing or unfinished `CI Result` check
after 3, 6 and 12 seconds before publishing pending; such a read is a stale checks-API response.

### Recovering after a failed-only CI rerun

A failed-only CI rerun can reuse a successful build job from an earlier attempt. Its
`pages-preview` manifest still names that earlier attempt, so Preview Result rejects it with
`runAttempt: manifest 1, expected 2` even when the rerun's CI Result succeeds. This is the
exact-attempt artifact check working as designed; retrying only the preview controller cannot
rebuild the artifact.

Push a new commit to the candidate branch to start a fresh CI run; an intentional empty commit
is sufficient when no source change is needed. The new run gets its own rebuilt preview artifact
and matching manifest. Wait for CI Result and the normal automatic preview on an open, ready
same-repository PR. Stopped previews need a fresh maintainer `/preview` comment.
Forks need a live maintainer opt-in or approval through `preview-fork`; a CI run grants neither.

Do not rely on **Re-run all jobs** for recovery with the current fixed artifact name: GitHub can
retain same-name artifacts across reruns ([artifact client contract](https://github.com/actions/toolkit/blob/main/packages/artifact/src/internal/client.ts)),
and `findPreviewArtifact` rejects that ambiguity. Do not delete or overwrite retained evidence,
edit the manifest, reuse an older artifact, or relax attempt verification. A changed head or base
still needs current revision evidence.

### Invariants

- Candidate builds receive no deployment credentials. The controller never checks out, installs,
  or executes candidate code and never consumes candidate Wrangler configuration; the uploader
  discovers `wrangler.toml` from the default-branch checkout at the repository root, uses a fixed
  project name and generated `preview-*` branch, and rejects the configured production branch at
  every layer.
- Every manifest field is a claim: repository, pull request, head SHA, base SHA, checked-out
  test-merge SHA, tree SHA, run id, run attempt, build-profile version, preview branch, app URL,
  and digest are compared with live GitHub state and the recomputed digest before planning and
  again immediately before upload. Readiness for ordinary same-repository PRs and Dependabot-authored PRs on
  `dependabot/*` branches (the PR author is checked, not the head commit's author) binds
  the CI attempt and artifact to the PR head and CI base snapshot. At planning GitHub must
  identify the test merge, with exactly two ordered parents (main revision, PR head) and the
  artifact's tree. The first parent must equal live main or be a proven ancestor via GitHub's
  commit comparison. The controller pins this merge and tree through upload and final publication.
  A later merge on main alone does not require a branch sync. Missing ancestry proof, a changed
  head, superseded attempt, retarget, or changed tree cannot authorize upload. If GitHub has
  already replaced the test merge before planning, equivalent parents and tree still qualify.
  For a changed first parent, readiness also accepts the original merge only with a retained
  `preview-merge-<run>-<attempt>-<pr>-<sha>` record from a successful Preview State
  `workflow_run` on main in this repository. The run-owned artifact name records the observed
  ref for seven days. Its contents are never executed or downloaded. The original merge still
  needs matching parents, tree and main ancestry. Missing records (including pre-rollout builds)
  require fresh CI when the base changed. Queue validation always uses live main and only reuses an identical tree.
- Commands, forks and independent dispatches associated with a PR retain live-main validation.
  Standalone branch previews bind to their own revision. If main moves after
  a live-main PR upload, the controller reports failure while it owns the latest status. A temporarily
  missing test merge on unchanged main is retried through hourly reconciliation. Newer head,
  close, draft, retarget and CI rerun events own their results. Branch builds claim the tree of
  the commit the run built.
- Automatic state refresh uses the latest CI run for the candidate head and branch. A delayed
  completion from an older run does not overwrite the current preview status, including for forks.
- Archives are parsed from the central directory before extraction; symbolic links, special
  files, traversal, absolute paths, duplicates, encryption, and checksum mismatches are rejected.
- Successful deployments are deduplicated by revision, artifact digest, and profile version through
  the status marker. Before `ready_for_review` reuses a result, the controller authenticates the
  original run and its exact-SHA deployment artifact, then keeps that run URL on the new success.
- Pull-request and CI-completion events run only the trusted `preview-state.yml` workflow, so
  ordinary PRs do not instantiate skipped deployment or smoke-test jobs. These events and comment
  events never upload to Cloudflare. An exact, unedited `/preview` comment from a current repository
  maintainer or administrator opts that PR into automatic previews, including forks; `/preview stop`
  disables the opt-in. The controller uses GraphQL `lastEditedAt` to detect body edits; REST
  `updated_at` can change for metadata updates and does not by itself invalidate a command. Missing
  edit metadata or inconsistent REST/GraphQL comment snapshots fail closed. Commands predating the rollout activation instant cannot become
  persistent grants. The instant defaults to the contract start shipped with the handler commit,
  so no manual post-merge variable flip is required. The optional canonical UTC
  `PREVIEW_OPT_IN_START` variable overrides it; any non-empty malformed value (the legacy `0`,
  date-only, zone-less or impossible strings) fails closed and grants no persistent access — an
  explicit off switch.
  The request resolves matching successful CI before dispatching the trusted controller. Only a trusted
  `workflow_dispatch` from `main` can deploy, and it repeats the exact-SHA, CI, artifact, and
  freshness checks. Crowdin and release staging dispatch once after their own exact-SHA CI passes;
  allowlisted Dependabot auto-merge candidates dispatch from a trusted post-CI `workflow_run` after
  prerequisite checks pass. Dependabot's dedicated workflow remains its sole automatic request owner.
  A live `/preview` binds the dispatch to the current grant and keeps live-main validation.
  A stop blocks the dispatcher until a new enable. Without a command, the workflow
  passes `authorization=readiness` and, as `ci_attempt`, the successful bot-triggered CI attempt that started it (a later rerun blocks the dispatch) so advancing main does not
  invalidate an authenticated test merge. For a manually reviewed Dependabot PR outside the
  allowlist, dispatch Preview on main with the same two inputs and the successful PR CI `run_id`.
  The merge queue still validates integration with current main.
  Ordinary same-repository PR CI completions request deployment when ready, while a live command
  still opts in fork PRs or auto-merge requests their protected approval path;
  a stop overrides either path. Opted-in drafts remain paused until `ready_for_review`.
  Metadata refresh also covers reopening. The
  hourly reconciliation remains status-only. Cloudflare automatic preview builds are disabled while production Git
  deployments for `main` remain enabled.
- The Pages-only deployment token is stored only in the protected `preview` and `preview-fork`
  environments, whose branch policy allows `main`; remove the repository-scoped copy. This prevents
  a manually dispatched workflow selected from another ref from reading the deployment credential.
- Fork candidates with a live maintainer command deploy through `preview`; the controller exhausts
  comment pagination, chooses the latest authorized command, and rechecks the requester's current
  role. GitHub's owner/member/collaborator association filters public outsider comments before any
  role lookup; it never substitutes for the current maintain/admin permission check. Permissions
  are cached only within one scan. Immediately before upload, the command must still be enabled
  with the same ID and author. A newer enable command does not supersede an original live grant;
  an intervening accepted stop always does.
  A newer associated user's stop remains a revocation barrier after a role change when its author
  currently verifies as maintain/admin or when the handler accepted it while verifying — the
  receipt comment from `github-actions[bot]` records that acceptance; a historical stop without
  either is not honored and the previous enabled opt-in stays in control. Resuming requires a
  fresh command from a current maintainer.
  Automatic dispatches carry the authorizing comment ID, so a command revoked before planning
  cannot fall back to the manual deployment path. Trusted default-branch dispatches without a
  bound comment (manual or automation-owned) own their authorization directly and are not revoked
  by a later stop.
  Readiness dispatches instead carry `authorization=readiness` and the selected `ci_attempt`.
  Immediately before upload the controller rechecks the stop barrier, open/non-draft status,
  same repository, exact planned head and CI base, main ancestry, latest successful PR CI and its
  attempt-specific `CI Result` job. Readiness cannot fall back to independent dispatch authority.
  GitHub can suppress metadata events generated by `GITHUB_TOKEN`; automation must retain its
  existing explicit trusted dispatch fallback. No new credentials are needed.
  A stop, deleted command, or revoked role prevents a queued opted-in upload. Each revision still
  requires fresh CI, manifest and digest verification, and smoke tests; the command grants preview
  intent for the PR, never a reusable CI result. Forks without a live opt-in deploy through
  `preview-fork`, where manual approval or an administrator override is required. Only `main` may deploy
  through this environment. A listed reviewer can approve a deployment they started.
  The exact revision is displayed before approval and rechecked afterward.
  Fork CI runs carry no `pull_requests` and the base repository's commit-association lookup omits
  fork-only commits, so a fork candidate's PR is resolved by listing open PRs for its
  `owner:branch` head and then matching head SHA, head repository, and base like any candidate.
- The Pages preview environment has no production KV or Durable Object bindings and empty Supabase,
  analytics, Turnstile, Stripe, and log-forwarding values; the anonymous build sets `APP_URL` to the
  controlled branch alias so host trust covers the unique deployment URL, and the app's offline
  Supabase fallback activates on `pages.dev`. Public game data still flows through `/api/tarkov/*`.
  The optional preview test account uses synthetic progress in that browser only. It does not authenticate
  with Supabase, make a real profile public, or validate cloud sync. The separate signed-in browser suite
  uses disposable Supabase to verify persistence and sync.
- Preview `TARKOV_DATA` binds a dedicated namespace shared by all preview branches,
  separate from production. After each full production precompute run, the trusted
  12-hour schedule copies the published release into preview. It checks the
  set of 52 immutable objects (an optional `market` scope may be absent) and all three
  English imports, reads back
  every preview write, and activates the manifest last. The workflow can also be
  dispatched on `main` with `previewOnly` and empty language/mode filters to
  refresh this namespace from the current production release. Writer credentials
  stay in the main-only precompute environment.
  Browser smoke setup checks that regular hideout data returns a current
  `PRECOMPUTE` release no older than six days. A failure identifies the catalog
  dependency before running the browser suite. Unavailable or expired English
  imports return 503. Neutral catalog readers can return a last-good per-colo copy
  marked `STALE` when KV is unavailable, or 503 when no copy exists.
  Every approved preview runtime has read/write/delete
  access to this shared expendable store. Only merged public game catalogs belong
  there. Revalidate the seeded identity before testing because another preview can
  change the shared release. The trusted deployment job reads `wrangler.toml` from
  the default branch, so binding changes take effect after that configuration is
  merged and the preview is redeployed.
- Nuxt's Turnstile key-pair validation runs only for production `build`/`generate` commands, not for
  `pnpm install`'s `nuxt prepare`; deployable builds still reject a one-sided key configuration.
- Smoke tests run in a separate credential-free job against the unique deployment URL and require
  the served manifest, usable `/` and `/tasks` content, Needed Items source tabs named `All`,
  `Tasks`, and `Hideout` with their counts at 333, 400, and 1280 px (`en-US`), loaded assets, the
  anonymous `/api/tarkov/cache-meta` shape, nonempty `/api/tarkov/bootstrap?lang=en` data, and no
  browser requests to Supabase, Stripe, or analytics hosts. Persistent failure blocks merging.
- Reporting failures fail the controller so automation cannot promote the commit. Deployment and
  smoke evidence artifacts are retained for 30 days. An unexpected controller error re-identifies
  the current PR or standalone branch before publishing failure; the CI run's PR base snapshot must
  still match, so an obsolete event cannot turn a newer PR revision red. A `pull_request` CI run
  must carry matching PR, head, and base snapshots to be attributed to the current revision; runs
  without them, notably forks, have no trustworthy run-scoped base, so an unexpected refresh error
  leaves the existing result unchanged. A failure for a planned decision targets that decision's head
  and does not require a computed test merge. Tree equality remains required for a dispatched branch build claiming
  preview success.
- Release staging and recovery read `Preview Result` on the standalone version commit; Crowdin and
  Dependabot read it on their PR's validated head. All still bind deployment evidence
  to the intended head revision ([release publication](./ci-and-release.md#release-validation-and-publication)). Production deployment remains Cloudflare's Git
  integration for `main` and is unchanged.
- The public repository's `pull_request_target` use is confined to `preview-state.yml` by a
  repository-level Actions policy whose event allowlist is exactly `pull_request_target`,
  `workflow_run`, `schedule`, and `workflow_dispatch` for that workflow path. GitHub enforces its default
  public-repository block of `pull_request_target` from 2026-11-02, so the policy is required
  external state; `docs/workflow-automation.md` records how to recreate it.

Current gates consume `CI Result` and `Preview Result` on the validated head for PRs and
standalone branch candidates. Both come from GitHub
Actions (app id 15368), and waiting automation re-reads them from the API rather than trusting
`target_url` or a payload snapshot. The app id does not authenticate a workflow definition: a
same-repository PR can edit its `pull_request` workflow and request `statuses: write`. A separate
trusted publisher boundary is required
before moving the ordinary preview build out of CI. When an aggregate accepts a job during a
documented compatibility window, the window
applies only to that job's absence; a reported non-success outcome still fails the aggregate, and
the accepting aggregator version ships in the same change that activates the job.

### Queue preview retention

`.github/workflows/preview-retention.yml` uses trusted main and the protected `preview`
environment. It runs hourly in dry-run mode until the separately approved environment variable
`PREVIEW_QUEUE_RETENTION_ENABLED=true` enables bounded cleanup. Manual `apply=true` additionally
requires a current maintainer. No production, normal PR, unknown or pre-lock deployment is eligible.

Native queue Preview workflows and retention share `pages-preview-lifecycle` with
`queue: max` and `cancel-in-progress: false` through upload, smoke and authoritative result
publication. Ordinary PR, fork and release previews use `preview-ci-<CI run id>` instead, so an
unapproved fork cannot occupy the queue lifecycle lock. Ordinary previews keep `single` pending
capacity and cancel an earlier request for the same CI run; native queue previews keep `max`
capacity without cancellation. The trusted requester sets the boolean
`queue` input from authenticated CI metadata; planning rejects either profile mismatch before
entering an environment approval wait, and upload verifies it again against the live CI event.
The existing `preview` and `preview-fork` environments, branch policies, reviewers and secrets
remain in use. Pending requests are retained up to GitHub's queue bound. The uploader
records the exact source CI and controller run IDs in immutable Pages deployment metadata.
Cleanup authenticates those runs and the controller's historical workflow lock, not a branch
prefix alone. Older deployments without that evidence stay retained.

Deletion requires a preview record at least 48 hours old, a completed same-repository queue CI
run, exact recomputed SHA/alias identity, an absent original ref, no re-formed live alias, no
pending queue or unclassified Preview jobs, and a terminal bot-created Preview Result. Positively
authenticated ordinary previews awaiting approval do not block cleanup; their deployments are
never deletion candidates. Pending-run classification checks at most 50 controllers per pass;
larger inventories stay protected. It rechecks the live project,
deployment identity, refs and pending jobs immediately before each deletion. Canonical production
and latest project deployments are always protected. API errors, unknown or incomplete protection
evidence fail closed; lifecycle validation is mandatory before applying.

Pages discovery uses supported 25-record pages and rotates through at most 40 history pages per
hour plus a metadata request. The window is explicitly partial; absence from it never authorizes
deletion. Fifty-candidate batches rotate across traversal cycles, and each run permits at most
10 deletions. Complete bounded GitHub protection evidence remains mandatory. This handles large
historical projects without repeatedly scanning only new records or silently truncating evidence.
Dry-run reports include the discovery window, candidates, retained reasons and deletion budget.

GitHub supports `queue: max` before the pinned actionlint parser recognizes it.
`scripts/ci/actionlint-queue.mjs` strictly validates only the known serialization blocks before
blanking that field for native lint input. It retains line numbers and every other native
schema, expression and shell check; unsupported values or changed lock/cancellation settings fail.

Live activation/canary and rollback remain gated by [merge queue rollout](../merge-queue-rollout.md).

### Efficiency evidence

The optional `benchmark` tests in `scripts/workflow-tests/preview.mjs` and
`scripts/workflow-tests/preview-request.mjs` compare this controller with a main-branch snapshot
provided through `PREVIEW_BASELINE_ROOT`. Against main `1fe5b00`, 20 repeat commands after the
initial request produced 21 dispatches before versus one after; both requested zero extra CI
builds. A ready-with-passed-CI event required a later command before, and requests its preview
directly after. This removes the agent's wait-for-CI-then-command step; status observation remains.

The mock API count increases from 189 to 274 across those 21 commands, and from 10 to 18 for
one ready event, including the new exact-attempt checks and existing active-run lookup.
Command minimization adds one cosmetic GraphQL mutation per accepted command. In 20 local
Linux/Node 24 samples, median ready-controller overhead was below one millisecond in both
versions (main 0.655 ms, candidate 0.506 ms in the final recorded sample); mock calls exclude network latency. These counts
demonstrate fewer dispatches and commands for sequential events after an active run is visible,
not exactly-once delivery, elapsed CI or token savings. Actions event
delivery and run-list visibility can still race; concurrency and upload freshness checks remain
the final controls. A post-merge canary is needed to prove live readiness and comment collapse.
The trusted hourly fallback retains readiness or standing command authorization when a test merge
becomes available later; ordinary synchronize events still wait for current successful CI.

### Files

- `.github/workflows/preview-state.yml` — automatic preview state refresh and opt-in preview dispatch
- `.github/workflows/preview.yml` — explicit trusted controller: plan, deploy, smoke, result jobs
- `.github/workflows/preview-request.yml`, `scripts/preview/comment-request.mjs` — trusted
  maintainer comment request, current CI selection, and dispatch
- `.github/workflows/ci.yml` — `Validate` build profile, manifest, `pages-preview` artifact; `security` call
- `.github/workflows/security.yml` — reusable audit/Gitleaks/CodeQL workflow plus weekly schedule
- `scripts/preview/profile.mjs` — project identity, branch alias derivation, anonymous build env
- `scripts/preview/build-profile.mjs` — candidate-side profile selection for the single build step
- `scripts/preview/manifest.mjs`, `scripts/preview/write-manifest.mjs` — digest and manifest
- `scripts/preview/controller.mjs`, `scripts/preview/github-api.mjs`, `scripts/preview/archive.mjs` — verification and reporting
- `scripts/preview/deployment.mjs`, `scripts/preview/verify-deployment.mjs` — deployment record evidence
- `scripts/preview/smoke/preview.smoke.mjs`, `scripts/preview/smoke/readiness.mjs` — smoke suite
- `scripts/ci/github-ci-gate.sh`, `scripts/release/release-recovery.mjs` — dual-gate waits for automation
- `wrangler.toml` — isolated preview variables and game-data KV binding
- `scripts/workflow-tests/preview.mjs`, `scripts/workflow-tests/preview-workflow.mjs`, `scripts/workflow-tests/security.mjs` — regression tests

### Preview commands

`/preview` and `/preview stop` are the only PR preview controls; the former PR Controls panel and
its Enable/Stop checkboxes were removed. Successful current-head CI, matching artifact identity,
fork protections, and smoke tests still apply. Stop pauses automatic PR previews and leaves
existing deployments available. Required merge-group previews and independently authorized
manual previews use their own authorization.
