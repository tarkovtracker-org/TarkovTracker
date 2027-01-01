# Contributing Guide

Building with Claude Code, Codex or another AI agent? Start with
[Contributing with an AI agent](contributing-with-ai.md). It has a prompt you can paste in.

The agent contract lives in [AGENTS.md](../AGENTS.md).

## Finding work

Search existing issues, use the matching issue template, and request assignment before starting.
Look for `good-first-issue`, consult [labels](../.github/LABELS.md) and the [project board](../.github/PROJECT_BOARD.md), or ask in [Discord](https://discord.gg/M8nBgA2sT6). See [support](../SUPPORT.md), [security reporting](../SECURITY.md), and the [code of conduct](../CODE_OF_CONDUCT.md) for the appropriate private channels.

## Suggesting an external resource

For third-party tools, guides, and references, see the
[external resource submission policy](./external-resources.md) and use the dedicated issue form.

## Development setup

### Prerequisites

- **Node.js** at the version in [`.nvmrc`](../.nvmrc) (`fnm install && fnm use`, or
  `nvm install`); [`engineStrict`](../pnpm-workspace.yaml) blocks older versions
- **pnpm** 11.14.0 (via Corepack; matches `packageManager` in `package.json`)
- **Git**

### Installation & environment

1. **Fork the repository** and clone your fork locally
2. **Install dependencies and set up environment**: `corepack enable && pnpm run setup` (Corepack
   resolves the pnpm version from `packageManager` in `package.json`; `setup` installs with the
   frozen lockfile and creates `.env` from `.env.example` if it does not already exist). Then add
   your Supabase credentials to `.env`. Nuxt auto-loads `.env` on `pnpm run dev`. Full env-var
   reference: [`./runbook.md`](./runbook.md) and [`./architecture.md`](./architecture.md).
3. **Start dev server**: `pnpm run dev` (serves on `localhost:3000`)

Local game-data catalogs use public Tarkov.dev data when `OVERLAY_TOKEN` and
`NEUTRAL_OVERLAY_URL` are unset. Tasks, items, hideout and translations work in this mode.
Corrections and additions from the overlay are absent, and the editions and story chapter
lists are empty. Without a legacy overlay the map shows extract requirements as unknown.
Features that rely on private data or deployed snapshots, such as the season
preview and EFT log import, still need those sources. Set a read-only `OVERLAY_TOKEN` to develop
against the private overlay, or set `NEUTRAL_OVERLAY_URL` or `OVERLAY_URL` to use a compatible
HTTPS artifact for the corresponding catalog or legacy routes.

> Most features work without Supabase configured; auth and sync are simply disabled.

### Coding standards

Coding standards are documented in [`../AGENTS.md`](../AGENTS.md) (Commands,
Validation, Invariants sections). That file is the canonical
source — do not duplicate its rules here. See [module conventions](module-conventions.md) for
where to put new code. Key reminders for new contributors:

- `<script setup lang="ts">` with TypeScript strict
- Tailwind v4 only — no `<style>` blocks, SCSS, or scoped CSS
- Use `@/` aliases instead of relative parent imports
- 2-space indent, 100-char lines, single quotes, semicolons, trailing commas (es5)
- Log errors with `logger` from `@/utils/logger`

### Common tasks

- **Add a feature:** create a slice in `app/features/`, add a route in `app/pages/`, and a nav link
  in `app/features/drawer/DrawerLinks.vue`.
- **Add a store:** create it in `app/stores/`; configure persistence if it should survive reloads.
- **Add an API endpoint:** create the route in `app/server/api/` and add types in `app/types/`.
- **Add translations:** add snake_case keys to `app/locales/en.json` **only**, then run
  `pnpm run i18n:check`. Use `$t('key.path', 'Fallback')`. Crowdin propagates the other locales —
  never edit them by hand. Remove a key from `en.json` when its last usage goes; the check fails on
  keys with no possible reference in `app/` and on broken locales (invalid JSON or message syntax,
  unknown placeholders, structure mismatches). Untranslated keys fall back to English and never
  fail it.
- **Tarkov.dev import/linking:** follow the rules in [profile import spec](systems/imports.md).

### Debugging

- Install the [Vue DevTools](https://devtools.vuejs.org/) browser extension for component and Pinia
  store inspection.
- Use the shared logger from `@/utils/logger`, not `console`:

  ```typescript
  import { logger } from '@/utils/logger';

  logger.debug('Debug message', { context: 'value' });
  logger.error('Error message', error);
  ```

- For local client performance profiling, set `VITE_PERF_DEBUG=true` in `.env` before starting the
  dev server. The flag also accepts `1`, `yes`, or `on`; it enables timing logs from
  `app/utils/perf.ts` and should remain unset or `false` for normal development.

### Commit conventions

- PR titles and commit headers start with a [Conventional Commits](https://www.conventionalcommits.org/)
  type: `type: summary` or `type(scope): summary`. That prefix is the only rule.
- PRs are squash-merged, so the **PR title** becomes the commit on `main` that drives releases. CI
  checks only the PR title (`PR Title` workflow); fix a failure by editing the title — no rewording
  or force-pushing. The local commit-msg hook checks the same prefix on branch commits.
- Allowed types and their release impact are listed in
  [`scripts/checks/commit-types.mjs`](../scripts/checks/commit-types.mjs). Do not use the `!`
  breaking-change marker; the release parser cannot read it.
- Scopes are free-form. Internal scopes such as `ci`, `deps`, `docs`, `preview` or `no-release`
  never trigger a release (`scripts/release/release-scope.mjs`).
- Length, casing and body formatting are not enforced.

## Pull request process

For automatic ready-PR previews, draft pauses, stop commands and fork approvals, see the
[preview system spec](systems/previews.md). Mark an ordinary same-repository PR ready after
validation; successful current CI requests its preview without another command.

### Branching strategy

Create a branch named with a type prefix and a short description:

```bash
git checkout -b type/short-description
```

Branch naming convention:

- `fix/issue-description` - Bug fixes
- `feat/feature-name` - New features
- `enhance/improvement` - Enhancements
- `refactor/area-name` - Code refactoring
- `docs/topic` - Documentation
- `chore/task` - Maintenance tasks

### Batch changes before opening a PR

A PR ships **one outcome**, not one commit. Keep small, logical commits on a local branch. Group
changes that share a purpose, validation, and rollback, including their tests and documentation.
For example, batch related profile labels and layout fixes; keep a billing migration separate.
Split work that needs a different reviewer, deployment order, approval, or rollback.

| Guideline      | Default for a normal PR                                                 |
| -------------- | ----------------------------------------------------------------------- |
| Target         | 100–350 substantive changed lines and 3–15 files                        |
| Reassess scope | At 400 lines or 20 files, look for an independently shippable split     |
| Normal ceiling | 500 substantive lines or 25 files, whichever comes first                |
| Minimum        | No hard minimum; hold routine polish under 50 lines for a related batch |

Count additions plus deletions across the PR, including substantive tests and docs. Report raw
lines and file counts separately from generated churn and pure moves. Explain any ceiling
exception in the PR body, with a review plan for mechanical changes. These are review guidelines,
not CI limits. Keep urgent fixes, reverts, and independently shippable changes small when needed;
don’t delay a complete fix indefinitely or add unrelated work to hit a target.

Before the first push and PR, review the complete diff and run the relevant local checks below.
Open a draft early only when you need feedback, collaboration, or GitHub validation. Drafts still
run CI even though automatic previews pause. Address in-scope findings on the same PR, then push
one validated batch per review round rather than one push per finding. Keep the required review
and protected merge gates unchanged.

### Before submitting

1. **Self-review your code**
   - Remove debug logs and commented code
   - Check for typos and formatting
   - Ensure no secrets or credentials

2. **Run the smallest relevant validation**
   - `pnpm run lint` (must pass with zero warnings) — for any code change
   - `pnpm run typecheck` — for TypeScript changes
   - `pnpm test` — only if your change touches executable code that could break tests
   - Test manually in browser — for UI changes
   - Test in both PvP and PvE modes — if the change is mode-specific
   - Docs-only PRs do not need lint, typecheck, or tests

3. **Update documentation**
   - Update README if adding features
   - Update [`../AGENTS.md`](../AGENTS.md) if changing architecture or repo-wide agent guidance

### PR requirements

- PR title starts with a conventional type (e.g. `feat(tasks): add objective filter`) — checked by
  the `PR Title` workflow
- All template sections completed
- Linked to related issue(s)
- Passes all CI checks
- No merge conflicts
- Approved by at least one maintainer

### PR template fields

The PR template ([`../.github/pull_request_template.md`](../.github/pull_request_template.md))
asks for the following sections. Complete every section:

- **Summary** — a brief description of what the PR does.
- **Release note** — one or two player-facing sentences (or bullets) for the next release's
  Highlights and the in-app changelog, or `none` for changes players will not notice. Describe the
  effect, not the implementation. Notes from contributors without write access are not published
  automatically; a maintainer adds them to the release.
- **Changes** — a list of the key changes made.
- **Related Issues** — link related issues using keywords (`Fixes #123`, `Closes #456`,
  `Related to #789`).
- **Testing** — mark how you tested (locally, production-like environment, unit tests, manual) and
  describe your test plan.
- **Screenshots/Videos** — add screenshots or videos for UI changes.
- **Documentation impact** — select whether behavior changed and whether docs were updated or a
  follow-up issue tracks them; tick the documents reviewed.
- **Checklist** — confirm your code follows conventions, you self-reviewed, documentation is updated,
  no new warnings/errors, tests pass, and breaking changes are checked.
- **Additional Notes** — anything reviewers should know.

### Review process

1. Maintainers and automated review tools review your PR
2. Address all feedback on the same PR branch — do not open follow-up PRs for in-scope feedback
3. Every inline review thread and every top-level/review-summary comment must have an explicit
   disposition (fixed, rejected with rationale, or deferred to a tracked issue) before merge
4. Once all reviews complete, all threads are resolved, and CI is green, a maintainer merges
5. Your contribution deploys once merged and appears in the next release (with its release note
   under Highlights)!

> The full review gate, including rate-limit handling, is in [`../AGENTS.md`](../AGENTS.md) under
> "Workflow and review".
