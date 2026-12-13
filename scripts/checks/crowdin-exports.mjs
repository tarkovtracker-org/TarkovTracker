import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export function isNestedObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function flatten(obj, prefix = '', result = Object.create(null)) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    result[path] = value;
    if (isNestedObject(value)) {
      flatten(value, path, result);
    }
  }
  return result;
}
export function staleReport(file, messages, source) {
  const stale = Object.keys(messages).filter(
    (key) => typeof messages[key] === 'string' && typeof source[key] !== 'string'
  );
  if (!stale.length) return null;
  return `${file}: ${stale.length} stale translation(s) absent from en.json, e.g. ${JSON.stringify(stale.slice(0, 3))}`;
}
function readMessages(path) {
  const messages = JSON.parse(readFileSync(path, 'utf8'));
  if (!isNestedObject(messages)) throw new Error('Expected a locale object');
  return flatten(messages);
}
function checkExport(file, source) {
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(file) || file === 'en.json')
    throw new Error(`Invalid Crowdin locale file: ${file}`);
  const report = staleReport(file, readMessages(join('app/locales', file)), source);
  if (report) {
    console.error(report);
    process.exitCode = 1;
  }
}
// Run the trusted copy against the source uploaded before the translation checkout.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = readMessages(process.argv[2]);
  for (const file of (process.env.CROWDIN_LOCALE_FILES ?? '').split(' ')) checkExport(file, source);
}
