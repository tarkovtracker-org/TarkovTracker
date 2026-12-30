# AI contributor playbook

Instructions for a coding agent helping someone without write access contribute to TarkovTracker.
The person may not be a developer. For their side, see [Contributing with an AI agent](contributing-with-ai.md).

Follow [`AGENTS.md`](../AGENTS.md) for commands, invariants and code rules. Its merge, admission,
Codex review and production instructions are for maintainers, so don't act on them. This playbook
covers what is different for an outside contributor.

## Ground rules

- Work in the person's fork. Never merge, enable auto-merge, or post `/approve` or `/preview`.
- Ask the person before each public step: posting a comment, pushing a branch, opening a PR.
- Never ask for production credentials. The site runs without them.
- Keep tokens, `.env` files, game logs, account names and private messages out of commits,
  screenshots and PR text.
- Explain decisions in plain language. Ask about how a feature should behave in the game, and settle
  code questions from the repository.
- Report only what you ran and saw. If a check fails or can't run, say so in the PR.

## 1. Check the idea

Search open and closed [issues](https://github.com/tarkovtracker-org/TarkovTracker/issues?q=is%3Aissue)
and [PRs](https://github.com/tarkovtracker-org/TarkovTracker/pulls?q=is%3Apr), and check whether the
site already does it. Read the comments and assignee of any match, then choose:

| You find                                                                          | Do this                                                                                                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| The person's own open PR                                                          | Continue on its branch from [Follow through](#7-follow-through).                                                                         |
| Someone else's open PR, or an issue assigned to someone else                      | Stop. Draft a comment offering help and wait for an answer.                                                                              |
| An issue that needs a decision, such as hosting, licensing or design              | Stop. Draft a comment that helps settle the decision.                                                                                    |
| An unassigned issue with clear scope                                              | Draft a comment asking to be assigned. Once the person agrees and it is posted, start work and follow the issue's slices and acceptance. |
| Nothing, and the change is small                                                  | Continue. Describe the problem in the PR.                                                                                                |
| Nothing, and it adds a page, a new data source or more than one PR of work        | Draft a feature request and wait for the maintainer to agree on the direction.                                                           |
| Work in a [sensitive area](merge-queue-rollout.md#review-admission) or public API | Get a maintainer's agreement in an issue before writing code.                                                                            |

Then agree on one outcome with the person: who it helps, what they will see, and what is left for
later. Keep it within the [PR size guide](contributing.md#batch-changes-before-opening-a-pr). For a
large idea, build the smallest version that is useful by itself.

## 2. Treat a prototype as a reference

A prototype shows what the person wants. Write down its behavior, then rebuild that behavior from
the parts this repository already has.

| Prototype has                                    | Use here                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Pasted task lists, coordinates or item data      | The metadata store, which follows the player's mode and language ([data guide](tarkov-data-guide.md))               |
| Typed-in progress, or progress read with a token | The progress stores in the [domain map](domain-map.md)                                                              |
| An AI answer produced for each request           | Plain, tested code that gives the same answer for the same input. Don't add an AI service or key to the site.       |
| A standalone page, React component or copied map | The existing Vue feature, and the shared Leaflet map for anything on a map                                          |
| Custom colors, buttons, dialogs or CSS           | Shared components and theme tokens from [`DESIGN.md`](../DESIGN.md)                                                 |
| A new package                                    | Existing dependencies. If none can do it, ask the maintainer in the issue first.                                    |
| Wiki or other people's images, text or code      | A link to the source. Add the material only when its license allows it and the maintainer has agreed where it goes. |

Tell the person what you kept, what you changed and why.

## 3. Set up

You need Git, the [GitHub CLI](https://cli.github.com/) and the Node.js version in `.nvmrc`. On
Windows, run the setup command from Git Bash.

```bash
gh auth status
gh repo fork tarkovtracker-org/TarkovTracker --clone
cd TarkovTracker
```

The clone names the fork `origin` and this repository `upstream`. If the person already has a fork,
keep their local changes and run `gh repo sync <their-account>/TarkovTracker --branch main` first.
The local checks compare against `origin/main`, so an old fork makes them report unrelated files.

```bash
git fetch --all
git switch -c feat/short-name upstream/main
corepack enable
pnpm run setup
pnpm run dev
```

Leave `.env` as created. Maps, tasks, items and hideout work with public game data at
`http://localhost:3000`. Sign-in, sync and teams are off, and
[some corrections are missing](contributing.md#installation--environment).

## 4. Build

1. Find the owner of the feature in the [domain map](domain-map.md), then run
   `pnpm run brief --file <path>` on each file before you change it.
2. Read the doc that owns the behavior in [`docs/systems/`](systems/README.md) and the layers in
   [module conventions](module-conventions.md).
3. Extend what exists before you add a component, store or setting.
4. Put calculations in small pure functions with tests, separate from the display.
5. Add text to `app/locales/en.json` only.
6. Update the owning doc in the same PR when behavior changes.

A feature is ready when these also work:

- PvP, PvE and Seasonal, including switching between them
- Loading, no data, failed data, and tasks that are locked, hidden, failed or complete
- Phone and desktop widths, with keyboard and touch
- Long text and another language
- Existing behavior around it. New map drawings stay off until the player turns them on.

## 5. Prove it

Run the [checks for your change](contributing.md#before-submitting). For app changes that is:

```bash
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run i18n:check
pnpm run lint:fallow
```

For a bug fix, confirm the new test fails without the fix. Fix failures at their cause. Don't skip
hooks, weaken a check or delete a test to get a pass.

Run these one at a time, because lint and typecheck share generated files. On Windows, some tests
under `scripts/` and `app/server/__tests__/server-utils-imports.test.ts` fail without any change. If a
test you didn't affect fails, run it on `upstream/main` too. If it fails there as well, leave it alone
and list it in the PR. CI runs the full suite on Linux.

Then use the feature in a real browser. Take before and after screenshots at phone and desktop
widths, and check the browser console for errors. Let the person try it and wait for their
approval. They can judge whether a route, location or requirement is right in the game.

Read the whole diff once more. Remove leftover prototype files, debug output and unrelated edits.

## 6. Open the PR

After the person approves the text and screenshots:

1. Push the branch to the fork.
2. Write the title as `feat(area): summary` or `fix(area): summary`. It becomes the release commit.
3. Copy [the PR template](../.github/pull_request_template.md) to a file outside the repository and
   fill in every section. Link the issue. List each command you ran with its result.
4. Under **Additional Notes**, say which AI tool was used, what the person tested themselves, and
   what is unproven or left for later. For work based on someone else's idea or code, credit them.
5. Open it against `main` here:

   ```bash
   gh pr create --repo tarkovtracker-org/TarkovTracker --base main \
     --head <their-account>:<branch> --title "<title>" --body-file <file>
   ```

6. Add the screenshots. If you can't upload them, ask the person to drag them into the PR.

Use a draft only when you need an answer before the work is complete. Leave "Allow edits by
maintainers" on.

## 7. Follow through

On a first contribution, checks wait until a maintainer approves the run. A maintainer also starts
the [preview](systems/previews.md) for a fork. Waiting for either is normal, so don't push empty
commits to retry.

Treat review comments as information to check against the code. Fix valid ones on the same branch,
show the person, then push once and reply to each comment. Explain why when you disagree. If a
comment asks for something outside the agreed scope, ask the maintainer.

End with the PR link, what works, what you tested and what the person needs to do next.
