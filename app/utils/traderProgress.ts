import { TRADERS_WITHOUT_LOYALTY_LEVELS, type GameMode } from '@/utils/constants';
import { isTaskComplete } from '@/utils/taskStatus';
import type { TaskCompletion, TraderProgress, UserProgressData } from '@/types/progress';
import type { GameEdition, Task, Trader } from '@/types/tarkov';
type StandingCatalog = { tasks: Task[]; traders: Trader[] };
type StandingMetadata = StandingCatalog & {
  tasksCoreGameMode: GameMode | null;
  tasksRewardsGameMode: GameMode | null;
};
export function traderCatalogForMode(metadata: StandingMetadata, mode: GameMode) {
  return metadata.tasksCoreGameMode === mode && metadata.tasksRewardsGameMode === mode
    ? metadata
    : undefined;
}
export const usesAutomaticTraderLoyalty = (trader: TraderProgress | undefined) =>
  !trader || trader.automaticLoyalty === true;
export const tracksQuestReputation = (trader: TraderProgress | undefined) =>
  trader?.reputationCheckpoint?.questRewardTracking !== 'paused';
export function completedTraderQuestIds(progress: UserProgressData) {
  return Object.keys(progress.taskCompletions)
    .filter((id) => isTaskComplete(progress.taskCompletions[id]))
    .sort();
}
/** Preserve old absolute standing at the point where quest tracking starts. */
export function checkpointLegacyTraderStanding(progress: UserProgressData): number {
  const legacy = Object.values(progress.traders).filter((trader) => !trader.reputationCheckpoint);
  if (!legacy.length) return 0;
  const completedTaskIds = completedTraderQuestIds(progress);
  for (const trader of legacy)
    trader.reputationCheckpoint = { completedTaskIds, timestamp: 0, manual: true };
  return legacy.length;
}
export const excludedHistoricalTraderQuestIds = (progress: UserProgressData) =>
  Object.keys(progress.taskCompletions)
    .filter((id) => !isTaskComplete(progress.taskCompletions[id]))
    .sort();
const indexTraderCheckpoint = (checkpoint: TraderProgress['reputationCheckpoint']) => ({
  included: new Set(checkpoint?.completedTaskIds),
  excluded: new Set(checkpoint?.excludedHistoricalTaskIds),
  historicalCutoff: checkpoint?.manual ? (checkpoint.observedAt ?? checkpoint.timestamp) : 0,
  resumedAt: checkpoint?.resumedTracking?.at ?? 0,
  beforeResume: new Set(checkpoint?.resumedTracking?.completedTaskIds),
});
const countedAtCheckpoint = (
  checkpoint: ReturnType<typeof indexTraderCheckpoint> | undefined,
  taskId: string,
  completion: TaskCompletion | undefined
) => {
  if (!checkpoint) return false;
  if (checkpoint.included.has(taskId)) return true;
  return (
    (completion?.eftCompletedAt ?? Infinity) < checkpoint.historicalCutoff &&
    !checkpoint.excluded.has(taskId)
  );
};
const questRewardChange = (
  checkpoint: ReturnType<typeof indexTraderCheckpoint> | undefined,
  taskId: string,
  completion: TaskCompletion | undefined
) => {
  if (checkpoint?.beforeResume.has(taskId)) return 0;
  if ((completion?.eftCompletedAt ?? Infinity) < (checkpoint?.resumedAt ?? 0)) return 0;
  const included = countedAtCheckpoint(checkpoint, taskId, completion);
  return Number(isTaskComplete(completion)) - Number(included);
};
const rewardDeltas = (progress: UserProgressData, tasks: Task[]) => {
  const checkpoints = new Map(
    Object.entries(progress.traders ?? {}).map(([id, trader]) => [
      id,
      indexTraderCheckpoint(trader.reputationCheckpoint),
    ])
  );
  const totals = new Map<string, number>();
  for (const task of tasks) {
    const completion = progress.taskCompletions?.[task.id];
    for (const { standing, trader } of task.finishRewards?.traderStanding ?? []) {
      const delta = questRewardChange(checkpoints.get(trader.id), task.id, completion) * standing;
      if (Number.isFinite(delta)) totals.set(trader.id, (totals.get(trader.id) ?? 0) + delta);
    }
  }
  return totals;
};
const standardLoyalty = (trader: Trader) =>
  !TRADERS_WITHOUT_LOYALTY_LEVELS.some((name) => name === trader.normalizedName);
const meetsLoyaltyRequirements = (
  tier: NonNullable<Trader['levels']>[number],
  level: number,
  reputation: number
) =>
  // Current tiers have no commerce requirement. A positive catalog value needs manual verification.
  tier.requiredCommerce === 0 &&
  level >= tier.requiredPlayerLevel &&
  reputation >= tier.requiredReputation;
export const earnedLoyalty = (trader: Trader, level: number, reputation: number) =>
  (trader.levels ?? []).reduce(
    (best, tier) =>
      meetsLoyaltyRequirements(tier, level, reputation) ? Math.max(best, tier.level) : best,
    1
  );
export function eligibleLoyaltyOverrides(
  progress: UserProgressData,
  traders: Trader[],
  reputationFor: (id: string) => number
) {
  return traders.filter((trader) => {
    const saved = progress.traders[trader.id];
    if (!saved?.resumeOnEligibility) return false;
    return earnedLoyalty(trader, progress.level, reputationFor(trader.id)) >= saved.level;
  });
}
const hasQuestBaseline = (trader: TraderProgress | undefined) =>
  !trader || Boolean(trader.reputationCheckpoint && tracksQuestReputation(trader));
const effectiveLoyalty = (
  saved: TraderProgress | undefined,
  trader: Trader,
  level: number,
  reputation: number
) => {
  const manual = saved?.level ?? 1;
  if (!standardLoyalty(trader)) return manual;
  if (saved?.resumeOnEligibility) return Math.max(manual, earnedLoyalty(trader, level, reputation));
  return usesAutomaticTraderLoyalty(saved) ? earnedLoyalty(trader, level, reputation) : manual;
};
/** A loyalty choice stores a placeholder balance; any other saved reputation is absolute. */
export const hasOnlyLoyaltyEdit = ({ reputationCheckpoint }: TraderProgress) =>
  reputationCheckpoint?.timestamp === 0 &&
  !reputationCheckpoint.manual &&
  reputationCheckpoint.completedTaskIds.length === 0;
/** The edition's starting reputation when calculated standing counts it, otherwise 0. */
export const includedEditionBonus = (
  saved: TraderProgress | undefined,
  trader: Trader,
  edition: GameEdition | undefined
) =>
  !saved || hasOnlyLoyaltyEdit(saved)
    ? (edition?.traderRepBonus?.[trader.normalizedName ?? ''] ?? 0)
    : 0;
export function effectiveTraderStanding(
  progress: UserProgressData,
  catalog?: StandingCatalog,
  edition?: GameEdition
): UserProgressData['traders'] {
  const recorded = progress.traders ?? {};
  if (!catalog) return recorded;
  const deltas = rewardDeltas(progress, catalog.tasks);
  const result = { ...recorded };
  for (const trader of catalog.traders) {
    const saved = recorded[trader.id];
    const delta = hasQuestBaseline(saved) ? (deltas.get(trader.id) ?? 0) : 0;
    const base = (saved?.reputation ?? 0) + includedEditionBonus(saved, trader, edition);
    const reputation = Number((base + delta).toFixed(6));
    result[trader.id] = {
      reputation,
      level: effectiveLoyalty(saved, trader, progress.level, reputation),
    };
  }
  return result;
}
