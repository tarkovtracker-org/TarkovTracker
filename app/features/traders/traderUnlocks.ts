import {
  compareRequirement,
  getTaskTraderRequirements,
  normalizeTraderRequirements,
} from '@/utils/taskRequirements';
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
  onUnknownRequirement?: () => void;
  isUpgradeComplete: (station: HideoutStation, level: HideoutLevel) => boolean;
}
export type TraderUnlockEntry =
  | { kind: 'task'; id: string; name: string }
  | { kind: 'hideout'; id: string; stationId: string; name: string; level: number };
type TraderGate = Exclude<NormalizedTraderRequirement, { requirementType: 'unknown' }>;
interface TraderUnlockGroup {
  type: TraderGate['requirementType'];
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
  const add = (requirements: NormalizedTraderRequirement[], entry: TraderUnlockEntry) => {
    // Normalized unknown gates have no reliable trader identity. Report partial coverage
    // without attaching a requirement to an arbitrary trader.
    if (requirements.some((req) => req.requirementType === 'unknown'))
      input.onUnknownRequirement?.();
    for (const req of requirements.filter((req) => doesTraderGateApply(req, input))) {
      const type = req.requirementType;
      const method = req.compareMethod === '==' ? '=' : req.compareMethod;
      const key = `${type}:${method}:${req.value}`;
      const group = groups.get(key) ?? { type, method, value: req.value, entries: new Map() };
      group.entries.set(entryKey(entry), entry);
      groups.set(key, group);
    }
  };
  return { groups, add };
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
  const { groups, add } = groupTraderUnlocks(input);
  for (const task of input.tasks.filter(input.canStartTask)) {
    add(getTaskTraderRequirements(task), { kind: 'task', id: task.id, name: task.name ?? task.id });
  }
  for (const station of input.stations) addStationUpgrades(input, add, station);
  return Array.from(groups.values(), (group) => ({
    ...group,
    entries: Array.from(group.entries.values()),
  })).sort((a, b) => a.type.localeCompare(b.type) || a.value - b.value);
}
