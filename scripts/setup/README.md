# scripts/setup/

Local development setup. See the worktree section of
[`docs/workflow-automation.md`](../../docs/workflow-automation.md).

| File                       | What it does                                                          | Run by                                              |
| -------------------------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| `setup-dev-environment.sh` | First-time setup: creates `.env` from `.env.example`, installs hooks. | `pnpm run setup`                                    |
| `wt.sh`                    | Creates, removes, and lists Git worktrees under `.wt/`.               | `bash scripts/setup/wt.sh add <branch>`             |
| `setup-worktree.sh`        | Installs dependencies and Git hooks inside a new worktree.            | `wt.sh add`                                         |
| `ensure-pnpm.sh`           | Installs the exact pnpm version pinned in `package.json`.             | CI setup action, `preview.yml`, `setup-worktree.sh` |
| `prepare-nuxt.mjs`         | Prepares Nuxt files unless CI opts out.                               | `package.json` postinstall                          |
| `codex-cloud.sh`           | Installs locked dependencies and can start a private Cloud preview.   | `bash scripts/setup/codex-cloud.sh`                 |

## Codex Cloud

A new Cloud task can start from a snapshot with an older checkout or missing dependencies. When the
task needs current `main`, compare `git rev-parse HEAD` with the first field (the commit SHA) from
`git ls-remote --exit-code origin refs/heads/main`. If the SHAs differ, fetch `main` and start
the task from a separate checkout of the fetched revision. Preserve the existing task branch and its
edits.

From the checkout you intend to use, run:

```bash
bash scripts/setup/codex-cloud.sh
```

The helper checks Node against `.nvmrc`, uses the repository's Corepack pin, and installs from the
frozen lockfile. For subsequent commands, set
`COREPACK_HOME=/workspace/.tarkovtracker-cloud/corepack` and use `corepack pnpm`.

To open an owner-only Cloud preview, look up the port 3000 HTTP preview in the current task's
environment status. Set `portal_host` to its exact hostname, then run this in a persistent terminal:

```bash
bash scripts/setup/codex-cloud.sh --preview "$portal_host"
```

The helper supplies that hostname to Vite and to the API middleware. The middleware keeps its
existing loopback and subdomain matching behavior, and Codex authenticates access to the hosted
preview. These settings apply to the development process. Once Nuxt is ready, open the private URL
from environment status and check `/api/tarkov/access-check`.
