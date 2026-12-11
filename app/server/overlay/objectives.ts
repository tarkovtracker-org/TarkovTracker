import { isPlainObject } from '@/server/utils/deepMerge';
import { createLogger } from '@/server/utils/logger';
import {
  inferFoundInRaid,
  inferObjectiveType,
  normalizeObjectiveList,
} from '@/server/utils/objectiveTypeInferrer';
const logger = createLogger('Overlay');
type ObjectiveAddEntry = Record<string, unknown>;
export type ObjectiveText = {
  resolve: (value: string) => string;
  itemDescription: (name: string) => string;
};
const DEFAULT_OBJECTIVE_TEXT: ObjectiveText = {
  resolve: (value) => value,
  itemDescription: (name) => `Hand over the found in raid item: ${name}`,
};
const stringOr = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value : fallback;
function objectiveFields(entry: ObjectiveAddEntry, text: ObjectiveText, hasItems: boolean) {
  const supplied = typeof entry.description === 'string';
  const description = text.resolve(stringOr(entry.description, 'Hand over the found in raid item'));
  // Default display text cannot supply type evidence absent from the source entry.
  const inferred = inferObjectiveType({
    ...entry,
    description: supplied ? description : undefined,
  });
  const type = inferred?.trim() || (hasItems ? 'giveItem' : undefined);
  return { type, foundInRaid: inferFoundInRaid(description, entry) };
}
const objectiveCount = (entry: ObjectiveAddEntry) =>
  typeof entry.count === 'number' ? entry.count : 1;
function expandItems(
  objective: ObjectiveAddEntry,
  baseId: string,
  items: ObjectiveAddEntry[],
  text: ObjectiveText
) {
  if (items.length < 2) return [objective];
  return items.map((item, itemIndex) => ({
    ...objective,
    id: `${baseId}:${stringOr(item.id, `item-${itemIndex}`)}`,
    description: text.itemDescription(stringOr(item.name, 'item')),
    items: [item],
  }));
}
export function expandObjectiveAdditions(
  additions: unknown[],
  text: ObjectiveText = DEFAULT_OBJECTIVE_TEXT
): ObjectiveAddEntry[] {
  return additions.flatMap<ObjectiveAddEntry>((entry, index) => {
    if (!isPlainObject(entry)) return [];
    const baseId = stringOr(entry.id, `overlay-objective-${index}`);
    const items = objectiveItems(entry.items);
    const fields = objectiveFields(entry, text, items.length > 0);
    if (!fields.type) {
      logger.warn(
        `Skipping overlay objective ${baseId}: missing type and unable to infer objective type`
      );
      return [];
    }
    const objective = { ...entry, ...fields, count: objectiveCount(entry) };
    return entry.type ? [objective] : expandItems(objective, baseId, items, text);
  });
}
const objectiveItems = (items: unknown): ObjectiveAddEntry[] =>
  Array.isArray(items) ? items.filter(isPlainObject) : [];
export function getObjectiveItemIds(objective: ObjectiveAddEntry): Set<string> {
  const items = objectiveItems(objective.items);
  const ids = new Set<string>();
  for (const item of [objective.item, ...items, objective.questItem]) {
    if (isPlainObject(item) && typeof item.id === 'string') ids.add(item.id);
  }
  return ids;
}
export function applyTaskObjectiveAdditions<T extends { id: string }>(
  task: T,
  text: ObjectiveText = DEFAULT_OBJECTIVE_TEXT
): T {
  if (!isPlainObject(task)) return task;
  const obj = task as Record<string, unknown>;
  const additions = Array.isArray(obj.objectivesAdd) ? obj.objectivesAdd : [];
  if (additions.length === 0) return task;
  const existing = Array.isArray(obj.objectives) ? obj.objectives : [];
  const expanded = expandObjectiveAdditions(additions, text);
  if (expanded.length === 0) return task;
  const existingItemIds = new Set(
    existing.filter(isPlainObject).flatMap((objective) => [...getObjectiveItemIds(objective)])
  );
  const deduped = expanded.filter(
    (addition) => ![...getObjectiveItemIds(addition)].some((id) => existingItemIds.has(id))
  );
  if (deduped.length < expanded.length) {
    logger.info(
      `Skipped ${expanded.length - deduped.length} overlay objective(s) for task ${task.id} (items already in API)`
    );
  }
  const { objectivesAdd, ...rest } = obj;
  if (deduped.length === 0) return { ...(rest as T) };
  return {
    ...(rest as T),
    objectives: [...existing, ...deduped],
  };
}
type OverlayTaskAddition = Record<string, unknown> & { id: string };
export function normalizeTaskAdditions(
  additions: Record<string, Record<string, unknown>> | undefined,
  text: ObjectiveText = DEFAULT_OBJECTIVE_TEXT
): OverlayTaskAddition[] {
  if (!additions) return [];
  return Object.values(additions)
    .filter((entry): entry is Record<string, unknown> & { id: string } => {
      return isPlainObject(entry) && typeof entry.id === 'string' && entry.disabled !== true;
    })
    .map((entry) => {
      const factionName = typeof entry.factionName === 'string' ? entry.factionName : 'Any';
      const objectives = normalizeObjectiveList(entry.objectives, text.resolve);
      const failConditions = normalizeObjectiveList(
        entry.failConditions === undefined ? [] : entry.failConditions,
        text.resolve
      );
      return { ...entry, factionName, objectives, failConditions };
    });
}
