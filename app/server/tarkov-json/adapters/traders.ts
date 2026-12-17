import { adaptTraderRef } from '@/server/tarkov-json/adapters/refs';
import {
  compactObject,
  isJsonRecord,
  onlyIfPopulated,
  stringId,
} from '@/server/tarkov-json/records';
import { isValidTraderLevel } from '@/utils/tasks/requirements';
import type { AdapterContext } from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type { TaskTraderLevelRequirement, Trader, TraderRequirement } from '@/types/tarkov';
export function adaptTraderRequirement(raw: unknown, context: AdapterContext) {
  if (!isJsonRecord(raw)) return raw;
  return compactObject({
    ...raw,
    trader: adaptTraderRef(raw.trader, context),
  });
}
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
export function adaptTraderRequirements(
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
export function adaptTrader(raw: JsonRecord): Trader {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
  }) as Trader;
}
