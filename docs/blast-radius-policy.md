# Proposal for blast-radius review admission

Status: draft for independent review. The classifier, historical replay, and decision contract run
offline. Live admission, previews, Dependabot, release workflows, and repository settings retain
their current behavior.

## Target policy

| Tier | Scope                                                                                                                                                                                                                                    | Evidence before integration                                                                     |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 0    | Validated prose, locale strings, inert presentation and CSS, inert application tests, and fully proven Dependabot patch/minor development updates                                                                                        | Green CI, preview, security and native queue integration                                        |
| 1    | Reversible application logic and read-only code                                                                                                                                                                                          | Tier 0 checks, a clean revert, and a review of the final head from an independent agent session |
| 2    | Data or account writes and deletes, migrations, schema and access rules, auth, billing, deployment or release, credentials and environment, major and ambiguous dependency updates, classifier and governing policy, and unknown changes | Tier 0 checks and a current native GitHub approval from DysektAI                                |

Classify at the maximum risk in the complete diff. A mixed PR carries the highest tier and records
why. Unsupported content, deletions and renames, nonregular files, permissions changes,
submodules, workflow tests, and unverifiable evidence fail closed. Separate tiers can be split
into independent PRs. The candidate policy treats a fork as Tier 2 and relies on the existing
fork preview and workflow restrictions. It grants no privileges to candidate code.

Do not merge main into a PR solely because the branch is behind. Update it only to resolve an
actual conflict or to apply a documented required compatibility or security fix. The native queue
validates integration with current main.

## Trust and approval

The protected caller of `evaluateAdmissionEvent` must load the classifier and its single path-to-tier configuration from
trusted main. It obtains the PR identity, immutable head, base and complete Git diff from trusted
GitHub metadata and Git objects. The PR branch supplies file contents as data. A single owned configuration defines protected execution and data paths. TypeScript and Vue parsers
loaded from the trusted base compare effects in changed syntax. The incoming PR contributes bytes,
never parser code. The adapter computes `risk:tier-N` and a reason; labels, comment text, titles
and actor claims carry no authority. Keep the existing App-pinned Review Admission context and re-evaluate at both
the PR head and current queue integration.

The fingerprint hashes sorted records of paths, old and new modes, old and new blob IDs, operation
status and both rename endpoints. The current prototype binds risk context to the full trusted
base tree and policy config, with intentionally conservative invalidation. The orchestrator must
record repository, PR number, verified author and reviewer principals, their distinct sessions,
final head, fingerprint, risk context and verdict. A verified revert belongs to the same revision.
An agent may share a platform service identity only if a trusted issuer proves distinct principals
and sessions. The adapter distinguishes a Tier 1 change awaiting review from missing issuer configuration.
The repository currently has no configured session issuer that proves this identity. The existing
T3 GitHub review operation submits a GitHub account review and head SHA. The review object supplies
an account and reviewed commit, with no author-session or reviewer-session claim. [GitHub review API](https://docs.github.com/en/rest/pulls/reviews#list-reviews-for-a-pull-request)

Until the trusted orchestrator can deliver the bound identities to the existing protected admission
controller, a deployment without that issuer takes the native owner route. GitHub bot/provider comments and free-text agent
attestations supply no substitute.

Tier 2 reads the current native review history and binds a verified approval to the review event's
head and context, along with the pinned owner account. A dismissed approval cannot be recovered by
the candidate. A PR authored by the pinned owner cannot satisfy this policy via self-approval; it
requires a trusted non-owner collaborator to author the PR so the owner can submit a valid
native review. The agent never submits on the owner's behalf.
The comparison can identify equivalent diffs, but GitHub may dismiss approvals and its API does
not reissue them as the original reviewer. The adapter carries a prior-head approval only while GitHub still reports that review active
and a trusted receipt binds its review ID to the identical diff and risk context. Real code
changes, a base-context change and dismissal require a new native review. The fixture verifies
both paths against real Git trees and a mocked GitHub review endpoint. Live event transport and
provider attestation are unconfigured. The check verifier plugs into the existing protected admission
publisher, which can reuse its artifact channel. The draft does not require a new public status or
an additional permission for the PR author.
[GitHub ruleset review behavior](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-a-pull-request-before-merging)

### Controller boundary

The protected controller must start from a clean, pinned main checkout with its locked dependencies.
Before classification it compares the loaded admission modules and configuration byte for byte
against the GitHub base commit. This detects a stale checkout. Code already running in a PR checkout
could lie about this check, so the trusted launch boundary remains essential.

Use `issueSessionReceipts` only inside that controller, with a lookup into immutable orchestrator
job history. Both completed jobs must bind the repository, PR, exact head, context and fingerprint.
The review job must record a clean result under a different principal and session. Never build
job records from comments, a prompt, or a candidate artifact. Use `issueNativeReceipt` at the
protected native review event with the then-current scope. The final read repeats the PR and
review queries and holds on a changed review history. Re-run on dismissal and at queue time.
No sequence of API reads makes publication atomic with GitHub review changes.

Before enqueue, verify readiness on the PR head. At integration the controller must supply the
trusted merge-group event and checks for its SHA. The single-entry adapter requires current main
as the event base and sole parent, the PR queue ref, and the same resulting tree as a clean
local merge of that base and head. The existing queue identity check verifies the live ref,
current main, GitHub queue position, exact PR head and repository queue rules before returning.
The ref suffix alone cannot establish membership. A missing group, different base, stacked entry or changed
integration tree fails closed. Verify the queue ref format and event transport in shadow mode
before rollout. The offline fixtures use disposable Git histories and ephemeral signing keys.

### Protected event entry point

Use `scripts/ci/blast-radius-runtime.mjs` from the protected controller. The lower-level
`shadowAdmission` takes injected verifiers for tests. Never expose those verifiers as event inputs.

1. On review submission call `captureReview` with the authenticated event number, base, head and
   kind. Native events supply the GitHub review ID. Agent events use the orchestrator's private
   job lookup. Persist the signed result under the original scope. Never regenerate a prior
   approval with a new context. A dismissal requires immediate re-evaluation.
2. Call `captureValidation` for validation and, when applicable, supply-chain evidence. Read
   the protected publisher's own records by immutable scope. Each record includes the exact CI
   run ID, attempt, preview status ID and issuance and expiry times in Unix milliseconds.
   Receipts expire within ten minutes and must be refreshed from source evidence for queue entry.
   Use separate signing authorities for validation, supply, session and native receipts. Keep
   private keys and lookup access outside the evaluation process.
3. Call `evaluateAdmissionEvent` with authenticated GitHub access, the event, pinned public keys
   and stored receipts. Use phase `pre-enqueue` and the PR head as target before queueing.
   For `merge-group` include the original group and use its integration SHA as target. The
   evaluator reads the latest CI run and attempt, its CI Result job and the head's latest Preview
   Result. It checks unresolved threads and repeats admission before returning. Only a positive
   result for the requested phase and target can advance that phase. Labels are informational.
4. A protected supply report must cover all newly added lock packages by identity and SHA-512.
   Verify registry and downloaded bytes independently, enumerate install scripts, and compute
   production closure digests in the trusted producer. The issuer compares the complete inventory
   and both closure digests. Socket, release age, audit and authenticated update metadata must
   also pass. The trusted report producer remains a deployment prerequisite.

Run `node --test scripts/workflow-tests/blast-radius-admission.mjs` with the repository's Node
version to exercise these interfaces using ephemeral keys, real Git objects and mocked APIs.
This test cannot certify deployed key custody, provider identity or live event delivery.

## Merge-risk triage

Score the reviewed head on one short reason and its residual blast radius. Use half points when
they clarify the judgment. Record likelihood and confidence separately from severity.

| Score | Residual impact                                                                          |
| ----- | ---------------------------------------------------------------------------------------- |
| 1     | Inert change, such as #2011's documentation link.                                        |
| 2     | Routine and reversible, such as #2013's locale sorting.                                  |
| 3     | Substantive but reversible, with a meaningful affected surface or remaining uncertainty. |
| 4     | High consequence, such as a change that can remove stored objective marks (#1924).       |
| 5     | Critical compromise, irreversible loss or broad outage.                                  |

Agents own the fix, retest and review loop for routine findings around 2.5 or below, and for
tractable higher findings. Verify a finding against the exact head before fixing or disproving it.
Reduce impact with a narrower diff, refactor, regression test or verified evidence. Reassess after
each new head. Record disproved findings locally. Escalate unresolved high consequences only
after practical mitigations are exhausted, and ask for owner action where the deterministic gate
requires it.

Use `mergeRiskTriage` with the reviewed head and comments loaded through
`readCodeRabbitComments`. For comparison, map CodeRabbit's reported Minimal, Low, Moderate,
High and Critical labels to 1–5 and retain its original label and reason. Require an authenticated
completed summary whose source and covered SHAs match the head. An absent, stale, inaccessible
or conflicting rating is unavailable. When conclusions differ, check the two rationales against
changed callers, tests and rollback. A numerical difference alone establishes neither a defect
nor a false positive. [CodeRabbit Merge Risk](https://docs.coderabbit.ai/pr-reviews/merge-risk)

This draft's self-assessment is **2.5/5**. It changes review tooling with no live admission
caller. Residual impact is incorrect guidance during review or a future rollout. Likelihood is
low with high confidence in the inactive wiring. The hosted bot had published no verified
same-head rating at inspection. The fixture's verified **Minimal** rating still leaves a
governing policy change held at Tier 2 without native approval. Admission, CI, preview, provenance
and queue checks never consume the triage rating.

## Dependencies and rollout

The draft adapter requires the authenticated same-repository Dependabot account, a proven
patch/minor change limited to existing development dependencies, and the existing strict lockfile
comparison. It additionally requires trusted evidence bound to the same base and head for release
age, dependency audit, Socket, authenticated update metadata, integrity, lifecycle scripts and an unchanged production dependency closure. The proof must also bind the repository ID and PR number.
Without authenticated producer records and configured issuer keys the adapter denies the dependency exemption. Security checks continue to fail closed on ambiguous integrity, peer or package metadata.

1. Review the replay and false holds. Add reviewed positive fixtures before expanding covered
   application and presentation shapes. Treat effect analysis as a triage signal and
   preserve independent review of callers, side effects and revert behavior.
2. Establish the two trusted review adapters, validate the status publisher and existing preview
   and security adapters in shadow, and compare each disagreement with the current decision.
   Shadow decisions must never enqueue, approve, publish required statuses or request deployments.
3. In a separately authorized cutover after release recovery, switch the current admission
   publisher and queue submitter to the validated policy. At cutover retire `/approve <SHA>` and
   its legacy alias and attestation producer together with their consumers. Use the native queue
   as the only integration path and restrict automatic Dependabot submission to verified Tier 0.
   Keep current CI, preview, security, current-main integration and fork protections in force.
4. Roll back by reverting the cutover, invalidating pending candidate receipts and returning
   publisher and queue submission to the previous trusted implementation. The current draft
   itself has no runtime cutover to roll back.

Live settings inspected for this proposal require App-pinned CI Result, Preview Result, Review
Admission and resolved threads, with a native squash queue. GitHub's approval count is zero and
automatic stale dismissal is disabled today. The proposed native approval requirement is enforced
per tier in the trusted publisher; this PR changes neither setting. The repository's auto-merge
setting remains enabled, with the production submission changes deferred to the authorized cutover.

## Overlap

- #2030 established the [branch update rule](merge-queue-rollout.md#updating-a-pr-branch) on
  main. This proposal inherits that rule.
- #2032 proposes a separate lockfile exception. The draft adapter retains the existing strict proof.
- #2015 bound Dependabot previews to the verified CI attempt. Preserve that binding and the
  applicable signed-in browser checks from #2036 during any future cutover.

## Historical replay

The same 100 original PR heads used at `f6bea527` were replayed again, from
[#2031](https://github.com/tarkovtracker-org/TarkovTracker/pull/2031) (2026-12-31 05:18 UTC)
to [#1909](https://github.com/tarkovtracker-org/TarkovTracker/pull/1909) (2026-12-22 03:04 UTC).
The replay used the merge base of each original head and the first parent of its squash merge.
All 100 Git diffs were available. Historical native, agent and supply-chain evidence was not
reconstructed. The SHA-256 of the ordered JSON tuples `[number, headRefOid, mergeCommit.oid]` is
`ba0be8e4729ce74651b63944fbd8149ccb58861792fc4e75f68343e540a91e70`.

| Intrinsic tier           | e14d253 | Current |
| ------------------------ | ------: | ------: |
| Tier 0                   |       2 |       2 |
| Tier 1 review candidates |       9 |      14 |
| Tier 2                   |      89 |      84 |

The two Tier 0 cases were #2011 (game-data documentation) and #1991 (Crowdin locale-only).
All fourteen Tier 1 candidates still require review. Their changes were inspected for data writes,
auth, deployment and supply-chain changes.

| PR    | Changed behavior reviewed for the replay                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------- |
| #2022 | Reads an upstream quest-gate discriminator and normalizes it to the existing variable shape.                                |
| #2013 | Locale-sensitive projection and sorting, a locale watch input, and unit fixtures. Existing progress reads remain read-only. |
| #2002 | Pure `x`/ `×` search normalization and caller updates.                                                                      |
| #2000 | Preserves browser focus when dismissing an outside-click menu.                                                              |
| #1999 | Leaves the settings drawer open for a prevented or composing Escape event.                                                  |
| #1998 | Restores browser focus after fallback clipboard handling; the clipboard operation is unchanged.                             |
| #1992 | Scopes transient queued search text by route and changes its computed read.                                                 |
| #2001 | Removes the duplicate image label and updates menu assertions.                                                              |
| #1994 | Removes an expired conditional notice and its clock comparison.                                                             |
| #1990 | Tracks held keys in local collections. Persistent deletion still holds.                                                     |
| #1971 | Adjusts pin placement and popup redraw timing. The existing Leaflet redraw bodies are unchanged.                            |
| #1938 | Changes dashboard layout, translated header copy and static presentation.                                                   |
| #1911 | Filters read-only task projections and constructs a literal progress mock.                                                  |
| #1986 | Stops stale results or queued keypresses from triggering a navigation jump.                                                 |

The first maximum-risk finding in each Tier 2 PR accounts for 24 unsupported scopes,
19 changed Vue surfaces, 18 protected paths, 9 writes or paths reaching writes, 8 unsupported
blobs, 2 ambient capabilities and one each for deletion, unproven protected operations, raw
HTML writes and unsupported metadata.

Independent review caught a false negative in #1989. The lifecycle guard changes when shortcut
callbacks can invoke `undoLastAction` and persist progress. It now holds, as do #1924's stored
objective migration, #1962's unsupported Vue changes, and #2026, #2031 and #1982 for release or
dependency ownership. A Tier 1 decision still requires the independent
reviewer to trace cross-module behavior, data effects and rollback. The AST classifier tracks named
effects, their lexical owner, referenced module-local bindings, protected receivers and unresolved
computed dispatch. It is not a whole-program proof, and unsupported templates and unparseable
code stay held.

To reproduce, use `gh pr list --state merged --base main --limit 100 --json number,title,headRefOid,mergeCommit,mergedAt,author`
for the recorded window. Fetch missing immutable PR head objects and run
`node scripts/ci/blast-radius-audit.mjs <metadata.json>` from the repository. The report emits all
100 per-PR reasons and fingerprints, reason buckets, and separate historical evidence status.
