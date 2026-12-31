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

The production adapter must load the classifier and its single path-to-tier configuration from
trusted main. It obtains the PR identity, immutable head, base and complete Git diff from trusted
GitHub metadata and Git objects. The PR branch supplies file contents as data. The existing
sensitive classifier is an additional hold during the comparison period. A future status writer
can show the computed `risk:tier-N` label and reason; labels, comment text, titles and actor claims
carry no authority. Keep the existing App-pinned Review Admission context and re-evaluate at both
the PR head and current queue integration.

The fingerprint hashes sorted records of paths, old and new modes, old and new blob IDs, operation
status and both rename endpoints. The current prototype binds risk context to the full trusted
base tree and policy config, with intentionally conservative invalidation. The orchestrator must
record repository, PR number, verified author and reviewer principals, their distinct sessions,
final head, fingerprint, risk context and verdict. A verified revert belongs to the same revision.
An agent may share a platform service identity only if a trusted issuer proves distinct principals
and sessions. The repository currently has no configured receipt issuer that proves this identity,
so missing Tier 1 evidence falls to Tier 2. GitHub bot/provider comments and free-text agent
attestations supply no substitute.

Tier 2 reads the current native review history and binds a verified approval to the review event's
head and context, along with the pinned owner account. A dismissed approval cannot be recovered by
the candidate. A PR authored by the pinned owner cannot satisfy this policy via self-approval; it
requires an independently authored replacement or a separately authorized governance decision.
The comparison can identify equivalent diffs, but GitHub may dismiss approvals and its API does
not reissue them as the original reviewer. This draft requires a new native approval for a new
head or changed risk context. Carrying an approval across equivalent heads requires future trusted
review-event receipts and only applies while GitHub still reports the original approval active.
[GitHub ruleset review behavior](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-a-pull-request-before-merging)

## Dependencies and rollout

The draft adapter requires the authenticated same-repository Dependabot account, a proven
patch/minor change limited to existing development dependencies, and the existing strict lockfile
comparison. It additionally requires trusted evidence bound to the same base and head for release
age, dependency audit, Socket, lifecycle scripts and an unchanged production dependency closure.
The combined issuer is unavailable today. Until it exists, the draft cannot grant a dependency
exemption. Security checks continue to fail closed on ambiguous integrity, peer or package metadata.

1. Review the replay and false holds. Add reviewed positive fixtures before expanding covered
   application and presentation shapes. Treat the lexical app heuristic as a triage signal and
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

- #2030's no-main-sync rule is incorporated above. Close the older draft as superseded after this
  proposal is adopted, or retain it as a standalone documentation fallback if the proposal stalls.
- #2032 proposes its own lockfile exception and remains separate. The draft adapter uses the
  existing strict proof. Assess the exception independently before considering any cherry-pick.
- #2015 concerns preview evidence, an upstream input to tier admission. Keep its trusted CI
  attempt and preview provenance concerns in its own PR. Reconcile any accepted preview changes
  with the cutover before activation. None of the three PRs was changed or merged for this draft.

## Historical replay

The latest 100 merged PRs targeting main in the snapshot ranged from
[#2031](https://github.com/tarkovtracker-org/TarkovTracker/pull/2031) (2026-12-31 05:18 UTC)
to [#1909](https://github.com/tarkovtracker-org/TarkovTracker/pull/1909) (2026-12-22 03:04 UTC).
All 100 original heads and merge commits were available. For each PR, the replay used the merge base
of the original head with the first parent of the squash merge. No historical approval or
supply-chain receipts were reconstructed.

| Proposed classification | PRs |
| ----------------------- | --: |
| Tier 0                  |   2 |
| Tier 1                  |   0 |
| Tier 2                  |  98 |
| Unavailable diffs       |   0 |

The Tier 0 candidates were [#2011](https://github.com/tarkovtracker-org/TarkovTracker/pull/2011),
a documentation link about game-data eligibility, and
[#1991](https://github.com/tarkovtracker-org/TarkovTracker/pull/1991), a locale-only Crowdin sync.
Neither changes runtime data writes, auth, deployment or dependency files. Two superficially
lower-risk files flagged by the replay touched progress presentation inside Tier 2 PRs.
[#1962](https://github.com/tarkovtracker-org/TarkovTracker/pull/1962) changed
`TaskRewardProgression.vue` alongside squad map data and the related composables.
[#1938](https://github.com/tarkovtracker-org/TarkovTracker/pull/1938) changed
`DashboardProgressSummary.vue` alongside dashboard and setup logic. No auth or deployment PR
landed in either lower tier. Production dependencies in #2031, auth dependencies in
[#1982](https://github.com/tarkovtracker-org/TarkovTracker/pull/1982), and release recovery in
[#2026](https://github.com/tarkovtracker-org/TarkovTracker/pull/2026) all held at Tier 2.

No false lower-tier admission was found among the two candidates. The sample establishes limited
coverage. The locale-aware read-side sorting in
[#2013](https://github.com/tarkovtracker-org/TarkovTracker/pull/2013) and clipboard focus fix in
[#1998](https://github.com/tarkovtracker-org/TarkovTracker/pull/1998) are candidate false holds.
The current content heuristic could not establish their scope. Those examples belong in the
reviewer's calibration set. Zero historical Tier 1 matches and the missing receipt issuer make
this draft unsuitable for cutover as-is.

To reproduce, capture the latest 100 merged PRs using
`gh pr list --state merged --base main --limit 100 --json number,title,headRefOid,mergeCommit,mergedAt,author`.
Fetch any missing `refs/pull/<number>/head` objects for those exact records, then run
`node scripts/ci/blast-radius-audit.mjs <metadata.json>`. The replay records every PR's tier,
reason and fingerprint, and emits unavailable identities as Tier 2.
