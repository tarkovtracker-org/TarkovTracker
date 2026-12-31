import { getNeededItemId, neededCountOf } from '@/utils/neededItems/filters';
import type { NeededItemTaskObjective, NeededItemHideoutModule } from '@/types/tarkov';
export type ItemNeed = NeededItemTaskObjective | NeededItemHideoutModule;
export interface ItemDemand {
  name: string;
  count: number;
  fir: boolean;
  alternative: boolean;
}
export interface ItemReader {
  isTaskComplete: (id: string) => boolean;
  isTaskObjectiveComplete: (id: string) => boolean;
  isHideoutModuleComplete: (id: string) => boolean;
  isHideoutPartComplete: (id: string) => boolean;
  getObjectiveCount: (id: string) => number;
  getHideoutPartCount: (id: string) => number;
}
function acceptedIds(need: ItemNeed) {
  const accepted = need.needType === 'taskObjective' ? (need.acceptedItems ?? []) : [];
  const ids = [getNeededItemId(need), ...accepted.map((item) => item.id)];
  return new Set(ids.filter((id): id is string => Boolean(id)));
}
export function indexItemNeeds(needs: ItemNeed[]) {
  const index = new Map<string, ItemNeed[]>();
  for (const need of needs) {
    for (const id of acceptedIds(need)) {
      const entries = index.get(id) ?? [];
      entries.push(need);
      index.set(id, entries);
    }
  }
  return index;
}
function moduleOutstanding(need: NeededItemHideoutModule, reader: ItemReader) {
  if (
    reader.isHideoutModuleComplete(need.hideoutModule.id) ||
    reader.isHideoutPartComplete(need.id)
  )
    return 0;
  return neededCountOf(need) - reader.getHideoutPartCount(need.id);
}
function outstanding(need: ItemNeed, reader: ItemReader) {
  if (need.needType === 'hideoutModule') return moduleOutstanding(need, reader);
  if (
    reader.isTaskComplete(need.taskId) ||
    reader.isTaskObjectiveComplete(need.sourceObjectiveId ?? need.id)
  )
    return 0;
  return neededCountOf(need) - reader.getObjectiveCount(need.id);
}
function hasAlternative(need: ItemNeed) {
  return need.needType === 'taskObjective' && acceptedIds(need).size > 1;
}
export function itemDemands(
  needs: ItemNeed[],
  reader: ItemReader,
  name: (need: ItemNeed) => string
): ItemDemand[] {
  const groups = new Map<string, ItemDemand>();
  for (const need of needs) {
    const count = outstanding(need, reader);
    if (count <= 0) continue;
    const alternative = hasAlternative(need);
    const fir = Boolean(need.foundInRaid);
    const source = name(need);
    const key = JSON.stringify([source, fir, alternative]);
    const entry = groups.get(key) ?? { name: source, count: 0, fir, alternative };
    entry.count += count;
    groups.set(key, entry);
  }
  return [...groups.values()];
}
interface ItemContext {
  protectedUse: boolean | undefined;
  hidden: string[];
  self: ItemDemand[];
  team: ItemDemand[];
}
function secondaryStatus(context: ItemContext) {
  if (context.hidden.length || context.protectedUse) return 'protected';
  return context.team.length ? 'team' : 'safe';
}
function statusFor(context: ItemContext) {
  if (context.self.length) return 'keep';
  return context.protectedUse === undefined ? 'unknown' : secondaryStatus(context);
}
export function getItemKeepVerdict(context: ItemContext) {
  const total = (fir: boolean) =>
    context.self
      .filter((source) => !source.alternative && source.fir === fir)
      .reduce((sum, source) => sum + source.count, 0);
  return { ...context, status: statusFor(context), fir: total(true), any: total(false) };
}
