import {
  compareRequirement,
  getTaskTraderRequirements,
  normalizeTraderRequirements,
} from '@/utils/tasks/requirements';
import type {
  HideoutLevel,
  HideoutStation,
  NormalizedTraderRequirement,
  RequirementComparison,
  Task,
} from '@/types/tarkov';
export interface TraderUnlockInput {
  traderId: string;
  standing: { level: number; reputation: number };
  tasks: readonly Task[];
  stations: readonly HideoutStation[];
  canStartTask: (task: Task) => boolean;
  canEarnPurchase?: (task: Task) => boolean;
  onUnknownRequirement?: () => void;
  isUpgradeComplete: (station: HideoutStation, level: HideoutLevel) => boolean;
}
export type TraderUnlockEntry =
  | { kind: 'task'; id: string; name: string }
  | { kind: 'purchase'; id: string; name: string; taskId: string; taskName: string }
  | { kind: 'hideout'; id: string; stationId: string; name: string; level: number };
export type TraderUnlockFilter = TraderUnlockEntry['kind'] | 'all';
type TraderGate = Exclude<NormalizedTraderRequirement, { requirementType: 'unknown' }>;
interface TraderUnlockGroup {
  type: TraderGate['requirementType'] | 'purchase';
  value: number;
  method: RequirementComparison;
  entries: TraderUnlockEntry[];
}
const doesTraderGateApply = (
  req: NormalizedTraderRequirement,
  input: TraderUnlockInput
): req is TraderGate => {
  if (req.requirementType === 'unknown' || req.trader.id !== input.traderId) return false;
  const current = input.standing[req.requirementType];
  return Number.isFinite(current) && !compareRequirement(current, req.compareMethod, req.value);
};
const entryKey = (entry: TraderUnlockEntry) => `${entry.kind}:${entry.id}`;
function groupTraderUnlocks(input: TraderUnlockInput) {
  const groups = new Map<
    string,
    Omit<TraderUnlockGroup, 'entries'> & { entries: Map<string, TraderUnlockEntry> }
  >();
  const addEntry = (
    type: TraderUnlockGroup['type'],
    method: RequirementComparison,
    value: number,
    entry: TraderUnlockEntry
  ) => {
    const key = `${type}:${method}:${value}`;
    const group = groups.get(key) ?? { type, method, value, entries: new Map() };
    group.entries.set(entryKey(entry), entry);
    groups.set(key, group);
  };
  const add = (requirements: NormalizedTraderRequirement[], entry: TraderUnlockEntry) => {
    // Normalized unknown gates have no reliable trader identity. Report partial coverage
    // without attaching a requirement to an arbitrary trader.
    if (requirements.some((req) => req.requirementType === 'unknown'))
      input.onUnknownRequirement?.();
    for (const req of requirements.filter((req) => doesTraderGateApply(req, input))) {
      const method = req.compareMethod === '==' ? '=' : req.compareMethod;
      addEntry(req.requirementType, method, req.value, entry);
    }
  };
  return { groups, add, addEntry };
}
function addPurchaseUnlocks(
  input: TraderUnlockInput,
  addEntry: ReturnType<typeof groupTraderUnlocks>['addEntry'],
  task: Task
) {
  const offers = task.finishRewards?.offerUnlock ?? [];
  const traderOffers = offers.filter(
    (offer) => offer.trader?.id === input.traderId && isLoyaltyTier(offer.level)
  );
  for (const offer of traderOffers) {
    if (!offer.item?.id) continue;
    addEntry('purchase', '>=', offer.level, {
      kind: 'purchase',
      id: `${task.id}:${offer.item.id}`,
      name: offer.item.name ?? offer.item.id,
      taskId: task.id,
      taskName: task.name ?? task.id,
    });
  }
}
function addStationUpgrades(
  input: TraderUnlockInput,
  add: ReturnType<typeof groupTraderUnlocks>['add'],
  station: HideoutStation
) {
  for (const level of station.levels.filter((level) => !input.isUpgradeComplete(station, level))) {
    add(
      normalizeTraderRequirements(
        (level.traderRequirements ?? []).map((req) => ({
          ...req,
          requirementType: req.requirementType ?? 'level',
        }))
      ),
      {
        kind: 'hideout',
        id: level.id,
        stationId: station.id,
        name: station.name,
        level: level.level,
      }
    );
  }
}
export function collectTraderUnlocks(input: TraderUnlockInput): TraderUnlockGroup[] {
  const { groups, add, addEntry } = groupTraderUnlocks(input);
  for (const task of input.tasks.filter(input.canStartTask)) {
    add(getTaskTraderRequirements(task), { kind: 'task', id: task.id, name: task.name ?? task.id });
  }
  for (const station of input.stations) addStationUpgrades(input, add, station);
  for (const task of input.tasks.filter(input.canEarnPurchase ?? (() => false))) {
    addPurchaseUnlocks(input, addEntry, task);
  }
  return Array.from(groups.values(), (group) => ({
    ...group,
    entries: Array.from(group.entries.values()),
  })).sort((a, b) => a.type.localeCompare(b.type) || a.value - b.value);
}
export const isLoyaltyTier = (tier: number) => Number.isSafeInteger(tier) && tier > 0;
export function unlockGroupTier(group: TraderUnlockGroup) {
  if (group.type === 'purchase') return group.value;
  if (group.type !== 'level') return undefined;
  return levelTier(group);
}
function levelTier(group: TraderUnlockGroup) {
  if (group.method === '>') return Math.floor(group.value) + 1;
  if (group.method === '>=' || group.method === '=') return group.value;
  return undefined;
}
export function filterTraderUnlocks(
  groups: TraderUnlockGroup[],
  tier: number | undefined,
  kind: TraderUnlockFilter
) {
  return groups
    .filter((group) => tier === undefined || unlockGroupTier(group) === tier)
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => kind === 'all' || entry.kind === kind),
    }))
    .filter((group) => group.entries.length);
}
