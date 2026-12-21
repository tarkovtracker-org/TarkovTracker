import { compareRequirement, MAX_TRADER_LEVEL } from '@/utils/tasks/requirements';
import type { TraderProgress } from '@/types/progress';
import type { TraderRequirement } from '@/types/tarkov';
export const hasTraderRequirement = (requirement: TraderRequirement): boolean =>
  Boolean(requirement?.trader?.id) && Number.isFinite(requirement.value);
export const traderRequirementValue = (
  requirement: TraderRequirement,
  standing: TraderProgress | undefined
): number =>
  requirement.requirementType === 'reputation'
    ? (standing?.reputation ?? 0)
    : (standing?.level ?? 1);
const loyaltyLevels = Array.from({ length: MAX_TRADER_LEVEL }, (_, index) => index + 1);
export const meetsTraderRequirement = (
  requirement: TraderRequirement,
  standing: TraderProgress | undefined,
  alreadyBuilt = false
): boolean => {
  const current = traderRequirementValue(requirement, standing);
  const compare = requirement.compareMethod ?? '>=';
  if (compareRequirement(current, compare, requirement.value)) return true;
  if (!alreadyBuilt || requirement.requirementType === 'reputation') return false;
  // Passing a qualifying loyalty tier does not invalidate an already built upgrade.
  return loyaltyLevels.some(
    (level) => level <= current && compareRequirement(level, compare, requirement.value)
  );
};
