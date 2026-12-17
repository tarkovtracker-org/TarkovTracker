#!/usr/bin/env node
/**
 * Focused drift checks for the systems spec in docs/systems/.
 *
 * Verifies the most volatile, easily-checkable facts the doc records against
 * the actual codebase so drift is caught automatically in CI. Checks:
 *
 *   1. Every /api/tarkov/* endpoint listed in the doc's endpoint table has a
 *      matching app/server/api/tarkov/*.get.ts handler file.
 *   2. Every implementation file path mentioned in the doc exists on disk
 *      (glob patterns like `*.get.ts` are expanded against their directory).
 *   3. The KV namespace binding name documented (`TARKOV_DATA`) matches the
 *      binding in wrangler.toml and the PRECOMPUTED_KV_BINDING constant in
 *      precomputedTarkov.ts.
 *   4. The supported languages listed in the doc (if any) match the locale
 *      directories in app/locales/. The doc does not currently enumerate
 *      languages, so this check is a no-op until it does.
 *
 * Exits 0 when all checks pass, 1 with a per-mismatch report otherwise.
 * Uses only Node.js built-in modules so it runs without installing deps.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, dirname, basename } from 'path';
const ROOT = process.cwd();
const SYSTEMS_DIR = join(ROOT, 'docs', 'systems');
const TARKOV_API_DIR = join(ROOT, 'app', 'server', 'api', 'tarkov');
const LOCALES_DIR = join(ROOT, 'app', 'locales');
const WRANGLER_TOML = join(ROOT, 'wrangler.toml');
const PRECOMPUTED_TARKOV_TS = join(ROOT, 'app', 'server', 'utils', 'precomputedTarkov.ts');
const errors = [];
const warnings = [];
function fail(message) {
  errors.push(message);
}
function readText(filePath) {
  return readFileSync(filePath, 'utf-8');
}
function listTarkovHandlers() {
  if (!existsSync(TARKOV_API_DIR)) {
    fail(`Cannot list Tarkov handlers: ${TARKOV_API_DIR} does not exist.`);
    return [];
  }
  if (!statSync(TARKOV_API_DIR).isDirectory()) {
    fail(`Cannot list Tarkov handlers: ${TARKOV_API_DIR} is not a directory.`);
    return [];
  }
  return readdirSync(TARKOV_API_DIR)
    .filter((f) => f.endsWith('.get.ts'))
    .map((f) => f.replace(/\.get\.ts$/, ''));
}
/**
 * Extract the /api/tarkov/* endpoints from the endpoint table in the systems spec.
 * The table rows look like `| `/api/tarkov/bootstrap` | ... |`.
 */
function extractDocumentedEndpoints(md) {
  const endpoints = [];
  const endpointRe = /`\s*\/api\/tarkov\/([a-z0-9-]+)\s*`/g;
  let match;
  while ((match = endpointRe.exec(md)) !== null) {
    endpoints.push(match[1]);
  }
  return [...new Set(endpoints)];
}
/**
 * Keeps inline code spans that look like repo-relative files or globs with an extension.
 * Skips URLs, env vars, header names, cache keys, and prose fragments.
 */
function isDocumentedPath(span) {
  if (span.includes('://') || !span.includes('/')) return false;
  // Must end with a file-like extension; whitespace marks non-paths (e.g. "tasks[*].name").
  return /\.[a-z0-9]+$/i.test(span) && !/\s/.test(span);
}
/**
 * Extract backtick-quoted file paths from the doc. Handles plain paths
 * (`app/server/utils/serveCatalog.ts`) and glob patterns (`app/server/api/tarkov/*.get.ts`).
 * Only paths that look like repo-relative files (contain a slash and a known
 * extension) are considered.
 */
function extractDocumentedPaths(md) {
  // Strip fenced code blocks (```...```) so they don't interfere with inline
  // backtick extraction. File paths in mermaid diagrams are inside fenced
  // blocks; the "Files" sections use inline backticks we want to capture.
  const stripped = md.replace(/```[\s\S]*?```/g, '');
  const spans = [...stripped.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  return [...new Set(spans.filter(isDocumentedPath))];
}
/** Converts a file-name glob such as `*.get.ts` into an anchored regular expression. */
function globPattern(name) {
  const pattern = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*');
  return new RegExp(`^${pattern}$`);
}
/** Checks that a glob's directory exists and at least one entry matches its file name. */
function globMatches(absolute) {
  const dir = dirname(absolute);
  if (!existsSync(dir)) return false;
  const re = globPattern(basename(absolute));
  try {
    return readdirSync(dir).some((f) => re.test(f));
  } catch {
    return false;
  }
}
function pathExists(relativePath) {
  const absolute = join(ROOT, relativePath);
  // Glob: check that the directory exists and at least one file matches.
  if (relativePath.includes('*')) return globMatches(absolute);
  return existsSync(absolute) && statSync(absolute).isFile();
}
function checkEndpoints(md) {
  const documented = extractDocumentedEndpoints(md);
  if (documented.length === 0) {
    fail(
      'No /api/tarkov/* endpoints found in the systems spec endpoint table. The endpoint section is required.'
    );
    return;
  }
  const handlers = new Set(listTarkovHandlers());
  for (const endpoint of documented.filter((name) => !handlers.has(name))) {
    fail(
      `Systems spec documents endpoint "/api/tarkov/${endpoint}" but no handler file ` +
        `app/server/api/tarkov/${endpoint}.get.ts exists.`
    );
  }
  // Report handlers that exist in code but are not documented (informational).
  const undocumented = [...handlers].filter((h) => !documented.includes(h));
  if (undocumented.length > 0) {
    warnings.push(
      `Handler(s) exist without a systems spec endpoint entry: ${undocumented.join(', ')}. ` +
        `Add them to the endpoint table if they are part of the Tarkov.dev data integration.`
    );
  }
}
function checkDocumentedPaths(md) {
  const paths = extractDocumentedPaths(md);
  if (paths.length === 0) {
    fail(
      'No implementation file paths found in the systems spec. The implementation paths section is required.'
    );
    return;
  }
  for (const p of paths) {
    if (!pathExists(p)) {
      fail(`Systems spec references path "${p}" but it does not exist on disk.`);
    }
  }
}
const KV_BLOCK_HEADER = /^\s*\[\[(env\.\w+\.)?kv_namespaces\]\]/;
/** Collects the lines whose nearest preceding table header opens a KV namespace block. */
function kvBlockLines(toml) {
  const lines = [];
  let header = '';
  for (const line of toml.split('\n')) {
    if (/^\s*\[/.test(line)) header = line;
    else if (KV_BLOCK_HEADER.test(header)) lines.push(line);
  }
  return lines;
}
function checkWranglerKvBinding(documentedBinding) {
  const wrangler = readText(WRANGLER_TOML);
  // Scope the binding search to [[kv_namespaces]] / [[env.*.kv_namespaces]] blocks so
  // a binding name in a non-KV resource (Durable Objects, R2, etc.) cannot satisfy the check.
  // Only active (non-commented) binding lines are considered.
  const kvText = kvBlockLines(wrangler)
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');
  const wranglerBindingRe = new RegExp(`binding\\s*=\\s*"${documentedBinding}"`);
  if (!wranglerBindingRe.test(kvText)) {
    fail(
      `Systems spec documents KV binding "${documentedBinding}" but wrangler.toml does not ` +
        `declare it inside a [[kv_namespaces]] block.`
    );
  }
}
function checkPrecomputedKvBinding(documentedBinding) {
  if (!existsSync(PRECOMPUTED_TARKOV_TS)) {
    fail(`Cannot verify KV binding: ${PRECOMPUTED_TARKOV_TS} does not exist.`);
    return;
  }
  const source = readText(PRECOMPUTED_TARKOV_TS);
  const constRe = new RegExp(`PRECOMPUTED_KV_BINDING\\s*=\\s*['"]${documentedBinding}['"]`);
  if (!constRe.test(source)) {
    fail(
      `Systems spec documents KV binding "${documentedBinding}" but ` +
        `precomputedTarkov.ts does not set PRECOMPUTED_KV_BINDING to that value.`
    );
  }
}
function checkKvBinding(md) {
  // The doc states the binding name is `TARKOV_DATA` (PRECOMPUTED_KV_BINDING).
  const bindingMatch = md.match(/KV binding name is `([A-Z_]+)`/);
  const documentedBinding = bindingMatch ? bindingMatch[1] : null;
  if (!documentedBinding) {
    fail(
      'Could not find a KV binding name declaration in the systems spec. The KV binding section is required.'
    );
    return;
  }
  // Check wrangler.toml binding.
  if (!existsSync(WRANGLER_TOML)) {
    fail(`Cannot verify KV binding: ${WRANGLER_TOML} does not exist.`);
    return;
  }
  checkWranglerKvBinding(documentedBinding);
  // Check PRECOMPUTED_KV_BINDING constant in precomputedTarkov.ts.
  checkPrecomputedKvBinding(documentedBinding);
}
/** Lists locale codes in app/locales/, or reports why they cannot be verified and returns null. */
function listLocaleCodes() {
  if (!existsSync(LOCALES_DIR)) {
    fail(`Cannot verify supported languages: ${LOCALES_DIR} does not exist.`);
    return null;
  }
  if (!statSync(LOCALES_DIR).isDirectory()) {
    fail(`Cannot verify supported languages: ${LOCALES_DIR} is not a directory.`);
    return null;
  }
  return readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''));
}
/** Reads the backtick-quoted two-letter codes listed after a "Supported languages" heading. */
function documentedLanguageCodes(md) {
  // Look for an explicit language list in the doc. Capture the full section
  // after the "Supported languages" heading to handle multiline lists.
  const sectionRe = /[Ss]upported languages?[:\s]+([\s\S]*?)(?:\n#|\n##|\n$|$)/;
  const match = md.match(sectionRe);
  // No language list in the doc — nothing to verify yet.
  if (!match) return [];
  return [...match[1].matchAll(/`([a-z]{2})`/g)].map((m) => m[1]);
}
function reportLanguageDrift(langCodes, localeFiles) {
  const localeSet = new Set(localeFiles);
  for (const code of langCodes.filter((c) => !localeSet.has(c))) {
    fail(
      `Systems spec lists supported language "${code}" but no locale file ` +
        `app/locales/${code}.json exists.`
    );
  }
  const undocumentedLocales = localeFiles.filter((c) => !langCodes.includes(c));
  if (undocumentedLocales.length > 0) {
    fail(
      `Locale files exist without a systems spec language entry: ${undocumentedLocales.join(', ')}. ` +
        `Add them to the supported languages list or remove them from app/locales/.`
    );
  }
}
function checkSupportedLanguages(md) {
  // The systems spec does not currently enumerate supported languages. When it does
  // (as a backtick-quoted, comma/space-separated list on a line containing
  // "supported languages" or similar), verify it against app/locales/.
  const localeFiles = listLocaleCodes();
  if (!localeFiles) return;
  const langCodes = documentedLanguageCodes(md);
  if (langCodes.length > 0) reportLanguageDrift(langCodes, localeFiles);
}
function readSystemsSpec() {
  if (!existsSync(SYSTEMS_DIR) || !statSync(SYSTEMS_DIR).isDirectory()) return null;
  const files = readdirSync(SYSTEMS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();
  if (files.length === 0) return null;
  return files.map((f) => readText(join(SYSTEMS_DIR, f))).join('\n');
}
function printWarnings() {
  if (warnings.length === 0) return;
  console.warn('Warnings (non-fatal):');
  for (const w of warnings) console.warn(`  - ${w}`);
  console.warn();
}
/** Prints every drift error and returns whether any check failed. */
function printErrors() {
  if (errors.length === 0) return false;
  console.error('Systems spec drift detected:');
  for (const e of errors) console.error(`  - ${e}`);
  console.error(`\n${errors.length} error(s). Fix the doc or the code in the same PR.`);
  return true;
}
function main() {
  const md = readSystemsSpec();
  if (md === null) {
    console.error(`systems spec not found in ${SYSTEMS_DIR}`);
    process.exit(1);
  }
  checkEndpoints(md);
  checkDocumentedPaths(md);
  checkKvBinding(md);
  checkSupportedLanguages(md);
  printWarnings();
  if (printErrors()) process.exit(1);
  console.log('systems:check — all drift checks passed.');
  process.exit(0);
}
main();
