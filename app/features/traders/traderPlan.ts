import { hasTraderLoyalty } from '@/features/dashboard/traderStanding';
import type { Task, Trader, TraderStandingReward } from '@/types/tarkov';
type RosterEntry = Trader & { unlock: unknown };
export function nextTier(trader: Trader, level: number) {
  if (!hasTraderLoyalty(trader)) return undefined;
  return trader.levels?.filter((tier) => tier.level > level).sort((a, b) => a.level - b.level)[0];
}
export function summarizeTraders(roster: RosterEntry[], level: (id: string) => number) {
  const standard = roster.filter((entry) => hasTraderLoyalty(entry) && entry.levels?.length);
  const max = standard.filter((entry) => !entry.unlock && !nextTier(entry, level(entry.id))).length;
  return { total: standard.length, max, locked: roster.filter((entry) => entry.unlock).length };
}
function netRewards(task: Task) {
  const rewards = new Map<string, TraderStandingReward>();
  for (const { trader, standing } of task.finishRewards?.traderStanding ?? []) {
    const total = rewards.get(trader.id)?.standing ?? 0;
    rewards.set(trader.id, { trader, standing: total + standing });
  }
  return Array.from(rewards.values());
}
export function formatStandingGap(gap: number) {
  return (Math.ceil(Math.max(0, gap) * 100 - 1e-9) / 100).toFixed(2);
}
function roundReputation(standing: number) {
  const magnitude = Math.round(Math.abs(standing) * 100 + 1e-12) / 100;
  return magnitude === 0 ? 0 : Math.sign(standing) * magnitude;
}
export function reputationTasks(tasks: Task[], id: string, hidden: string[], remaining = 0) {
  const excluded = new Set(hidden);
  return tasks
    .filter((task) => !excluded.has(task.id))
    .map((task) => {
      const rewards = netRewards(task);
      const change = rewards.find((entry) => entry.trader.id === id)?.standing ?? 0;
      return {
        task,
        change: roundReputation(change),
        closesGap: remaining > 0 && change + 1e-9 >= remaining,
        tradeoffs: rewards
          .map(({ trader, standing }) => ({ trader, standing: roundReputation(standing) }))
          .filter((entry) => entry.trader.id !== id && entry.standing < 0),
      };
    })
    .filter((entry) => entry.change > 0)
    .sort((a, b) => b.change - a.change);
}
export function tradersWithTasks(traders: Trader[], tasks: Task[]) {
  const assigned = new Set(tasks.map((task) => task.trader?.id));
  return traders.filter((trader) => assigned.has(trader.id));
}
