#!/usr/bin/env node
// Runs the Fallow gate before a push, because it is the most common avoidable CI failure. CI stays
// authoritative, so anything that prevents a local comparison is reported and allowed through.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classifyPaths, collectChanges } from '../ci/validation-plan.mjs';
const BASE = 'origin/main';
const DELETED = /^0+$/;
/** Git writes `<local ref> <local sha> <remote ref> <remote sha>` per pushed ref on stdin. */
export function pushesCommits(input) {
  const lines = input.split('\n').filter((line) => line.trim());
  return lines.some((line) => !DELETED.test(line.split(' ')[1] ?? ''));
}
/** Why the audit is not needed or not possible, or null when it should run. */
export function skipReason({ input, ci, prepared, changes }) {
  const reasons = [
    [ci, 'CI runs its own audit'],
    [!pushesCommits(input), 'no commits to push'],
    [!prepared, 'dependencies or .nuxt are missing; run pnpm install'],
    [changes.error, `cannot compare with ${BASE}; run git fetch origin main`],
    [!classifyPaths(changes.paths).full, 'documentation or translations only'],
  ];
  return reasons.find(([applies]) => applies)?.[1] ?? null;
}
function main() {
  const reason = skipReason({
    input: readFileSync(0, 'utf8'),
    ci: Boolean(process.env.CI),
    prepared: ['node_modules', '.nuxt/tsconfig.json'].every((path) => existsSync(path)),
    changes: collectChanges({ base: BASE, local: false }),
  });
  if (reason) {
    console.error(`pre-push: skipping Fallow (${reason})`);
    return 0;
  }
  const audit = fileURLToPath(new URL('./fallow-audit.mjs', import.meta.url));
  const { status } = spawnSync(process.execPath, [audit, '--base', BASE], { stdio: 'inherit' });
  if (status === 1) console.error('pre-push: fix the Fallow findings above; CI blocks on them.');
  // Exit 1 means findings. Anything else is a tooling fault that must not block the push.
  return status === 1 ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
