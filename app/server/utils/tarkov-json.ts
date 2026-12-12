import { $fetch } from 'ofetch';
import { useRuntimeConfig } from '#imports';
import { projectBossSpawns } from '@/server/utils/bossSpawnProjection';
import { createLogger } from '@/server/utils/logger';
import { TARKOVTRACKER_USER_AGENT } from '@/server/utils/userAgent';
import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
import { isGameDataString, upstreamStringKey } from '@/utils/gameDataStrings';
import { buildSkillImageUrl } from '@/utils/tarkovUrls';
import { assertTaskImportSource } from '@/utils/taskImportCatalog';
import { normalizeOtherRequirements } from '@/utils/taskOtherRequirements';
import {
  isValidTraderLevel,
  normalizeTraderRequirements,
  resolveRequiredPrestige,
  taskRequirementDiagnostics,
} from '@/utils/taskRequirements';
import type { ValidGameMode } from '@/server/utils/tarkov-cache-config';
import type {
  Craft,
  FinishRewards,
  HideoutStation,
  ObjectiveEquipment,
  PlayerLevel,
  PrestigeLevel,
  TarkovBootstrapQueryResult,
  TarkovHideoutQueryResult,
  TarkovItem,
  TarkovItemsQueryResult,
  TarkovMap,
  TarkovMapSpawnsQueryResult,
  TarkovPrestigeQueryResult,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
  TaskObjective,
  TaskTraderLevelRequirement,
  Trader,
  TraderRequirement,
} from '@/types/tarkov';
const logger = createLogger('TarkovJson');
const TARKOV_JSON_BASE_URL = 'https://json.tarkov.dev';
// ponytail: budget kept under Cloudflare's 100s origin limit so a slow upstream
// fails fast (502 the client retries) instead of a 524. Worst case per route:
// 2 legs (base + lang/en) x (MAX_RETRIES x TIMEOUT + backoff) + overlay ~= 55s.
// Pairs with stale-while-revalidate in edgeCache so warm colos never block.
export const DEFAULT_TIMEOUT_MS = 12000;
export const DEFAULT_MAX_RETRIES = 2;
const ENGLISH_LANGUAGE = 'en';
const PRESTIGE_SOURCE_GAME_MODE = 'regular';
const MAX_DETAILED_OBJECTIVE_ITEMS = 24;
const HIDEOUT_SKILL_REQUIREMENT_SKILLS: Record<string, { id: string; name: string }> = {
  '5d388e97081959000a123acf-2-3': { id: 'Endurance', name: 'Endurance' },
  '5d473c1e081959000e530190-3-5': { id: 'Strength', name: 'Strength' },
  '5d484fb3654e7600681d9314-2-1': { id: 'Endurance', name: 'Endurance' },
  '5d484fc8654e760065037abf-2-3': { id: 'Attention', name: 'Attention' },
  '5d484fcd654e7668ec2ec322-2-2': { id: 'Health', name: 'Health' },
  '5d484fcd654e7668ec2ec322-3-8': { id: 'Vitality', name: 'Vitality' },
  '5d484fd1654e76006732bf2e-3-4': { id: 'Metabolism', name: 'Metabolism' },
  '5d484fdf654e7600691aadf8-2-7': { id: 'Attention', name: 'Attention' },
  '5d494a0e5b56502f18c98a02-1-2': {
    id: 'HideoutManagement',
    name: 'Hideout Management',
  },
};
type JsonRecord = Record<string, unknown>;
export type TarkovJsonEndpoint =
  'crafts' | 'hideout' | 'items' | 'maps' | 'season' | 'tasks' | 'traders';
type TarkovJsonEnvelope<T = unknown> = {
  data: T;
  translations?: string[];
};
type TarkovJsonRequest = {
  headers: Record<string, string>;
  timeout: number;
  retry: number;
};
type TarkovJsonFetcherRequest = <T = unknown>(
  url: string,
  request: TarkovJsonRequest
) => Promise<T>;
type TarkovJsonDependencies = {
  fetcher?: TarkovJsonFetcherRequest;
  logger?: Pick<typeof logger, 'error' | 'warn'>;
  sleep?: (ms: number) => Promise<void>;
};
export type TarkovJsonOptions = {
  gameMode?: ValidGameMode;
  lang?: string;
  neutral?: boolean;
  baseUrl?: string;
  maxRetries?: number;
  timeoutMs?: number;
  deps?: TarkovJsonDependencies;
};
type TarkovJsonPrestigeOptions = TarkovJsonOptions & {
  project?: (payload: JsonTasksPayload) => JsonTasksPayload;
};
type TranslationLookupResult = {
  source: 'fallback' | 'primary';
  value: string;
};
type JsonItemsPayload = {
  items?: unknown;
  itemCategories?: unknown;
  playerLevels?: unknown;
  skills?: unknown;
};
export type JsonTasksPayload = {
  achievements?: unknown;
  questItems?: unknown;
  tasks?: unknown;
  prestige?: unknown;
};
type JsonMapsPayload = {
  maps?: unknown;
  mobs?: unknown;
};
type AdapterContext = {
  itemsById?: Map<string, JsonRecord>;
  itemCategoriesById?: Map<string, JsonRecord>;
  questItemsById?: Map<string, JsonRecord>;
  tasksById?: Map<string, JsonRecord>;
  mapsById?: Map<string, JsonRecord>;
  tradersById?: Map<string, JsonRecord>;
  hideoutById?: Map<string, JsonRecord>;
};
const isRecord = (value: unknown): value is JsonRecord => {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
};
const toRecordArray = (value: unknown): JsonRecord[] => {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (isRecord(value)) return Object.values(value).filter(isRecord);
  return [];
};
const toLookup = (value: unknown): Map<string, JsonRecord> => {
  const entries = toRecordArray(value)
    .map((entry) => [typeof entry.id === 'string' ? entry.id : null, entry] as const)
    .filter((entry): entry is readonly [string, JsonRecord] => Boolean(entry[0]));
  return new Map(entries);
};
const compactObject = <T extends JsonRecord>(value: T): T => {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
};
const stringId = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value;
  if (isRecord(value) && typeof value.id === 'string') return value.id;
  return undefined;
};
const readRecordRef = (value: unknown, ...lookups: Array<Map<string, JsonRecord> | undefined>) => {
  if (isRecord(value)) return value;
  if (typeof value === 'string') {
    for (const lookup of lookups) {
      const record = lookup?.get(value);
      if (record) return record;
    }
    return { id: value };
  }
  return undefined;
};
const buildPath = (endpoint: TarkovJsonEndpoint, options: TarkovJsonOptions, lang?: string) => {
  const gameMode = options.gameMode ?? 'regular';
  return `${gameMode}/${endpoint}${lang ? `_${lang}` : ''}`;
};
function validateEnvelope<T>(payload: unknown, path: string): TarkovJsonEnvelope<T> {
  if (!isRecord(payload) || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: missing data`);
  }
  if (payload.data === null || payload.data === undefined) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: missing data`);
  }
  const translations = payload.translations;
  if (translations !== undefined && !Array.isArray(translations)) {
    throw new Error(`Invalid json.tarkov.dev response for ${path}: translations is not an array`);
  }
  return payload as TarkovJsonEnvelope<T>;
}
function normalizeBaseUrl(value: string | undefined): string {
  const baseUrl = value?.trim().replace(/\/+$/, '');
  return baseUrl || TARKOV_JSON_BASE_URL;
}
function getRuntimeBaseUrl(): string | undefined {
  try {
    const runtimeConfig = useRuntimeConfig();
    return typeof runtimeConfig.tarkovJsonBaseUrl === 'string'
      ? runtimeConfig.tarkovJsonBaseUrl
      : undefined;
  } catch {
    return undefined;
  }
}
function resolveBaseUrl(options: TarkovJsonOptions): string {
  return normalizeBaseUrl(options.baseUrl || getRuntimeBaseUrl());
}
async function fetchEnvelope<T>(
  path: string,
  options: TarkovJsonOptions
): Promise<TarkovJsonEnvelope<T>> {
  const fetcher = options.deps?.fetcher ?? ($fetch as TarkovJsonFetcherRequest);
  const fetcherLogger = resolveLogger(options);
  const sleep =
    options.deps?.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const maxRetries = Number.isFinite(options.maxRetries)
    ? Math.max(1, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES))
    : DEFAULT_MAX_RETRIES;
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.max(1000, Math.floor(options.timeoutMs ?? DEFAULT_TIMEOUT_MS))
    : DEFAULT_TIMEOUT_MS;
  const url = `${resolveBaseUrl(options)}/${path}`;
  const cacheKey = `${url}|${timeoutMs}|${maxRetries}`;
  const existing = inFlightEnvelopeFetches.get(cacheKey);
  if (existing) {
    return validateEnvelope<T>(await existing, path);
  }
  const fetchPromise = fetchEnvelopePayload(url, path, {
    fetcher,
    fetcherLogger,
    maxRetries,
    sleep,
    timeoutMs,
  });
  inFlightEnvelopeFetches.set(cacheKey, fetchPromise);
  try {
    return validateEnvelope<T>(await fetchPromise, path);
  } finally {
    if (inFlightEnvelopeFetches.get(cacheKey) === fetchPromise) {
      inFlightEnvelopeFetches.delete(cacheKey);
    }
  }
}
const inFlightEnvelopeFetches = new Map<string, Promise<unknown>>();
async function fetchEnvelopePayload(
  url: string,
  path: string,
  options: {
    fetcher: TarkovJsonFetcherRequest;
    fetcherLogger: Pick<typeof logger, 'error' | 'warn'>;
    maxRetries: number;
    sleep: (ms: number) => Promise<void>;
    timeoutMs: number;
  }
): Promise<unknown> {
  const { fetcher, fetcherLogger, maxRetries, sleep, timeoutMs } = options;
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fetcher<unknown>(url, {
        headers: { Accept: 'application/json', 'User-Agent': TARKOVTRACKER_USER_AGENT },
        timeout: timeoutMs,
        retry: 0,
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const isLastAttempt = attempt === maxRetries;
      if (isLastAttempt) {
        fetcherLogger.error(`[TarkovJson] All ${maxRetries} attempts failed`, {
          error: lastError,
          path,
        });
      } else {
        const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        fetcherLogger.warn(
          `[TarkovJson] Attempt ${attempt}/${maxRetries} failed, retrying in ${delayMs}ms`,
          { error: lastError, path }
        );
        await sleep(delayMs);
      }
      continue;
    }
  }
  throw lastError || new Error(`Failed to fetch ${path}`);
}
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
type TranslationLogger = Pick<typeof logger, 'warn'>;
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
const resolveLogger = (options: TarkovJsonOptions) => options.deps?.logger ?? logger;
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
const translateEnvelope = <T>(
  response: TarkovJsonEnvelope<T>,
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): T | Promise<T> =>
  options.neutral
    ? neutralizeEnvelope(response, endpoint, options)
    : localizeEnvelope(response, endpoint, options);
export async function fetchTarkovJsonEndpoint<T>(
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions = {}
): Promise<T> {
  const response = await fetchEnvelope<T>(buildPath(endpoint, options), options);
  return translateEnvelope(response, endpoint, options);
}
/** Fetch only one flat translation envelope. Dataset requests never call this in neutral mode. */
export async function fetchTarkovJsonStrings(
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): Promise<Record<string, unknown>> {
  const response = await fetchEnvelope<JsonRecord>(
    buildPath(endpoint, options, options.lang ?? ENGLISH_LANGUAGE),
    options
  );
  if (!isRecord(response.data)) throw new Error('Invalid upstream translation table');
  return response.data;
}
const catalogLink = (value: unknown): string | undefined =>
  isGameDataString(value) ? `@tt:link:${value.slice(4)}` : toTrustedGameLinkUrl(value);
function adaptCategoryRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.itemCategoriesById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
    normalizedName: typeof raw.normalizedName === 'string' ? raw.normalizedName : undefined,
  });
}
const ITEM_STRING_FIELDS = [
  'shortName',
  'name',
  'normalizedName',
  'image512pxLink',
  'image8xLink',
  'gridImageLink',
  'baseImageLink',
  'iconLink',
  'backgroundColor',
] as const;
function adaptItemFields(raw: JsonRecord, id: string): JsonRecord {
  const fields: JsonRecord = {
    id: typeof raw.id === 'string' ? raw.id : id,
    link: catalogLink(raw.link),
    wikiLink: catalogLink(raw.wikiLink),
  };
  for (const key of ITEM_STRING_FIELDS) {
    if (typeof raw[key] === 'string') fields[key] = raw[key];
  }
  return fields;
}
function adaptItemRef(value: unknown, context: AdapterContext): TarkovItem {
  const id = stringId(value) ?? '';
  const raw = readRecordRef(value, context.itemsById, context.questItemsById);
  if (!raw) return { id };
  const rawProperties = isRecord(raw.properties) ? { ...raw.properties } : undefined;
  if (rawProperties && typeof rawProperties.defaultPreset === 'string') {
    rawProperties.defaultPreset = adaptItemRef(rawProperties.defaultPreset, context);
  }
  return compactObject({
    ...adaptItemFields(raw, id),
    properties: rawProperties,
  }) as TarkovItem;
}
const DEFAULT_PRESET_STRING_FIELDS = ['iconLink', 'image512pxLink', 'backgroundColor'] as const;
function adaptObjectiveDefaultPreset(properties: unknown, context: AdapterContext) {
  const ref = isRecord(properties) ? properties.defaultPreset : undefined;
  const raw = isRecord(ref) ? ref : readRecordRef(ref, context.itemsById);
  if (!raw) return undefined;
  const preset: JsonRecord = { id: stringId(raw) };
  for (const key of DEFAULT_PRESET_STRING_FIELDS) {
    if (typeof raw[key] === 'string') preset[key] = raw[key];
  }
  return compactObject(preset);
}
function adaptObjectiveItemRef(value: unknown, context: AdapterContext): TarkovItem {
  const id = stringId(value) ?? '';
  const raw = readRecordRef(value, context.itemsById, context.questItemsById);
  if (!raw) return { id };
  const defaultPreset = adaptObjectiveDefaultPreset(raw.properties, context);
  return compactObject({
    ...adaptItemFields(raw, id),
    properties: defaultPreset ? { defaultPreset } : undefined,
  }) as TarkovItem;
}
function adaptObjectiveEquipment(
  value: unknown,
  context: AdapterContext
): ObjectiveEquipment | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return adaptObjectiveItemRef(value, context);
  // An empty list is known empty; malformed leaves remain explicit unknown references.
  return value.map((entry) =>
    Array.isArray(entry)
      ? entry.map((item) => adaptObjectiveItemRef(item, context))
      : adaptObjectiveItemRef(entry, context)
  );
}
function adaptObjectiveItemRefs(
  values: unknown,
  context: AdapterContext
): TarkovItem[] | undefined {
  if (!Array.isArray(values)) return undefined;
  return values
    .map((item, index) => {
      if (index < MAX_DETAILED_OBJECTIVE_ITEMS) return adaptObjectiveItemRef(item, context);
      const id = stringId(item);
      return id ? ({ id } as TarkovItem) : undefined;
    })
    .filter((item): item is TarkovItem => Boolean(item?.id));
}
function adaptItem(raw: JsonRecord, context: AdapterContext, lite = false): TarkovItem {
  const base = adaptItemRef(raw, context);
  if (lite) return base;
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map((category) => adaptCategoryRef(category, context)).filter(Boolean)
    : undefined;
  const containsItems = Array.isArray(raw.containsItems)
    ? raw.containsItems.filter(isRecord).map((entry) => ({
        item: adaptItemRef(entry.item, context),
        count: typeof entry.count === 'number' ? entry.count : 1,
      }))
    : undefined;
  return compactObject({
    ...raw,
    ...base,
    link: base.link,
    wikiLink: base.wikiLink,
    categories,
    category: categories?.[0],
    containsItems,
  }) as TarkovItem;
}
function adaptMapRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.mapsById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
  });
}
function adaptTraderRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.tradersById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
    normalizedName: typeof raw.normalizedName === 'string' ? raw.normalizedName : undefined,
    imageLink: typeof raw.imageLink === 'string' ? raw.imageLink : undefined,
  });
}
function adaptHideoutRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.hideoutById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
  });
}
function adaptRequiredKeys(value: unknown, context: AdapterContext): TarkovItem[][] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((group) => {
      const rawGroup = Array.isArray(group) ? group : [group];
      return rawGroup.map((item) => adaptObjectiveItemRef(item, context)).filter((item) => item.id);
    })
    .filter((group) => group.length > 0);
}
function adaptZone(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
function adaptMapWithPositions(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
function adaptObjective(raw: JsonRecord, context: AdapterContext): TaskObjective {
  const skillName = typeof raw.skill === 'string' ? raw.skill : undefined;
  const skillLevelValue = typeof raw.level === 'number' ? raw.level : raw.skillLevel;
  const stationValue = raw.hideoutStation ?? raw.station;
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    maps: Array.isArray(raw.maps)
      ? raw.maps.map((map) => adaptMapRef(map, context)).filter(Boolean)
      : undefined,
    zones: Array.isArray(raw.zones) ? raw.zones.map((zone) => adaptZone(zone, context)) : undefined,
    possibleLocations: Array.isArray(raw.possibleLocations)
      ? raw.possibleLocations.map((location) => adaptMapWithPositions(location, context))
      : undefined,
    requiredKeys: adaptRequiredKeys(raw.requiredKeys, context),
    item: raw.item ? adaptObjectiveItemRef(raw.item, context) : undefined,
    items: adaptObjectiveItemRefs(raw.items, context),
    markerItem: raw.markerItem ? adaptObjectiveItemRef(raw.markerItem, context) : undefined,
    questItem: raw.questItem ? adaptItemRef(raw.questItem, context) : undefined,
    containsAll: Array.isArray(raw.containsAll)
      ? raw.containsAll.map((item) => adaptObjectiveItemRef(item, context))
      : undefined,
    useAny: Array.isArray(raw.useAny)
      ? raw.useAny.map((item) => adaptObjectiveItemRef(item, context))
      : undefined,
    usingWeapon: adaptObjectiveEquipment(raw.usingWeapon, context),
    usingWeaponMods: adaptObjectiveEquipment(raw.usingWeaponMods, context),
    wearing: adaptObjectiveEquipment(raw.wearing, context),
    notWearing: adaptObjectiveEquipment(raw.notWearing, context),
    hideoutStation: stationValue ? adaptHideoutRef(stationValue, context) : undefined,
    skillLevel:
      skillName && typeof skillLevelValue === 'number'
        ? {
            name: skillName,
            level: skillLevelValue,
            skill: { id: skillName, name: skillName, imageLink: buildSkillImageUrl(skillName) },
          }
        : raw.skillLevel,
    task: raw.task ? adaptTaskRef(raw.task, context) : undefined,
    trader: raw.trader ? adaptTraderRef(raw.trader, context) : undefined,
  }) as TaskObjective;
}
function adaptTaskRef(value: unknown, context: AdapterContext) {
  const id = stringId(value);
  if (!id) return undefined;
  const raw = context.tasksById?.get(id);
  return compactObject({
    id,
    name: typeof raw?.name === 'string' ? raw.name : undefined,
    wikiLink: catalogLink(raw?.wikiLink),
  });
}
function adaptTaskRequirement(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    task: adaptTaskRef(raw.task, context),
  });
}
function adaptTraderRequirement(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    trader: adaptTraderRef(raw.trader, context),
  });
}
const onlyIfPopulated = <T>(items: T[]): T[] | undefined => (items.length > 0 ? items : undefined);
function readFiniteLevel(adapted: TraderRequirement & { level?: number }): number | undefined {
  const level = adapted.level ?? adapted.value;
  return typeof level === 'number' && isValidTraderLevel(level) ? level : undefined;
}
function pushTraderRequirement(
  adapted: (TraderRequirement & { level?: number }) | undefined,
  traderLevelRequirements: TaskTraderLevelRequirement[],
  traderRequirements: TraderRequirement[]
): void {
  if (!adapted) return;
  if (adapted.requirementType !== 'level') {
    traderRequirements.push(adapted);
    return;
  }
  const level = readFiniteLevel(adapted);
  if (level === undefined) return;
  traderLevelRequirements.push({
    id: adapted.id,
    trader: adapted.trader,
    level,
    requirementType: 'level',
    compareMethod: adapted.compareMethod,
  });
}
function adaptTraderRequirements(
  raw: unknown,
  context: AdapterContext
): {
  traderLevelRequirements?: TaskTraderLevelRequirement[];
  traderRequirements?: TraderRequirement[];
} {
  if (!Array.isArray(raw)) return {};
  const traderLevelRequirements: TaskTraderLevelRequirement[] = [];
  const traderRequirements: TraderRequirement[] = [];
  for (const requirement of raw) {
    pushTraderRequirement(
      adaptTraderRequirement(requirement, context) as
        (TraderRequirement & { level?: number }) | undefined,
      traderLevelRequirements,
      traderRequirements
    );
  }
  return {
    traderLevelRequirements: onlyIfPopulated(traderLevelRequirements),
    traderRequirements: onlyIfPopulated(traderRequirements),
  };
}
/** Upstream reports "no delay" as 0 or omits the field; only a real delay is carried. */
const positiveSeconds = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
function adaptTaskCore(raw: JsonRecord, context: AdapterContext): Task {
  return compactObject({
    id: stringId(raw) ?? '',
    name: typeof raw.name === 'string' ? raw.name : undefined,
    trader: adaptTraderRef(raw.trader, context),
    map: adaptMapRef(raw.map, context),
    kappaRequired: typeof raw.kappaRequired === 'boolean' ? raw.kappaRequired : undefined,
    lightkeeperRequired:
      typeof raw.lightkeeperRequired === 'boolean' ? raw.lightkeeperRequired : undefined,
    experience: typeof raw.experience === 'number' ? raw.experience : undefined,
    wikiLink: catalogLink(raw.wikiLink),
    minPlayerLevel: typeof raw.minPlayerLevel === 'number' ? raw.minPlayerLevel : undefined,
    availableDelaySecondsMin: positiveSeconds(raw.availableDelaySecondsMin),
    availableDelaySecondsMax: positiveSeconds(raw.availableDelaySecondsMax),
    requiredPrestige: resolveRequiredPrestige(raw.requiredPrestige),
    taskRequirements: Array.isArray(raw.taskRequirements)
      ? raw.taskRequirements.map((requirement) => adaptTaskRequirement(requirement, context))
      : undefined,
    // Dropping a declared gate above must stay observable, or a malformed gate reads as no gate.
    otherRequirements: onlyIfPopulated(normalizeOtherRequirements(raw.otherRequirements)),
    requirementDiagnostics: onlyIfPopulated(taskRequirementDiagnostics(raw)),
    objectives: [],
    failConditions: [],
    ...adaptTraderRequirements(raw.traderRequirements, context),
    normalizedTraderRequirements: normalizeTraderRequirements(
      Array.isArray(raw.traderRequirements)
        ? raw.traderRequirements.map((requirement) => adaptTraderRequirement(requirement, context))
        : raw.traderRequirements
    ),
    factionName: typeof raw.factionName === 'string' ? raw.factionName : undefined,
  }) as Task;
}
function adaptMap(raw: JsonRecord, mobs: unknown): TarkovMap {
  const id = stringId(raw) ?? '';
  return compactObject({
    ...raw,
    bossSpawns: projectBossSpawns(raw.bosses, mobs, id),
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
  }) as TarkovMap;
}
function adaptTrader(raw: JsonRecord): Trader {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
  }) as Trader;
}
function adaptReward(raw: unknown, context: AdapterContext): FinishRewards | undefined {
  if (!isRecord(raw)) return undefined;
  return compactObject({
    ...raw,
    traderStanding: Array.isArray(raw.traderStanding)
      ? raw.traderStanding.filter(isRecord).map((entry) => ({
          ...entry,
          trader: adaptTraderRef(entry.trader, context),
        }))
      : undefined,
    items: Array.isArray(raw.items)
      ? raw.items.filter(isRecord).map((entry) => ({
          ...entry,
          item: adaptItemRef(entry.item, context),
        }))
      : undefined,
    offerUnlock: Array.isArray(raw.offerUnlock)
      ? raw.offerUnlock.filter(isRecord).map((entry) => ({
          ...entry,
          trader: adaptTraderRef(entry.trader, context),
          item: adaptItemRef(entry.item, context),
        }))
      : undefined,
    skillLevelReward: Array.isArray(raw.skillLevelReward)
      ? raw.skillLevelReward.filter(isRecord).map((entry) => {
          const skillName = typeof entry.skill === 'string' ? entry.skill : entry.name;
          return compactObject({
            ...entry,
            name: typeof entry.name === 'string' ? entry.name : skillName,
            skill:
              typeof skillName === 'string'
                ? {
                    id: skillName,
                    name: skillName,
                    imageLink: buildSkillImageUrl(skillName),
                  }
                : undefined,
          });
        })
      : undefined,
  }) as FinishRewards;
}
function adaptTaskObjectives(
  raw: JsonRecord,
  context: AdapterContext
): Pick<Task, 'failConditions' | 'id' | 'objectives'> {
  return {
    id: stringId(raw) ?? '',
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.filter(isRecord).map((objective) => adaptObjective(objective, context))
      : [],
    failConditions: Array.isArray(raw.failConditions)
      ? raw.failConditions.filter(isRecord).map((objective) => adaptObjective(objective, context))
      : [],
  };
}
function adaptTaskRewards(
  raw: JsonRecord,
  context: AdapterContext
): Pick<Task, 'failureOutcome' | 'finishRewards' | 'id' | 'startRewards'> {
  return compactObject({
    id: stringId(raw) ?? '',
    startRewards: adaptReward(raw.startRewards, context),
    finishRewards: adaptReward(raw.finishRewards, context),
    failureOutcome: adaptReward(raw.failureOutcome, context),
  }) as Pick<Task, 'failureOutcome' | 'finishRewards' | 'id' | 'startRewards'>;
}
function adaptHideoutRequirement(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  const attributes = isRecord(raw.attributes)
    ? Object.entries(raw.attributes).map(([name, value]) => ({
        type: name,
        name,
        value: String(value),
      }))
    : raw.attributes;
  const skillValue = raw.skill;
  const skillFallback =
    typeof raw.id === 'string' ? HIDEOUT_SKILL_REQUIREMENT_SKILLS[raw.id] : undefined;
  const skillName =
    isRecord(skillValue) && typeof skillValue.name === 'string'
      ? skillValue.name
      : typeof skillValue === 'string'
        ? skillValue
        : typeof raw.name === 'string'
          ? raw.name
          : skillFallback?.name;
  const skillId =
    isRecord(skillValue) && typeof skillValue.id === 'string'
      ? skillValue.id
      : skillFallback?.id || skillName;
  return compactObject({
    ...raw,
    attributes,
    item: raw.item ? adaptItemRef(raw.item, context) : undefined,
    name: skillName,
    quantity: typeof raw.quantity === 'number' ? raw.quantity : raw.count,
    skill:
      skillName && skillId
        ? {
            id: skillId,
            name: skillName,
          }
        : undefined,
    station: raw.station ? adaptHideoutRef(raw.station, context) : undefined,
    trader: raw.trader ? adaptTraderRef(raw.trader, context) : undefined,
  });
}
function adaptCraftQuestItem(raw: JsonRecord, context: AdapterContext) {
  return adaptHideoutRequirement(
    { ...raw, count: raw.count ?? 1, consumed: raw.consumed === true },
    context
  );
}
function adaptHideoutCraft(craft: JsonRecord, context: AdapterContext) {
  return compactObject({
    ...craft,
    requiredItems: Array.isArray(craft.requiredItems)
      ? craft.requiredItems.map((item) => adaptHideoutRequirement(item, context))
      : [],
    requiredQuestItems: Array.isArray(craft.requiredQuestItems)
      ? craft.requiredQuestItems.filter(isRecord).map((item) => adaptCraftQuestItem(item, context))
      : undefined,
    rewardItems: Array.isArray(craft.rewardItems)
      ? craft.rewardItems.map((item) => adaptHideoutRequirement(item, context))
      : [],
  });
}
function adaptHideoutStation(raw: JsonRecord, context: AdapterContext): HideoutStation {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    levels: Array.isArray(raw.levels)
      ? raw.levels.filter(isRecord).map((level) =>
          compactObject({
            ...level,
            itemRequirements: Array.isArray(level.itemRequirements)
              ? level.itemRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            stationLevelRequirements: Array.isArray(level.stationLevelRequirements)
              ? level.stationLevelRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            skillRequirements: Array.isArray(level.skillRequirements)
              ? level.skillRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            traderRequirements: Array.isArray(level.traderRequirements)
              ? level.traderRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            crafts: Array.isArray(level.crafts)
              ? level.crafts.filter(isRecord).map((craft) => adaptHideoutCraft(craft, context))
              : [],
          })
        )
      : [],
  }) as HideoutStation;
}
function adaptPrestigeLevel(raw: JsonRecord, context: AdapterContext): PrestigeLevel {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    level: typeof raw.level === 'number' ? raw.level : raw.prestigeLevel,
    prestigeLevel: typeof raw.prestigeLevel === 'number' ? raw.prestigeLevel : raw.level,
    conditions: Array.isArray(raw.conditions)
      ? raw.conditions.filter(isRecord).map((condition) => adaptObjective(condition, context))
      : [],
    rewards: adaptReward(raw.rewards, context) ?? raw.rewards,
  }) as PrestigeLevel;
}
function buildItemsContext(itemsPayload: JsonItemsPayload): AdapterContext {
  const itemsById = toLookup(itemsPayload.items);
  return {
    itemsById,
    itemCategoriesById: toLookup(itemsPayload.itemCategories),
  };
}
function buildContext(options: {
  hideoutPayload?: unknown;
  itemsPayload?: JsonItemsPayload;
  mapsPayload?: JsonMapsPayload;
  tasksPayload?: JsonTasksPayload;
  tradersPayload?: unknown;
}): AdapterContext {
  return {
    ...buildItemsContext(options.itemsPayload ?? {}),
    hideoutById: toLookup(options.hideoutPayload),
    mapsById: toLookup(options.mapsPayload?.maps),
    questItemsById: toLookup(options.tasksPayload?.questItems),
    tasksById: toLookup(options.tasksPayload?.tasks),
    tradersById: toLookup(options.tradersPayload),
  };
}
export function adaptItemsResponse(
  itemsPayload: JsonItemsPayload,
  options: { lite?: boolean } = {}
): { data: TarkovItemsQueryResult } {
  const context = buildItemsContext(itemsPayload);
  return {
    data: {
      items: toRecordArray(itemsPayload.items).map((item) =>
        adaptItem(item, context, options.lite)
      ),
    },
  };
}
export function adaptBootstrapResponse(itemsPayload: JsonItemsPayload): {
  data: TarkovBootstrapQueryResult;
} {
  return {
    data: {
      playerLevels: Array.isArray(itemsPayload.playerLevels)
        ? (itemsPayload.playerLevels as PlayerLevel[])
        : [],
    },
  };
}
export function adaptTasksCoreResponse(
  tasksPayload: JsonTasksPayload,
  mapsPayload: JsonMapsPayload,
  tradersPayload: unknown
): { data: TarkovTasksCoreQueryResult } {
  const context = buildContext({ mapsPayload, tasksPayload, tradersPayload });
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskCore(task, context)),
      maps: toRecordArray(mapsPayload.maps).map((map) => adaptMap(map, mapsPayload.mobs)),
      traders: toRecordArray(tradersPayload).map(adaptTrader),
    },
  };
}
export function adaptMapSpawnsResponse(mapsPayload: JsonMapsPayload): {
  data: TarkovMapSpawnsQueryResult;
} {
  return {
    data: {
      maps: toRecordArray(mapsPayload.maps).map((map) => ({
        id: stringId(map) ?? '',
        name: typeof map.name === 'string' ? map.name : '',
        spawns: Array.isArray(map.spawns) ? map.spawns : [],
      })),
    },
  };
}
export function adaptTaskObjectivesResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    hideoutPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    mapsPayload?: JsonMapsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovTaskObjectivesQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskObjectives(task, context)),
    },
  };
}
/** Combines all import fields from the same raw task set before one overlay application. */
export function adaptTasksImportResponse(
  tasksPayload: JsonTasksPayload,
  options: { hideoutPayload?: unknown; tradersPayload?: unknown } = {}
): { data: { tasks: Task[] } } {
  assertTaskImportSource(tasksPayload);
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => ({
        ...adaptTaskCore(task, context),
        ...adaptTaskObjectives(task, context),
      })),
    },
  };
}
export function adaptTaskRewardsResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovTaskRewardsQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskRewards(task, context)),
    },
  };
}
function readUpstreamCrafts(payload: unknown) {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new Error('Missing upstream hideout recipes');
  }
  const crafts = new Map<string, JsonRecord>();
  for (const raw of payload as unknown[]) {
    const id = stringId(raw);
    if (!isRecord(raw) || !id || crafts.has(id)) {
      throw new Error('Invalid or duplicate upstream hideout recipe');
    }
    if (!isRecord(raw.productItem) || !stringId(raw.productItem.item)) {
      throw new Error(`Missing product for hideout recipe ${id}`);
    }
    crafts.set(id, raw);
  }
  return crafts;
}
const craftLocation = (station: unknown, level: unknown) => `${station}:${level}`;
function attachUpstreamCrafts(
  stations: HideoutStation[],
  payload: unknown,
  context: AdapterContext
) {
  const crafts = readUpstreamCrafts(payload);
  const locations = new Map(
    stations.flatMap((station) =>
      station.levels.map(
        (level) =>
          [craftLocation(station.id, level.level), { level, incoming: [] as Craft[] }] as const
      )
    )
  );
  for (const [id, { productItem, ...craft }] of crafts) {
    const location = locations.get(craftLocation(craft.station, craft.level));
    if (!location) throw new Error(`Unknown station or level for hideout recipe ${id}`);
    const rawUnlock = readRecordRef(craft.taskUnlock);
    const taskUnlock = stringId(rawUnlock) ? rawUnlock : null;
    const adapted = adaptHideoutCraft(
      {
        ...craft,
        rewardItems: [productItem],
        taskUnlock,
        unlockState: taskUnlock ? 'task' : 'unknown',
      },
      context
    );
    location.incoming.push(adapted as Craft);
  }
  for (const { level, incoming } of locations.values()) {
    level.crafts = [...level.crafts.filter((craft) => !crafts.has(craft.id)), ...incoming];
  }
}
export function adaptHideoutResponse(
  hideoutPayload: unknown,
  options: {
    craftsPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovHideoutQueryResult } {
  const context = buildContext({ ...options, hideoutPayload });
  const hideoutStations = toRecordArray(hideoutPayload).map((station) =>
    adaptHideoutStation(station, context)
  );
  if (options.craftsPayload !== undefined) {
    attachUpstreamCrafts(hideoutStations, options.craftsPayload, context);
  }
  return { data: { hideoutStations } };
}
/** Fill sparse craft refs after upstream and supplemental recipes have been joined. */
export function hydrateCraftQuestItems(
  stations: HideoutStation[],
  tasksPayload: JsonTasksPayload
): HideoutStation[] {
  const questItemsById = toLookup(tasksPayload.questItems);
  const resolve = <T extends { item: TarkovItem }>(requirement: T): T => {
    const item = requirement.item;
    if (!item?.id || !questItemsById.has(item.id)) return requirement;
    return {
      ...requirement,
      item: { ...adaptItemRef(item.id, { questItemsById }), ...item },
    };
  };
  return stations.map((station) => ({
    ...station,
    levels: station.levels.map((level) => ({
      ...level,
      crafts: level.crafts.map((craft) => ({
        ...craft,
        requiredItems: craft.requiredItems.map(resolve),
        requiredQuestItems: craft.requiredQuestItems?.map(resolve),
        rewardItems: craft.rewardItems.map(resolve),
      })),
    })),
  }));
}
export function adaptPrestigeResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    hideoutPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovPrestigeQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      prestige: toRecordArray(tasksPayload.prestige).map((prestige) =>
        adaptPrestigeLevel(prestige, context)
      ),
    },
  };
}
export function createTarkovJsonBootstrapFetcher(options: TarkovJsonOptions) {
  // Player levels are numeric, so only the base envelope is needed; skipping the language
  // envelopes saves two multi-megabyte upstream subrequests per cache miss.
  return async () =>
    adaptBootstrapResponse(
      (await fetchEnvelope<JsonItemsPayload>(buildPath('items', options), options)).data
    );
}
// Only exact declarations whose fields the lite adapter discards are omitted.
// Unfamiliar/overlapping paths still use the full translator, including its guards.
const OMITTED_LITE_ITEM_TRANSLATIONS = new Set([
  '$.data.items.*.description',
  '$.data.fleaMarket.*.name',
  '$.data.armorMaterial.*.name',
  '$.data.skills.*.name',
  '$.data.itemCategories.*.name',
  '$.data.handbookCategories.*.name',
]);
async function fetchItemsLitePayload(options: TarkovJsonOptions): Promise<JsonItemsPayload> {
  const response = await fetchEnvelope<JsonItemsPayload>(buildPath('items', options), options);
  // The upstream envelope may be shared by concurrent full/lite and locale requests.
  return translateEnvelope(
    {
      ...response,
      translations: response.translations?.filter(
        (path) => !OMITTED_LITE_ITEM_TRANSLATIONS.has(path)
      ),
    },
    'items',
    options
  );
}
export function createTarkovJsonItemsFetcher(
  options: TarkovJsonOptions,
  adapterOptions: { lite?: boolean } = {}
) {
  return async () =>
    adaptItemsResponse(
      await (adapterOptions.lite
        ? fetchItemsLitePayload(options)
        : fetchTarkovJsonEndpoint<JsonItemsPayload>('items', options)),
      adapterOptions
    );
}
export function createTarkovJsonTasksCoreFetcher(options: TarkovJsonOptions) {
  return async () => {
    const [tasksPayload, mapsPayload, tradersPayload] = await Promise.all([
      fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
      fetchTarkovJsonEndpoint<JsonMapsPayload>('maps', options),
      fetchTarkovJsonEndpoint<unknown>('traders', options),
    ]);
    return adaptTasksCoreResponse(tasksPayload, mapsPayload, tradersPayload);
  };
}
export function createTarkovJsonMapSpawnsFetcher(options: TarkovJsonOptions) {
  return async () =>
    adaptMapSpawnsResponse(await fetchTarkovJsonEndpoint<JsonMapsPayload>('maps', options));
}
export function createTarkovJsonTaskObjectivesFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
        fetchTarkovJsonEndpoint<unknown>('hideout', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
      ]);
      return adaptTaskObjectivesResponse(tasksPayload, {
        hideoutPayload,
        tradersPayload,
      });
    } catch (error) {
      logger.error('Failed to build task objectives payload from tasks, hideout, and traders', {
        error,
      });
      throw error;
    }
  };
}
/** English import snapshots are generated off the Worker request path by precompute. */
export function createTarkovJsonTasksImportFetcher(options: TarkovJsonOptions) {
  return async () => {
    const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
      fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
      fetchTarkovJsonEndpoint<unknown>('hideout', options),
      fetchTarkovJsonEndpoint<unknown>('traders', options),
    ]);
    return adaptTasksImportResponse(tasksPayload, { hideoutPayload, tradersPayload });
  };
}
export function createTarkovJsonTaskRewardsFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [tasksPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
      ]);
      return adaptTaskRewardsResponse(tasksPayload, { tradersPayload });
    } catch (error) {
      logger.error('Failed to build task rewards payload from tasks and traders', { error });
      throw error;
    }
  };
}
export function createTarkovJsonHideoutFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [hideoutPayload, tradersPayload, craftsPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<unknown>('hideout', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
        fetchTarkovJsonEndpoint<unknown>('crafts', options),
      ]);
      return adaptHideoutResponse(hideoutPayload, { tradersPayload, craftsPayload });
    } catch (error) {
      logger.error('Failed to build hideout payload from stations, traders and crafts', { error });
      throw error;
    }
  };
}
export function createTarkovJsonPrestigeFetcher(options: TarkovJsonPrestigeOptions) {
  const sourceOptions: TarkovJsonOptions = {
    ...options,
    gameMode: options.gameMode ?? PRESTIGE_SOURCE_GAME_MODE,
  };
  return async () => {
    try {
      const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', sourceOptions),
        fetchTarkovJsonEndpoint<unknown>('hideout', sourceOptions),
        fetchTarkovJsonEndpoint<unknown>('traders', sourceOptions),
      ]);
      return adaptPrestigeResponse(options.project ? options.project(tasksPayload) : tasksPayload, {
        hideoutPayload,
        tradersPayload,
      });
    } catch (error) {
      logger.error('Failed to build prestige payload from tasks, hideout, and traders', {
        error,
      });
      throw error;
    }
  };
}
