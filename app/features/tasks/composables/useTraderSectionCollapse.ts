import { useStorage } from '@vueuse/core';
import {
  isTraderLoyaltySection,
  TRADER_LOYALTY_SECTIONS,
  type TraderLoyaltySection,
} from '@/features/tasks/traderTaskGroups';
import { isGameMode } from '@/utils/constants';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { ComputedRef, Ref } from '#imports';
export type CollapsedTraderSectionsMap = Record<string, TraderLoyaltySection[]>;
const MAX_STORED_SCOPES = 100;
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (!isObjectRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
const isValidScopeKey = (key: string): boolean => {
  if (PROTOTYPE_KEYS.has(key)) return false;
  const separator = key.indexOf(':');
  return separator > 0 && separator < key.length - 1 && isGameMode(key.slice(0, separator));
};
const isLoyaltySectionEntry = (item: unknown): item is TraderLoyaltySection =>
  typeof item === 'string' && isTraderLoyaltySection(item);
const sanitizeSectionList = (value: unknown): TraderLoyaltySection[] => {
  if (!Array.isArray(value)) return [];
  const valid = new Set(value.filter(isLoyaltySectionEntry));
  return TRADER_LOYALTY_SECTIONS.filter((section) => valid.has(section));
};
const sanitizeEntry = (
  key: string,
  value: unknown
): readonly [string, TraderLoyaltySection[]] | null => {
  if (!isValidScopeKey(key)) return null;
  const sections = sanitizeSectionList(value);
  return sections.length > 0 ? [key, sections] : null;
};
export const sanitizeCollapsedTraderSectionsMap = (raw: unknown): CollapsedTraderSectionsMap => {
  if (!isPlainRecord(raw)) return {};
  const result: CollapsedTraderSectionsMap = {};
  for (const [key, value] of Object.entries(raw)) {
    const entry = sanitizeEntry(key, value);
    if (!entry) continue;
    result[entry[0]] = entry[1];
    if (Object.keys(result).length >= MAX_STORED_SCOPES) break;
  }
  return result;
};
const readStoredMap = (raw: string): CollapsedTraderSectionsMap => {
  try {
    return sanitizeCollapsedTraderSectionsMap(JSON.parse(raw));
  } catch {
    return {};
  }
};
const writeStoredMap = (value: CollapsedTraderSectionsMap): string =>
  JSON.stringify(sanitizeCollapsedTraderSectionsMap(value));
const readScopeSections = (
  map: CollapsedTraderSectionsMap,
  key: string | null
): TraderLoyaltySection[] => {
  if (!key || !isValidScopeKey(key)) return [];
  return Object.hasOwn(map, key) ? sanitizeSectionList(map[key]) : [];
};
const toggleSectionInList = (
  current: readonly TraderLoyaltySection[],
  section: TraderLoyaltySection
): { next: TraderLoyaltySection[]; collapsed: boolean } => {
  const nextSet = new Set(current);
  const collapsed = !nextSet.has(section);
  if (collapsed) nextSet.add(section);
  else nextSet.delete(section);
  return {
    next: TRADER_LOYALTY_SECTIONS.filter((entry) => nextSet.has(entry)),
    collapsed,
  };
};
const buildUpdatedMap = (
  stored: CollapsedTraderSectionsMap,
  key: string,
  next: TraderLoyaltySection[]
): CollapsedTraderSectionsMap => {
  const updated = { ...sanitizeCollapsedTraderSectionsMap(stored) };
  if (next.length > 0) updated[key] = next;
  else Reflect.deleteProperty(updated, key);
  return updated;
};
/**
 * Browser-local collapsed state for trader loyalty-tier sections, scoped by `${mode}:${traderId}`.
 * Everything starts expanded by default so active content is never hidden unexpectedly across modes
 * or traders.
 */
export function useTraderSectionCollapse(scope: Readonly<Ref<string | null>>): {
  collapsedSections: ComputedRef<ReadonlySet<TraderLoyaltySection>>;
  toggle: (section: TraderLoyaltySection) => boolean;
} {
  const stored = useStorage<CollapsedTraderSectionsMap>(
    STORAGE_KEYS.tasksCollapsedTraderSections,
    {},
    undefined,
    {
      flush: 'sync',
      shallow: true,
      writeDefaults: false,
      listenToStorageChanges: false,
      serializer: {
        read: readStoredMap,
        write: writeStoredMap,
      },
      onError: () => {},
    }
  );
  const collapsedSections = computed<ReadonlySet<TraderLoyaltySection>>(
    () => new Set(readScopeSections(stored.value, scope.value))
  );
  const toggle = (section: TraderLoyaltySection): boolean => {
    const key = scope.value;
    if (!key || !isValidScopeKey(key) || !isTraderLoyaltySection(section)) return false;
    const { next, collapsed } = toggleSectionInList(readScopeSections(stored.value, key), section);
    stored.value = buildUpdatedMap(stored.value, key, next);
    return collapsed;
  };
  return { collapsedSections, toggle };
}
