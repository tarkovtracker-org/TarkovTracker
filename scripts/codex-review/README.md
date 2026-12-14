# scripts/codex-review/

Requests or waits for a Codex PR review without duplicate posts. Agents use it as described in
[`AGENTS.md`](../../AGENTS.md); never post raw `@codex review` comments instead.

| File                           | What it does                                                                   | Run by                   |
| ------------------------------ | ------------------------------------------------------------------------------ | ------------------------ |
| `codex-review.mjs`             | Command-line entry: `node scripts/codex-review/codex-review.mjs`.              | agents, by hand          |
| `codex-review-state.mjs`       | Reads a PR's review state from GitHub.                                         | `codex-review.mjs`       |
| `codex-review-unavailable.mjs` | Authenticates and scopes usage-limit refusals and explicit retry eligibility.  | `codex-review-state.mjs` |
| `codex-review-lock.mjs`        | Lock so two runs cannot request the same review.                               | `codex-review.mjs`       |
| `codex-review-disposition.mjs` | Verifies and persists auditable dispositions for historical untagged requests. | `codex-review.mjs`       |
| `codex-review-collapse.mjs`    | Collapses acknowledged or completed review commands.                           | `codex-review.mjs`       |
| `*-tests.mjs`                  | `node --test` tests for the files above.                                       | `pnpm run test:workflow` |

## Guard behavior

Agents must use `node scripts/codex-review/codex-review.mjs <PR> --wait-seconds 600` to inspect and wait for
reviews. Add `--request` only when authorized to post a review request. Use `--repo owner/name`
when the PR belongs to another repository. Do not post raw `@codex review` comments or issue a
second request because a polling window expired. Batch corrections before requesting a review.
Only observed code-review completion exits successfully (0). Usage-limit refusal exits 3; pending,
unreviewed, uncertain status and tool errors exit 2. A successful exit confirms review completion, not merge readiness.

Authorized `--request` invocations also collapse original review commands after a verified eyes
reaction from `chatgpt-codex-connector[bot]` or explicit matching code-review completion. This
uses GraphQL `minimizeComment` with `RESOLVED` and the original node ID; findings and result
comments remain visible. Summary-only completion with unknown findings does not authorize
cleanup. Cosmetic failures warn without changing guard decisions, locks, quiet periods or
completion evidence. Plain status/wait invocations remain read-only. Add `--collapse-requests`
when authorized to clean up existing manually posted commands while observing status.

After an authorized request's polling window ends, continue this command-cleanup workflow with
`node scripts/codex-review/codex-review.mjs <PR> --collapse-requests --wait-seconds 600`.
Omit `--request`: continuation observes the existing review and collapses commands acknowledged
or completed later without requesting another review. This also covers eligible manually posted
commands, which do not need a wrapper marker. Use plain `--wait-seconds 600` for intentionally
read-only inspection; it does not collapse late acknowledgements or completion.

GitHub's [issue_comment activity types](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment)
do not include reactions, so cleanup uses the existing bounded polling loop rather than inventing
a reaction event. Commands posted outside that loop, or acknowledged after it ends, require a
later authorized cleanup invocation. No new background workflow, credential or permission is
added. A per-invocation cache removes repeat cleanup calls after success. The
[cleanup regression benchmark](./codex-review-collapse-tests.mjs)
owns the API budget and local compute measurements. Network latency and token savings are
unmeasured.

The guard checks live PR review evidence, waits for outstanding requests, and reuses completed
code reviews for the current commit. Security-review completion alone is not code-review
completion. A report's top-level security heading or dedicated leading marker identifies a security report; quoted
security headings inside a code review do not exclude that review. Completion requires an exact full commit identity: abbreviated bot evidence is
resolved through GitHub's commit endpoint, and ambiguous or unavailable resolution fails closed.
The PR head, base branch, base SHA, and eligibility are refreshed after collecting evidence;
head or base changes during collection fail closed. Completion reuse only establishes a review
for the head commit. After a base update, review evidence may remain useful for an unchanged diff
under the root review policy, after assessing integration risks. The guard still requires completion
for the exact current head; it does not transfer completion from a pre-update commit. After
retargeting to a different base branch, review the new diff before merging.
A completed code review can contain findings; the normal feedback-resolution gate still applies.
Unknown or unavailable status must be reported as incomplete. Unknown evidence never authorizes retry;
recognized usage-limit refusals follow the explicit retry policy below.
An unreviewed PR must be quiet for five minutes after creation or its latest
update before requesting, allowing automatic review to start after opening, pushing, or marking ready.
This grace period uses the final PR response's GitHub `Date` header, never the local wall clock;
missing or invalid server time fails closed. Only a literal first-line `@codex review` command
from a GitHub `OWNER`, `MEMBER`, or `COLLABORATOR` association counts as request evidence;
prose mentions, fenced examples, indented code, and outsider markers do not. This trusts GitHub's
association metadata for coordination; it does not grant permission to post a request. Running
bot activity remains authoritative regardless of who triggered it.

Request invocations share a lock and durable intent in the Git common directory across local
worktrees. Repository identity is case-insensitive, including previously saved intents under a
different casing. Intent is saved before posting, so an ambiguous network failure cannot cause the next
invocation to blindly post again. Inspect GitHub and the recorded intent before manual recovery;
agents must not delete the guard state to force another request.

A successful post records GitHub's request timestamp, so request/completion ordering never
compares the local clock with the server clock. When delivery is uncertain, a matching current
commit completion can retire the local intent; absence of that evidence remains pending.
SHA-marked requests for older commits do not block the current commit, while unmarked requests
require a completion of the current commit at or after the request time. Equality is accepted
because GitHub timestamps have second precision and exact-commit completion is reusable;
bot activity still marked running continues to block a new request. A newer summary-only completion
remains unknown even when an earlier explicit result exists for the same SHA; completion does not
establish clean findings, which must be verified from the actual review output.

### Usage-limit refusals

An unchanged usage-limit reply from GitHub's authenticated `chatgpt-codex-connector[bot]` ends
only a unique outstanding, preceding, unchanged SHA-tagged member/owner/collaborator request. Request and
reply timestamps must be valid and strictly ordered; same-second or overlapping request ambiguity,
edited replies/requests, untagged requests, missing bot identity and unrelated messages remain
fail-closed. The matching local intent is retired only if its confirmed server request timestamp
and SHA match. An uncertain delivery intent remains pending.

The result is `unavailable`, with exit code 3, a fallback to another provider or a human, and a
message describing the explicit retry option. Waiting stops immediately. A refusal never establishes completion, grants
merge approval or authorizes collapsing a command as completed. Genuine pending formal reviews,
requested reviewers and other outstanding requests still block duplicate requests.

A recognized refusal remains `unavailable` on every head until another review completes or an
operator explicitly requests a retry. A valid code-review completion strictly after a refusal
clears that refusal across heads; it still establishes completion only for its exact reviewed
commit. A newer refusal also blocks reuse of an older same-commit completion, including during
an explicit retry. A strictly later completion clears it. A later refusal blocks requests again. Time passing does not establish available capacity. Normal
`--request` invocations never retry a refused request automatically.

After confirming capacity is available, an authorized caller can make one guarded attempt:

```sh
node scripts/codex-review/codex-review.mjs <PR> --request --retry-unavailable --wait-seconds 600
```

`--retry-unavailable` requires `--request`. It bypasses only the recognized refusal status; the
quiet period, pending reviews, requested reviewers, unknown evidence, shared lock, final
recheck and durable intent still apply. The retry option is consumed after one POST, so a
subsequent refusal stops that same invocation immediately. A failed or uncertain POST remains
blocked by the saved intent. Repeating the command while a request is pending never posts again.
Plain observation is read-only. Do not edit historical refusal evidence or delete intents to
force eligibility. The flag is an explicit retry choice, not proof that limits have reset.

### Historical untagged requests

An unmarked request blocks every new head until Codex completes a review of the current head
(#1038), unless an operator retires that specific historical request with auditable proof:

```sh
node scripts/codex-review/codex-review.mjs <PR> --retire-request <COMMENT_ID> --request-sha <40-CHAR-SHA>
```

The disposition module (`codex-review-disposition.mjs`) fails closed unless every check passes
both when publishing the local receipt and on every subsequent guard invocation:

1. **Same-repository branch:** the PR head repository must match the target repository (forks fail
   closed) and keep the same `head.ref`.
2. **Unedited original request:** the comment must be an unchanged untagged `@codex review` command
   from an `OWNER`/`MEMBER`/`COLLABORATOR` user account, verified via REST fields (`created_at`,
   `SHA-256` body hash) and live GraphQL `lastEditedAt === null`.
3. **Authenticated later formal review:** `chatgpt-codex-connector[bot]` (`type: Bot`) must have
   completed a non-`PENDING`, non-security formal `Codex Review` on the exact `<40-CHAR-SHA>` at or
   after `comment.created_at`. Summary-only completions and security reports never qualify.
4. **Independent request-time head proof:** GitHub's Repository Activity API
   (`GET /repos/{owner}/{repo}/activity?ref=refs/heads/<branch>&per_page=100`) must supply an
   unbroken `before`/`after` chain from current `pull.head.sha` back past `comment.created_at`
   (including `[skip ci]` pushes, rejecting `branch_deletion`, same-second timestamp ties, broken
   links, or truncated history past 20 pages), proving the branch tip immediately before
   `comment.created_at` was `<40-CHAR-SHA>`.

Dispositions never edit, delete, or repost comments, never transfer completion to a newer head, and
cannot be combined with `--request` in the same command. After retiring the historical request, run
`--request` separately to issue one guarded review request for the current head. Do not edit,
delete, or repost requests, or remove guard state, to bypass unproven blocks; use another
independent review provider as `AGENTS.md` allows.

The helper recovers a request lock only when complete owner metadata identifies this host and
a PID confirmed dead (`ESRCH`). Live PIDs, permission errors, foreign hosts, missing or malformed
metadata, and an interrupted recovery remain blocked. Lock age never authorizes removal.
For a lock left between directory creation and metadata writing (or an interrupted recovery),
an operator must inspect the lock, running processes and GitHub request evidence, ensure no
request invocation can run concurrently, and remove only the confirmed orphaned lock directory
or its `.recovery` sibling. Preserve all intent files and rerun read-only inspection before an
authorized request. Agents must report this condition for operator recovery rather than deleting
uncertain state themselves.

This is a cooperative agent guard, not a GitHub-wide restriction: unrelated clones, other machines,
and callers that bypass the helper do not share the local lock. Existing GitHub requests are still
checked, but GitHub comment creation has no atomic deduplication key. A server-side single request
owner would be needed to eliminate that cross-machine race. The helper itself neither merges PRs
nor resolves findings.

GitHub also offers no atomic head condition on comment creation: a push after the final PR read
can race the POST. The request marker records the observed head; it does not pin the revision the
bot ultimately reviews. Always inspect fresh exact-head completion and checks before merging.
