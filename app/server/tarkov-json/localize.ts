import { buildPath, fetchEnvelope, resolveLogger } from '@/server/tarkov-json/client';
import { isGameDataString, upstreamStringKey } from '@/utils/gameDataStrings';
import type {
  TarkovJsonEndpoint,
  TarkovJsonEnvelope,
  TarkovJsonLogger,
  TarkovJsonOptions,
} from '@/server/tarkov-json/client';
import type { JsonRecord } from '@/server/tarkov-json/records';
export const ENGLISH_LANGUAGE = 'en';
type TranslationLookupResult = {
  source: 'fallback' | 'primary';
  value: string;
};
const UNSAFE_TRANSLATION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function readTranslation(
  translations: JsonRecord | undefined,
  fallbackTranslations: JsonRecord | undefined,
  translationKey: string
): TranslationLookupResult | undefined {
  if (UNSAFE_TRANSLATION_KEYS.has(translationKey)) return undefined;
  if (translations && Object.prototype.hasOwnProperty.call(translations, translationKey)) {
    const value = translations[translationKey];
    return typeof value === 'string' ? { source: 'primary', value } : undefined;
  }
  if (
    fallbackTranslations &&
    fallbackTranslations !== translations &&
    Object.prototype.hasOwnProperty.call(fallbackTranslations, translationKey)
  ) {
    const value = fallbackTranslations[translationKey];
    return typeof value === 'string' ? { source: 'fallback', value } : undefined;
  }
  return undefined;
}
// Upstream translation paths use a small JSONPath subset: `.name`, `.*`, `[*]`, `['a','b']` and
// `..name`. Anything else is reported and skipped; no expression is ever evaluated.
type TranslationPathSegment =
  | { kind: 'child'; names: string[] }
  | { kind: 'wildcard' }
  | { kind: 'descendant'; names: string[] };
type TranslateFn = (key: string) => string | undefined;
const PATH_NAME = '[A-Za-z0-9_-]+';
const PATH_TOKEN = new RegExp(
  `^(?:\\.\\.(${PATH_NAME})|\\.(${PATH_NAME})|\\[('${PATH_NAME}'(?:,'${PATH_NAME}')*)\\]|\\.\\*|\\[\\*\\])`
);
function toPathSegment(match: RegExpExecArray): TranslationPathSegment {
  if (match[1]) return { kind: 'descendant', names: [match[1]] };
  if (match[2]) return { kind: 'child', names: [match[2]] };
  if (match[3])
    return { kind: 'child', names: [...new Set(match[3].split(',').map((n) => n.slice(1, -1)))] };
  return { kind: 'wildcard' };
}
function tokenizeTranslationPath(rest: string): TranslationPathSegment[] | null {
  const segments: TranslationPathSegment[] = [];
  for (let match = PATH_TOKEN.exec(rest); match; match = PATH_TOKEN.exec(rest)) {
    segments.push(toPathSegment(match));
    rest = rest.slice(match[0].length);
  }
  return rest || !segments.length ? null : segments;
}
const hasUnsafeName = (segment: TranslationPathSegment) =>
  segment.kind !== 'wildcard' && segment.names.some((name) => UNSAFE_TRANSLATION_KEYS.has(name));
function parseTranslationPath(path: unknown): TranslationPathSegment[] | null {
  if (typeof path !== 'string' || !path.startsWith('$')) return null;
  const segments = tokenizeTranslationPath(path.slice(1));
  if (!segments || segments.some(hasUnsafeName)) return null;
  return segments;
}
type JsonContainer = Record<string, unknown> | unknown[];
const isJsonContainer = (node: unknown): node is JsonContainer =>
  node !== null && typeof node === 'object';
const isSafeOwnKey = (node: JsonContainer, key: string) =>
  !UNSAFE_TRANSLATION_KEYS.has(key) && Object.hasOwn(node, key);
function containerKeys(node: JsonContainer, names?: string[]): string[] {
  if (Array.isArray(node)) return names ? [] : Object.keys(node);
  return (names ?? Object.keys(node)).filter((key) => isSafeOwnKey(node, key));
}
const shallowCopy = (node: JsonContainer): JsonContainer =>
  Array.isArray(node) ? [...node] : { ...node };
function updateEntries(
  node: JsonContainer,
  keys: string[],
  update: (value: unknown) => unknown
): JsonContainer {
  let result = node;
  for (const key of keys) {
    const value = (node as Record<string, unknown>)[key];
    const updated = update(value);
    if (updated === value) continue;
    if (result === node) result = shallowCopy(node);
    (result as Record<string, unknown>)[key] = updated;
  }
  return result;
}
const translateLeaf = (node: unknown, translate: TranslateFn) =>
  typeof node === 'string' ? (translate(node) ?? node) : node;
function translateSegment(
  node: JsonContainer,
  segment: TranslationPathSegment,
  visit: (value: unknown, offset: 0 | 1) => unknown
): JsonContainer {
  const next = (value: unknown) => visit(value, 1);
  if (segment.kind === 'wildcard') return updateEntries(node, containerKeys(node), next);
  const matched = updateEntries(node, containerKeys(node, segment.names), next);
  if (segment.kind === 'child') return matched;
  return updateEntries(matched, containerKeys(matched), (value) => visit(value, 0));
}
function translateAtPath(
  node: unknown,
  segments: TranslationPathSegment[],
  index: number,
  translate: TranslateFn
): unknown {
  const segment = segments[index];
  if (!segment) return translateLeaf(node, translate);
  if (!isJsonContainer(node)) return node;
  return translateSegment(node, segment, (value, offset) =>
    translateAtPath(value, segments, index + offset, translate)
  );
}
type TranslationLogger = Pick<TarkovJsonLogger, 'warn'>;
function applyTranslationPath(
  current: unknown,
  path: string,
  translate: TranslateFn,
  log: TranslationLogger,
  requireTranslations: boolean
): unknown {
  const segments = parseTranslationPath(path);
  if (segments) return translateAtPath(current, segments, 0, translate);
  if (requireTranslations) throw new Error('Unsupported json.tarkov.dev translation path');
  log.warn('[TarkovJson] Skipped unsupported translation path', { path });
  return current;
}
function applyTranslations<T>(
  response: TarkovJsonEnvelope<T>,
  primaryTranslations: JsonRecord | undefined,
  fallbackTranslations: JsonRecord | undefined,
  log: TranslationLogger,
  requireTranslations: boolean
): T {
  const translations = primaryTranslations ?? fallbackTranslations;
  if (!translations && requireTranslations)
    throw new Error('Missing json.tarkov.dev season translations');
  if (!translations) return response.data;
  const translate: TranslateFn = (key) => {
    const translation = readTranslation(translations, fallbackTranslations, key);
    if (!translation && requireTranslations)
      throw new Error('Unresolved json.tarkov.dev season translation');
    return translation?.value;
  };
  const translated = (response.translations ?? []).reduce<unknown>(
    (current, path) => applyTranslationPath(current, path, translate, log, requireTranslations),
    response
  );
  return (translated as TarkovJsonEnvelope<T>).data;
}
function neutralizeEnvelope<T>(
  baseResponse: TarkovJsonEnvelope<T>,
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): T {
  const translated = (baseResponse.translations ?? []).reduce<unknown>(
    (current, path) =>
      applyTranslationPath(
        current,
        path,
        (key) =>
          isGameDataString(key)
            ? key
            : upstreamStringKey(options.gameMode ?? 'regular', endpoint, key),
        resolveLogger(options),
        true
      ),
    baseResponse
  );
  return (translated as TarkovJsonEnvelope<T>).data;
}
async function localizeEnvelope<T>(
  baseResponse: TarkovJsonEnvelope<T>,
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): Promise<T> {
  const lang = options.lang?.trim() || ENGLISH_LANGUAGE;
  if (!baseResponse.translations?.length) {
    return baseResponse.data;
  }
  const [primaryResponse, fallbackResponse] = await Promise.allSettled([
    fetchEnvelope<JsonRecord>(buildPath(endpoint, options, lang), options),
    lang === ENGLISH_LANGUAGE
      ? Promise.resolve(undefined)
      : fetchEnvelope<JsonRecord>(buildPath(endpoint, options, ENGLISH_LANGUAGE), options),
  ]);
  return applyTranslations(
    baseResponse,
    primaryResponse.status === 'fulfilled' ? primaryResponse.value.data : undefined,
    fallbackResponse.status === 'fulfilled' ? fallbackResponse.value?.data : undefined,
    resolveLogger(options),
    endpoint === 'season'
  );
}
export const translateEnvelope = <T>(
  response: TarkovJsonEnvelope<T>,
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): T | Promise<T> =>
  options.neutral
    ? neutralizeEnvelope(response, endpoint, options)
    : localizeEnvelope(response, endpoint, options);
