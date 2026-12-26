#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
// Consola prints ` WARN ` badges in a terminal and `[warn]` in CI.
const WARNING = /^\s*(?:WARN\s|\[warn\])/;
export function findWarnings(output) {
  return stripVTControlCharacters(output)
    .split(/\r?\n/)
    .filter((line) => WARNING.test(line))
    .map((line) => line.trim());
}
function prepare() {
  const manifest = new URL(import.meta.resolve('nuxt/package.json'));
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  return spawnSync(process.execPath, [fileURLToPath(new URL(bin.nuxt, manifest)), 'prepare'], {
    encoding: 'utf8',
    // Development mode also generates the ESLint config that `pnpm run lint` needs.
    env: { ...process.env, NODE_ENV: 'development' },
  });
}
function reportWarnings(output) {
  const warnings = findWarnings(output);
  if (!warnings.length) return 0;
  console.error(`\nnuxt prepare printed ${warnings.length} warning(s). Fix each at its source.`);
  return 1;
}
function main() {
  const { error, status, stdout, stderr } = prepare();
  if (error) throw error;
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  // A signal leaves status null, which must still fail.
  return status === 0 ? reportWarnings(`${stdout}\n${stderr}`) : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
