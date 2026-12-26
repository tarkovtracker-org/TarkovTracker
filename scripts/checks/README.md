# scripts/checks/

Formatting, linting, and consistency checks. Each one runs locally through a `pnpm` command and
most also run in CI or a Git hook.

For manual progress checks, use `pnpm run test:progress-app` for application behavior or
`pnpm run test:progress-native` for cross-renderer repository checks. Set `W10_CHROMIUM` to the Chromium
executable path for both commands. The application check requires an isolated local dev server at
`http://localhost:3102` or the loopback URL set in `PROGRESS_APP_URL`.

| File                          | What it does                                                                                                                                                                                | Run by                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `format-files.mjs`            | Runs Prettier over tracked files.                                                                                                                                                           | `format:prettier`, `format:check:prettier`                |
| `lint-blank-lines.mjs`        | Enforces the compact blank-line style; `--fix` rewrites files.                                                                                                                              | `lint:blank-lines`, `format:blank-lines`, pre-commit      |
| `lint-i18n.mjs`               | Fails on broken locales and unused `en.json` keys; ignores untranslated.                                                                                                                    | `i18n:check`, pre-commit                                  |
| `nuxt-dev.mjs`                | Runs a Nuxt CLI command in development mode on every platform.                                                                                                                              | `typecheck`, `format`, `lint:fix`                         |
| `nuxt-prepare.mjs`            | Runs `nuxt prepare` and fails if it prints a warning, such as a duplicated auto-import.                                                                                                     | `lint`                                                    |
| `fallow-audit.mjs`            | Runs Fallow code-health checks on changes against a base ref.                                                                                                                               | `lint:fallow`                                             |
| `pre-push.mjs`                | Runs `fallow-audit.mjs` before a push that contains code.                                                                                                                                   | pre-push                                                  |
| `check-systems-drift.mjs`     | Verifies volatile facts in `docs/systems/` still match the code.                                                                                                                            | `systems:check`, `ci.yml`                                 |
| `check-pr-title.mjs`          | Requires a conventional type prefix on the PR title.                                                                                                                                        | `pr-title.yml`                                            |
| `audit-dependencies.mjs`      | Fails on any production advisory not in its reviewed, expiring list.                                                                                                                        | `audit:dependencies`, `security.yml`                      |
| `release-age-exceptions.mjs`  | Fails a `minimumReleaseAgeExclude` entry unless it is a vetted advisory fix or a same-release companion of one; warns on entries past the window; fails a `minimumReleaseAge` below 7 days. | `audit:release-age`, `security.yml`                       |
| `commit-types.mjs`            | Allowed conventional types, shared with `commitlint.config.js`.                                                                                                                             | `check-pr-title.mjs`, commitlint                          |
| `check-supabase-db.sh`        | Rebuilds the **local** Supabase DB from migrations and lints the schema.                                                                                                                    | `supabase:check`                                          |
| `check-supabase-ci.mjs`       | Gives CI an isolated local project and available port, restores configuration, and records bounded port ownership diagnostics.                                                              | `ci.yml`; startup diagnostics from `check-supabase-db.sh` |
| `seed-lighthouse-catalog.mjs` | Seeds local KV with a verified public catalog release.                                                                                                                                      | `lighthouse.yml`                                          |
| `*.test.mjs`                  | Vitest tests for the scripts above.                                                                                                                                                         | `pnpm run test`                                           |

## Other checks

- Run `pnpm run check:progress-contracts` to verify the shared contract pin and
  `pnpm run verify:api-parity` to check the matching API source.
- Use `pnpm run test:progress-diagnostics` to exercise the diagnostic Worker in workerd.
- Run `pnpm run bench:precomputed-response /path/payload.json` with a public JSON fixture
  containing `dataOverlay.version` and `dataOverlay.sha256`.
- The Supabase concurrency checks cover Stripe events, one-time payments, account deletion,
  task identity, stash imports and owner-only teams. See the `supabase:test:*` commands in
  [package.json](../../package.json) for the individual entry points.

## Supabase CI isolation

The Supabase DB job uses `check-supabase-ci.mjs` in its disposable checkout. It selects a unique
project ID compatible with CLI container names and an OS-assigned available TCP port, rejecting
project ID and database port environment overrides. Docker children and diagnostics are pinned to
the verified local socket with mutable context and TLS selectors removed.

The existing reset, database tests, all concurrency checks, and lint remain required. Startup
failures record listener/PID and container ID/name/port ownership before the bounded stop/retry;
cleanup targets the unique CI project. Normal and failed completion restore the original config
byte for byte. Content checks before replacement and restoration preserve detected unexpected edits
and fail validation; they are not atomic locks against arbitrary external editors. This CI checkout
has one config writer. The developer `pnpm run supabase:check` success path and exit status remain
unchanged; failed startup also gains ownership diagnostics.
