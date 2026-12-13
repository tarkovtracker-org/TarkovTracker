#!/usr/bin/env node
import { readFileSync, readdirSync } from 'fs';
import { join, relative, sep } from 'path';
import { baseCompile } from '@intlify/message-compiler';
const ROOT = process.cwd();
const APP_DIR = join(ROOT, 'app');
const LOCALES_DIR = join(APP_DIR, 'locales');
const LOCALES_UTILS_PATH = join(APP_DIR, 'utils', 'locales.ts');
const SOURCE_LOCALE = 'en';
const LOCALE_EXTENSION = '.json';
const SOURCE_FILE_RE = /\.(vue|ts|tsx|js|mjs|json)$/;
const SKIPPED_SOURCE_PATH_RE = /(^|\/)(__tests__|locales)(\/|$)|\.test\.[a-z]+$/;
const SNAKE_CASE_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const KEY_TOKEN_RE = /[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)*/g;
const TEMPLATE_KEY_RE = /`([a-z][\w.]*\$\{[^`]*)`/g;
const INTERPOLATION_RE = /\$\{[^}]*\}/;
const compiledMessages = new Map();
function loadEnabledLocales() {
  const raw = readFileSync(LOCALES_UTILS_PATH, 'utf-8');
  const match = raw.match(/SUPPORTED_LOCALES\s*=\s*\[([\s\S]*?)\]/);
  const codes = match ? [...match[1].matchAll(/'([a-z0-9-]+)'/gi)].map((m) => m[1]) : [];
  if (codes.length === 0) {
    throw new Error(`Could not parse SUPPORTED_LOCALES in ${LOCALES_UTILS_PATH}`);
  }
  return codes;
}
function isNestedObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function flatten(obj, prefix = '', result = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    result[path] = value;
    if (isNestedObject(value)) {
      flatten(value, path, result);
    }
  }
  return result;
}
function loadLocale(code, errors) {
  try {
    const messages = JSON.parse(
      readFileSync(join(LOCALES_DIR, `${code}${LOCALE_EXTENSION}`), 'utf-8')
    );
    if (!isNestedObject(messages)) throw new Error('locale root must be an object');
    return flatten(messages);
  } catch (error) {
    errors.push(`${code}${LOCALE_EXTENSION}: invalid JSON (${error.message})`);
    return null;
  }
}
function readLocales(errors) {
  const codes = readdirSync(LOCALES_DIR)
    .filter((file) => file.endsWith(LOCALE_EXTENSION))
    .map((file) => file.slice(0, -LOCALE_EXTENSION.length))
    .sort();
  const locales = {};
  for (const code of codes) {
    locales[code] = loadLocale(code, errors);
  }
  return locales;
}
function assertSupportedLocales(locales, enabledLocales) {
  const missing = enabledLocales.filter((code) => !Object.hasOwn(locales, code));
  if (missing.length > 0) {
    const filenames = missing.map((code) => `${code}${LOCALE_EXTENSION}`).join(', ');
    throw new Error(`Missing supported locale file(s): ${filenames}`);
  }
}
function checkSnakeCase(sourceKeys, errors) {
  for (const key of sourceKeys) {
    const segment = key.split('.').find((part) => !SNAKE_CASE_RE.test(part));
    if (segment !== undefined) {
      errors.push(`${SOURCE_LOCALE}${LOCALE_EXTENSION}: ${key} is not snake_case ("${segment}")`);
    }
  }
}
function interpolationKeys(node) {
  // The compiler's Named (4) and List (5) nodes are interpolation, not literal brace text.
  if (node.type === 4) return [node.key];
  if (node.type === 5) return [String(node.index)];
  return [node.body, node.cases, node.items, node.key]
    .flat()
    .filter(isNestedObject)
    .flatMap(interpolationKeys);
}
function linkedKeys(node) {
  if (node.type === 7) return [node.value];
  return [node.body, node.cases, node.items, node.key]
    .flat()
    .filter(isNestedObject)
    .flatMap(linkedKeys);
}
function compileMessage(message) {
  if (compiledMessages.has(message)) return compiledMessages.get(message);
  let error = null;
  const { ast } = baseCompile(message, {
    onError: (compileError) => {
      error ??= compileError;
    },
  });
  const result = { error, placeholders: new Set(interpolationKeys(ast)), links: linkedKeys(ast) };
  compiledMessages.set(message, result);
  return result;
}
function structureError(key, reference) {
  const parts = key.split('.').slice(0, -1);
  const parent = parts
    .map((_, i) => parts.slice(0, i + 1).join('.'))
    .find(
      (path) => Object.hasOwn(reference.messages, path) && !isNestedObject(reference.messages[path])
    );
  return parent ? `${key} nests under ${parent}, which is a message in ${SOURCE_LOCALE}` : null;
}
function valueKind(value) {
  return isNestedObject(value) ? 'group' : 'message';
}
function typeError(key, value, reference) {
  if (!Object.hasOwn(reference.messages, key)) return null;
  const expected = reference.messages[key];
  return valueKind(value) !== valueKind(expected)
    ? `${key} is a ${valueKind(value)} but ${SOURCE_LOCALE} has a ${valueKind(expected)} there`
    : null;
}
function shapeError(key, value, reference) {
  return structureError(key, reference) ?? typeError(key, value, reference);
}
function placeholderError(key, value, reference) {
  const sourceMessage = reference.messages[key];
  if (typeof sourceMessage !== 'string') {
    return null;
  }
  const expected = compileMessage(sourceMessage).placeholders;
  const unknown = [...compileMessage(value).placeholders].filter((name) => !expected.has(name));
  return unknown.length > 0 ? `${key} uses unknown placeholder(s) {${unknown.join('}, {')}}` : null;
}
function stringMessageErrors(key, value, reference) {
  const syntax = compileMessage(value).error;
  const errors = syntax ? [`${key} has invalid message syntax: ${syntax.message}`] : [];
  return [...errors, placeholderError(key, value, reference)].filter(Boolean);
}
function messageErrors(key, value, reference) {
  const shape = shapeError(key, value, reference);
  if (shape) return [shape];
  if (isNestedObject(value)) return [];
  if (typeof value !== 'string') return [`${key} must be a string message or a group`];
  return stringMessageErrors(key, value, reference);
}
function checkLocale(code, messages, reference, errors) {
  for (const [key, value] of Object.entries(messages)) {
    for (const error of messageErrors(key, value, reference)) {
      errors.push(`${code}${LOCALE_EXTENSION}: ${error}`);
    }
  }
}
function listSourceFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && SOURCE_FILE_RE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !SKIPPED_SOURCE_PATH_RE.test(relative(dir, path).split(sep).join('/')));
}
function readSource() {
  return listSourceFiles(APP_DIR)
    .map((path) => readFileSync(path, 'utf-8'))
    .join('\n');
}
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function templatePattern(template) {
  const pattern = template.split(INTERPOLATION_RE).map(escapeRegExp).join('[\\w.]+');
  return new RegExp(`^${pattern}$`);
}
function indexSource(text) {
  const templates = [...text.matchAll(TEMPLATE_KEY_RE)].map((match) => match[1]);
  return {
    tokens: new Set(text.match(KEY_TOKEN_RE)),
    patterns: [...new Set(templates)].map(templatePattern),
  };
}
function mayBeReferenced(key, source) {
  return source.tokens.has(key) || source.patterns.some((pattern) => pattern.test(key));
}
function checkUnusedKeys(messages, errors) {
  const sourceKeys = Object.keys(messages).filter((key) => !isNestedObject(messages[key]));
  const links = sourceKeys
    .map((key) => messages[key])
    .filter((value) => typeof value === 'string')
    .flatMap((value) => compileMessage(value).links);
  const source = indexSource(`${readSource()}\n${links.join('\n')}`);
  for (const key of sourceKeys) {
    if (!mayBeReferenced(key, source)) {
      errors.push(`${SOURCE_LOCALE}${LOCALE_EXTENSION}: ${key} is not used in app/; remove it`);
    }
  }
}
function checkSource(source, errors) {
  checkSnakeCase(Object.keys(source), errors);
  checkUnusedKeys(source, errors);
  return { messages: source };
}
// English changes reach main before Crowdin exports translations. Only a fresh
// export should block on stale keys, and only for files in its verified diff.
function crowdinFiles(locales) {
  const selection = process.env.CROWDIN_LOCALE_FILES;
  if (selection === undefined) return new Set();
  const files = new Set(selection.split(' '));
  const translations = Object.keys(locales)
    .filter((code) => code !== SOURCE_LOCALE)
    .map((code) => code + LOCALE_EXTENSION);
  for (const file of files) {
    if (!translations.includes(file)) throw new Error(`Invalid Crowdin locale file: ${file}`);
  }
  return files;
}
function checkStaleMessages(code, messages, reference, files, errors) {
  const stale = Object.keys(messages).filter(
    (key) => typeof messages[key] === 'string' && !Object.hasOwn(reference.messages, key)
  );
  if (!stale.length) return;
  const file = code + LOCALE_EXTENSION;
  const sample = JSON.stringify(stale.slice(0, 3));
  const report = `${file}: ${stale.length} stale translation(s) absent from en.json, e.g. ${sample}`;
  if (files.has(file)) errors.push(report);
  else console.warn(`Review in Crowdin: ${report}`);
}
function collectErrors() {
  const errors = [];
  const locales = readLocales(errors);
  assertSupportedLocales(locales, loadEnabledLocales());
  const source = locales[SOURCE_LOCALE];
  if (!source) {
    return errors.length > 0 ? errors : [`${SOURCE_LOCALE}${LOCALE_EXTENSION} not found`];
  }
  const reference = checkSource(source, errors);
  const files = crowdinFiles(locales);
  for (const [code, messages] of Object.entries(locales).filter(([, value]) => value)) {
    checkLocale(code, messages, reference, errors);
    checkStaleMessages(code, messages, reference, files, errors);
  }
  return errors;
}
function main() {
  const errors = collectErrors();
  if (errors.length > 0) {
    console.error(errors.map((error) => `  - ${error}`).join('\n'));
    console.error(`\ni18n check: ${errors.length} problem(s)`);
    process.exit(1);
  }
  console.log('i18n check: all locales are valid; untranslated keys fall back to en');
}
main();
