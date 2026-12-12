import { hasTraderLoyalty } from '@/features/dashboard/traderStanding';
import type { Task, Trader } from '@/types/tarkov';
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
function netReward(task: Task, id: string) {
  const rewards = task.finishRewards?.traderStanding ?? [];
  const change = rewards
    .filter((entry) => entry.trader.id === id)
    .reduce((sum, entry) => sum + entry.standing, 0);
  return Math.round(change * 100) / 100;
}
export function reputationTasks(tasks: Task[], id: string, hidden: string[]) {
  const excluded = new Set(hidden);
  return tasks
    .filter((task) => !excluded.has(task.id))
    .map((task) => ({ task, change: netReward(task, id) }))
    .filter((entry) => entry.change > 0)
    .sort((a, b) => b.change - a.change);
}
export function tradersWithTasks(traders: Trader[], tasks: Task[]) {
  const assigned = new Set(tasks.map((task) => task.trader?.id));
  return traders.filter((trader) => assigned.has(trader.id));
}
