#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { runNuxtDev } from './nuxt-dev.mjs';
// Consola prints ` WARN ` badges in a terminal and `[warn]` in CI.
const WARNING = /^\s*(?:WARN\s|\[warn\])/;
export function findWarnings(output) {
  return stripVTControlCharacters(output)
    .split(/\r?\n/)
    .filter((line) => WARNING.test(line))
    .map((line) => line.trim());
}
function reportWarnings(output) {
  const warnings = findWarnings(output);
  if (!warnings.length) return 0;
  console.error(`\nnuxt prepare printed ${warnings.length} warning(s). Fix each at its source.`);
  return 1;
}
function main() {
  // Development mode also generates the ESLint config that `pnpm run lint` needs.
  const { error, status, stdout, stderr } = runNuxtDev(['prepare'], { encoding: 'utf8' });
  if (error) throw error;
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  // A signal leaves status null, which must still fail.
  return status === 0 ? reportWarnings(`${stdout}\n${stderr}`) : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
