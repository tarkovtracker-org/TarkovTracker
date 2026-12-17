import {
  getItemKeepVerdict,
  indexItemNeeds,
  itemDemands,
  type ItemNeed,
} from '@/features/omnibar/itemKeepVerdict';
import { remainingSellUses } from '@/features/stash-import/sellAdvice';
import {
  outsideProtectedCategories,
  useSellCatalogUnavailable,
} from '@/features/stash-import/useStashSellAdvice';
import { getters, type UserState } from '@/stores/progressState';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import type { HideoutModule, TarkovItem } from '@/types/tarkov';
type Uses = NonNullable<ReturnType<typeof remainingSellUses>>;
function protectsItem(item: TarkovItem, uses: Uses) {
  if (uses.itemIds.has(item.id)) return true;
  if (uses.categoryIds.size && !item.categories?.length) return undefined;
  return !outsideProtectedCategories(item, uses.categoryIds);
}
const readerFor = (state: UserState) => ({
  isTaskComplete: getters.isTaskComplete(state),
  isTaskObjectiveComplete: getters.isTaskObjectiveComplete(state),
  isHideoutModuleComplete: getters.isHideoutModuleComplete(state),
  isHideoutPartComplete: getters.isHideoutPartComplete(state),
  getObjectiveCount: getters.getObjectiveCount(state),
  getHideoutPartCount: getters.getHideoutPartCount(state),
});
export function useItemAdvice(
  hasItems: () => boolean
): (item: TarkovItem) => ReturnType<typeof getItemKeepVerdict> {
  const metadata = useMetadataStore();
  const store = useTarkovStore();
  const progress = useProgressStore();
  const preferences = usePreferencesStore();
  const unavailable = useSellCatalogUnavailable(() => store.currentGameMode);
  const uses = computed(() =>
    unavailable.value
      ? undefined
      : remainingSellUses(metadata.tasks, metadata.hideoutModules, store)
  );
  const index = computed(() =>
    indexItemNeeds([...metadata.neededItemTaskObjectives, ...metadata.neededItemHideoutModules])
  );
  const hidden = computed(() => {
    const ids = new Set(preferences.getHiddenTaskIds);
    return metadata.tasks
      .filter((task) => ids.has(task.id))
      .map((task) => ({
        name: task.name ?? task.id,
        uses: remainingSellUses([task], [], store),
      }));
  });
  const taskSource = (taskId: string) => metadata.getTaskById(taskId)?.name ?? taskId;
  const stationSource = ({ stationId, level }: HideoutModule) =>
    [metadata.getStationById(stationId)?.name ?? stationId, level].join(' ');
  const source = (need: ItemNeed) =>
    need.needType === 'taskObjective' ? taskSource(need.taskId) : stationSource(need.hideoutModule);
  const visibleNeed = (need: ItemNeed) => {
    if (preferences.itemsTeamNonFIRHidden && !need.foundInRaid) return false;
    return need.needType !== 'hideoutModule' || !preferences.itemsTeamHideoutHidden;
  };
  const teamNeeds = (needs: ItemNeed[]) => {
    if (preferences.itemsTeamAllHidden) return [];
    const visible = needs.filter(visibleNeed);
    return Object.entries(progress.visibleTeamStores).flatMap(([user, member]) => {
      if (user === 'self' || member.currentGameMode !== store.currentGameMode) return [];
      const demands = itemDemands(visible, readerFor(member), () => progress.getDisplayName(user));
      // A shared pool's total is never the number of this particular item to keep.
      const direct = demands.filter((entry) => !entry.alternative);
      return direct.length ? direct : demands.slice(0, 1);
    });
  };
  const needsCategories = computed(() => hasItems() && Boolean(uses.value?.categoryIds.size));
  watch(
    needsCategories,
    (required) => {
      if (required && !metadata.itemsFullLoaded) void metadata.ensureItemsFullLoaded();
    },
    { immediate: true }
  );
  return (item: TarkovItem) => {
    const catalog = uses.value;
    if (!catalog)
      return getItemKeepVerdict({ protectedUse: undefined, hidden: [], self: [], team: [] });
    const needs = index.value.get(item.id) ?? [];
    const protectedUse = protectsItem(item, catalog);
    const hiddenNames = hidden.value
      .filter((entry) => entry.uses && protectsItem(item, entry.uses))
      .map((entry) => entry.name);
    return getItemKeepVerdict({
      protectedUse,
      hidden: hiddenNames,
      self: itemDemands(needs, store, source),
      team: teamNeeds(needs),
    });
  };
}
