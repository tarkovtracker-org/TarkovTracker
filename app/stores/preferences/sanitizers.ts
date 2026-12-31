import { isValidPrimaryView, type TaskPrimaryView } from '@/types/taskFilter';
import { isValidSortDirection, type TaskSortDirection } from '@/types/taskSort';
import { DEFAULT_KEYBINDS, sanitizeKeybind } from '@/utils/keybinds';
import { logger } from '@/utils/logger';
import { normalizeSavedMapLayerVisibility } from '@/utils/maps/mapLayerVisibility';
import { normalizeTaskIdList } from '@/utils/maps/mapTaskVisibility';
import {
  normalizeMapObjectiveColorMode,
  normalizeMapObjectivePalette,
  normalizeMapTaskColors,
} from '@/utils/maps/objectiveColors';
import {
  normalizeNeededItemsCardStyle,
  normalizeNeededItemsFilterType,
  normalizeNeededItemsFirFilter,
  normalizeNeededItemsSortBy,
  normalizeNeededItemsSortDirection,
  normalizeNeededItemsViewMode,
} from '@/utils/neededItems/neededItemsFilterNormalization';
import { normalizeSecondaryView, normalizeSortMode } from '@/utils/taskTypeFilters';
import type { PreferencesState } from '@/stores/usePreferences';
import type { NeededItemsFilterType } from '@/utils/neededItems/neededitems-constants';
export type PersistedPreferencesState = Partial<
  Omit<PreferencesState, 'saving' | 'mapRecommendation' | 'taskTeammatesPresent'>
>;
export type PersistedPreferencesStateWithLegacy = PersistedPreferencesState & {
  taskCardDensity?: unknown;
  useAutomaticLevelCalculation?: unknown;
  neededItemsHideCollected?: boolean;
  onlyTasksWithSuggestedKeys?: boolean;
  hideoutSortReadyFirst?: unknown;
  hideoutCollapseCompleted?: unknown;
};
// Keys from retired or renamed preferences; a saved state holding any of them is re-persisted after
// sanitizing.
const LEGACY_PREFERENCE_KEYS = [
  'useAutomaticLevelCalculation',
  'taskCardDensity',
  'hideoutSortReadyFirst',
  'hideoutCollapseCompleted',
  'neededItemsHideCollected',
  'onlyTasksWithSuggestedKeys',
] as const;
export const requiresLegacyPreferencesMigration = (
  persistedState: PersistedPreferencesStateWithLegacy
): boolean => LEGACY_PREFERENCE_KEYS.some((key) => key in persistedState);
const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const isBlockedBrowserObject = (value: object): boolean => {
  const tag = Object.prototype.toString.call(value);
  return (
    tag === '[object Window]' ||
    tag === '[object DOMWindow]' ||
    tag === '[object Document]' ||
    tag === '[object Location]' ||
    tag.endsWith('Event]') ||
    tag.startsWith('[object HTML')
  );
};
const extractSelectionString = (value: unknown): string | null => {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'value' in value) {
    const candidate = (value as { value?: unknown }).value;
    return typeof candidate === 'string' ? candidate : null;
  }
  return null;
};
type CloneReferences = WeakMap<object, unknown>;
const PROTOTYPE_POLLUTING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const unwrapReactiveValue = (value: unknown): unknown =>
  value !== null && typeof value === 'object' ? toRaw(value) : value;
// Objects whose prototype chain lacks this realm's Object.prototype (null-prototype or cross-realm
// objects) fail this check and are returned as-is rather than copied.
const isTraversableObject = (value: unknown): value is object =>
  value instanceof Object && typeof value !== 'function';
const cloneNonTraversableValue = (value: unknown): unknown => {
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'function' || typeof value === 'symbol') {
    return undefined;
  }
  return value;
};
const cloneArrayValue = (value: unknown[], seen: CloneReferences): unknown[] => {
  const clonedArray: unknown[] = [];
  seen.set(value, clonedArray);
  for (const item of value) {
    const clonedItem = cloneSerializablePreferencesValue(item, seen);
    clonedArray.push(clonedItem === undefined ? null : clonedItem);
  }
  return clonedArray;
};
const cloneRecordValue = (
  value: Record<string, unknown>,
  seen: CloneReferences
): Record<string, unknown> => {
  const clonedRecord: Record<string, unknown> = {};
  seen.set(value, clonedRecord);
  for (const [key, nestedValue] of Object.entries(value)) {
    if (PROTOTYPE_POLLUTING_KEYS.has(key)) {
      continue;
    }
    const clonedValue = cloneSerializablePreferencesValue(nestedValue, seen);
    if (clonedValue !== undefined) {
      clonedRecord[key] = clonedValue;
    }
  }
  return clonedRecord;
};
const structuredCloneOrDrop = (value: object): unknown => {
  try {
    return structuredClone(value);
  } catch {
    return undefined;
  }
};
const cloneNonArrayObject = (value: object, seen: CloneReferences): unknown => {
  if (isBlockedBrowserObject(value)) {
    return undefined;
  }
  if (isPlainObject(value)) {
    return cloneRecordValue(value, seen);
  }
  return structuredCloneOrDrop(value);
};
const cloneTraversableObject = (value: object, seen: CloneReferences): unknown => {
  if (value instanceof Date) {
    return new Date(value.getTime());
  }
  if (Array.isArray(value)) {
    return cloneArrayValue(value, seen);
  }
  return cloneNonArrayObject(value, seen);
};
const cloneSerializablePreferencesValue = (
  value: unknown,
  seen: CloneReferences = new WeakMap()
): unknown => {
  const rawValue = unwrapReactiveValue(value);
  if (!isTraversableObject(rawValue)) {
    return cloneNonTraversableValue(rawValue);
  }
  if (seen.has(rawValue)) {
    return seen.get(rawValue);
  }
  return cloneTraversableObject(rawValue, seen);
};
export const normalizeOptionalStringSelection = (value: unknown): string | null => {
  const candidate = extractSelectionString(value);
  return candidate && candidate.length > 0 ? candidate : null;
};
export const normalizeOptionalTaskPrimaryView = (value: unknown): TaskPrimaryView | null => {
  const candidate = extractSelectionString(value);
  return candidate && isValidPrimaryView(candidate) ? candidate : null;
};
export const normalizeOptionalTaskSortDirection = (value: unknown): TaskSortDirection | null => {
  const candidate = extractSelectionString(value);
  return candidate && isValidSortDirection(candidate) ? candidate : null;
};
const normalizeOptionalNeededItemsFilterType = (
  value: unknown
): NeededItemsFilterType | null | undefined => {
  if (value === undefined) {
    return undefined;
  }
  return normalizeNeededItemsFilterType(value);
};
const normalizeOptionalNeededItemsViewMode = (
  value: unknown
): PreferencesState['neededItemsViewMode'] => {
  if (value === undefined) {
    return null;
  }
  return normalizeNeededItemsViewMode(value);
};
const normalizeOptionalNeededItemsFirFilter = (
  value: unknown
): PreferencesState['neededItemsFirFilter'] => {
  if (value === undefined) {
    return null;
  }
  return normalizeNeededItemsFirFilter(value);
};
const normalizeOptionalNeededItemsCardStyle = (
  value: unknown
): PreferencesState['neededItemsCardStyle'] => {
  if (value === undefined) {
    return null;
  }
  return normalizeNeededItemsCardStyle(value);
};
export const clonePreferencesSnapshot = <T>(value: T): T => {
  return cloneSerializablePreferencesValue(value) as T;
};
type PersistedFieldSanitizers = {
  [Key in keyof PersistedPreferencesState]: (value: unknown) => PersistedPreferencesState[Key];
};
const keepUndefined =
  <T>(normalize: (value: unknown) => T) =>
  (value: unknown): T | undefined =>
    value === undefined ? undefined : normalize(value);
// Applied only to keys already present in the saved state; key order is preserved.
const PERSISTED_FIELD_SANITIZERS: Partial<PersistedFieldSanitizers> = {
  taskPrimaryView: normalizeOptionalTaskPrimaryView,
  taskMapView: normalizeOptionalStringSelection,
  taskTraderView: normalizeOptionalStringSelection,
  taskSecondaryView: keepUndefined(normalizeSecondaryView),
  taskUserView: normalizeOptionalStringSelection,
  taskGraphHorizontal: (value) => value === true,
  taskSortMode: keepUndefined(normalizeSortMode),
  taskSortDirection: normalizeOptionalTaskSortDirection,
  neededTypeView: normalizeOptionalNeededItemsFilterType,
  neededItemsViewMode: normalizeOptionalNeededItemsViewMode,
  neededItemsFirFilter: normalizeOptionalNeededItemsFirFilter,
  neededItemsSortBy: normalizeNeededItemsSortBy,
  neededItemsSortDirection: normalizeNeededItemsSortDirection,
  neededItemsCardStyle: normalizeOptionalNeededItemsCardStyle,
  mapHiddenTaskIds: normalizeTaskIdList,
  hiddenTaskIds: normalizeTaskIdList,
  mapLayerVisibility: normalizeSavedMapLayerVisibility,
  mapObjectiveColorMode: normalizeMapObjectiveColorMode,
  mapObjectivePalette: normalizeMapObjectivePalette,
  mapTaskColors: normalizeMapTaskColors,
  keybindOmnibar: (value) => sanitizeKeybind(value, DEFAULT_KEYBINDS.omnibar),
  keybindUndo: (value) => sanitizeKeybind(value, DEFAULT_KEYBINDS.undo),
};
const RETIRED_PREFERENCE_KEYS = [
  'useAutomaticLevelCalculation',
  'taskCardDensity',
  'hideoutSortReadyFirst',
  'hideoutCollapseCompleted',
] as const;
const removeRetiredPreferences = (state: PersistedPreferencesStateWithLegacy): void => {
  for (const key of RETIRED_PREFERENCE_KEYS) {
    Reflect.deleteProperty(state, key);
  }
};
const migrateLegacyHideCollected = (state: PersistedPreferencesStateWithLegacy): void => {
  const legacyHideCollected = state.neededItemsHideCollected;
  if (typeof legacyHideCollected === 'boolean') {
    state.neededItemsHideOwned = state.neededItemsHideOwned === true || legacyHideCollected;
  }
  delete state.neededItemsHideCollected;
};
const migrateLegacySuggestedKeys = (state: PersistedPreferencesStateWithLegacy): void => {
  const legacySuggestedKeys = state.onlyTasksWithSuggestedKeys;
  if (
    typeof state.onlyTasksWithRequiredKeys !== 'boolean' &&
    typeof legacySuggestedKeys === 'boolean'
  ) {
    state.onlyTasksWithRequiredKeys = legacySuggestedKeys;
  }
  delete state.onlyTasksWithSuggestedKeys;
};
const applyPersistedFieldSanitizers = (state: PersistedPreferencesStateWithLegacy): void => {
  const record = state as Record<string, unknown>;
  for (const [key, sanitize] of Object.entries(PERSISTED_FIELD_SANITIZERS)) {
    if (key in record) {
      record[key] = (sanitize as (value: unknown) => unknown)(record[key]);
    }
  }
};
export const sanitizePersistedPreferencesState = (
  persistedState: PersistedPreferencesStateWithLegacy = {}
): PersistedPreferencesState => {
  const sanitizedState = clonePreferencesSnapshot(
    persistedState
  ) as PersistedPreferencesStateWithLegacy;
  Reflect.deleteProperty(sanitizedState, 'mapRecommendation');
  Reflect.deleteProperty(sanitizedState, 'taskTeammatesPresent');
  removeRetiredPreferences(sanitizedState);
  migrateLegacyHideCollected(sanitizedState);
  migrateLegacySuggestedKeys(sanitizedState);
  applyPersistedFieldSanitizers(sanitizedState);
  return sanitizedState;
};
export const isPersistedPreferencesStateRecord = (
  value: unknown
): value is PersistedPreferencesState => {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
};
export const parseLegacyPersistedPreferencesState = (
  rawPersistedState: string
): PersistedPreferencesState | null => {
  try {
    const parsed = JSON.parse(rawPersistedState) as unknown;
    return isPersistedPreferencesStateRecord(parsed) ? parsed : null;
  } catch (error) {
    logger.warn('[PreferencesStore] Failed to parse local preferences', {
      feature: 'preferences',
      action: 'parseLegacyPersistedPreferencesState',
      error,
    });
    return null;
  }
};
