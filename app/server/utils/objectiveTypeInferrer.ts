/**
 * Objective Type Inferrer
 *
 * Infers objective types from descriptions and properties.
 * Used to determine the correct type for overlay objective entries.
 */
import { isPlainObject } from './deepMerge';
/** Prefix-to-type mapping for objective inference (ordered by length descending for correct startsWith matching) */
const OBJECTIVE_TYPE_PREFIXES: Array<{ prefix: string; type: string }> = [
  { prefix: 'find and hand over', type: 'giveItem' },
  { prefix: 'locate and mark', type: 'mark' },
  { prefix: 'eliminate', type: 'shoot' },
  { prefix: 'hand over', type: 'giveItem' },
  { prefix: 'launch', type: 'useItem' },
  { prefix: 'locate', type: 'visit' },
  { prefix: 'stash', type: 'plantItem' },
  { prefix: 'plant', type: 'plantItem' },
  { prefix: 'place', type: 'plantItem' },
  { prefix: 'recon', type: 'visit' },
  { prefix: 'drink', type: 'useItem' },
  { prefix: 'mark', type: 'mark' },
  { prefix: 'find', type: 'findItem' },
  { prefix: 'eat', type: 'useItem' },
  { prefix: 'use', type: 'useItem' },
];
/** Quest-item variants of the item types, used when the objective carries a quest item. */
const QUEST_ITEM_OBJECTIVE_TYPES: Readonly<Record<string, string>> = {
  findItem: 'findQuestItem',
  giveItem: 'giveQuestItem',
  plantItem: 'plantQuestItem',
};
const isNonEmptyString = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().length > 0;
const isFiniteNumber = (value: unknown): boolean =>
  typeof value === 'number' && Number.isFinite(value);
const hasFinitePosition = (position: unknown): boolean =>
  isPlainObject(position) && [position.x, position.y, position.z].every(isFiniteNumber);
/**
 * Check if a marker item has valid properties.
 * Valid if it has a non-empty id, type, or position with x/y/z coordinates.
 */
function hasValidMarkerItem(entry: Record<string, unknown>): boolean {
  const markerItem = entry.markerItem;
  if (!isPlainObject(markerItem)) return false;
  return (
    isNonEmptyString(markerItem.id) ||
    isNonEmptyString(markerItem.type) ||
    hasFinitePosition(markerItem.position)
  );
}
/**
 * Infer whether an objective requires found-in-raid items.
 * Returns explicit value if set, otherwise checks description for keywords.
 */
export function inferFoundInRaid(description: string, entry: Record<string, unknown>): boolean {
  if (typeof entry.foundInRaid === 'boolean') {
    return entry.foundInRaid;
  }
  return description.toLowerCase().includes('found in raid');
}
const withQuestItemVariant = (type: string, entry: Record<string, unknown>): string =>
  (isPlainObject(entry.questItem) && QUEST_ITEM_OBJECTIVE_TYPES[type]) || type;
const inferTypeFromDescription = (entry: Record<string, unknown>): string | undefined => {
  const description = typeof entry.description === 'string' ? entry.description.trim() : '';
  const lower = description.toLowerCase();
  const match = OBJECTIVE_TYPE_PREFIXES.find(({ prefix }) => lower.startsWith(prefix));
  return match ? withQuestItemVariant(match.type, entry) : undefined;
};
/**
 * Infer the objective type from entry properties and description.
 *
 * Priority:
 * 1. Explicit type if already set
 * 2. 'mark' if valid markerItem exists
 * 3. Type inferred from description prefix
 * 4. Undefined if no inference possible
 */
export function inferObjectiveType(entry: Record<string, unknown>): string | undefined {
  if (typeof entry.type === 'string' && entry.type.length > 0) {
    return entry.type;
  }
  if (hasValidMarkerItem(entry)) {
    return 'mark';
  }
  return inferTypeFromDescription(entry);
}
/**
 * Normalize an objective entry with inferred type and foundInRaid.
 */
function normalizeObjectiveEntry(
  entry: Record<string, unknown>,
  resolveText: (value: string) => string
): Record<string, unknown> {
  const description = resolveText(typeof entry.description === 'string' ? entry.description : '');
  const inferred = inferObjectiveType({ ...entry, description });
  const trimmed = typeof inferred === 'string' ? inferred.trim() : '';
  const type = trimmed.length > 0 ? trimmed : undefined;
  const foundInRaid = inferFoundInRaid(description, entry);
  return { ...entry, ...(type ? { type } : {}), foundInRaid };
}
/**
 * Normalize a list of objectives.
 */
export function normalizeObjectiveList(
  list: unknown,
  resolveText = (value: string): string => value
): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((entry) =>
    isPlainObject(entry) ? normalizeObjectiveEntry(entry, resolveText) : entry
  );
}
