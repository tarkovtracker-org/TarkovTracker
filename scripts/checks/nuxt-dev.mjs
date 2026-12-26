#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
/** Runs the Nuxt CLI in development mode. `NODE_ENV=development nuxt ...` in a package script is
 * POSIX shell syntax and fails under the Windows shell pnpm uses. */
export function runNuxtDev(args, options = {}) {
  const manifest = new URL(import.meta.resolve('nuxt/package.json'));
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  return spawnSync(process.execPath, [fileURLToPath(new URL(bin.nuxt, manifest)), ...args], {
    ...options,
    env: { ...process.env, NODE_ENV: 'development' },
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { error, status } = runNuxtDev(process.argv.slice(2), { stdio: 'inherit' });
  if (error) throw error;
  // A signal leaves status null, which must still fail.
  process.exitCode = status ?? 1;
}
