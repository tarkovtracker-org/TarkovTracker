import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { GAME_MODES } from '@/utils/constants';
import { storyCatalogForMode } from '@/utils/storylineCompletion';
import { storylineTraderUnlocks } from '@/utils/storylineTraderUnlocks';
export function useTraderLockDeps() {
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const traderGameMode = computed(() => tarkovStore.getCurrentGameMode?.() ?? GAME_MODES.PVP);
  const hasCurrentTraderTasks = computed(
    () => metadataStore.tasksCoreGameMode === traderGameMode.value
  );
  const traderStoryCatalog = computed(() =>
    storyCatalogForMode(
      metadataStore.storyChapters ?? [],
      metadataStore.storyChaptersGameMode,
      traderGameMode.value
    )
  );
  const traderStoryUnlocks = computed(() => storylineTraderUnlocks(traderStoryCatalog.value));
  const traderLockDeps = computed(() => ({
    tasks: hasCurrentTraderTasks.value ? metadataStore.tasks : undefined,
    taskUnlockDataReady: hasCurrentTraderTasks.value && metadataStore.tasksRewardsHydrated,
    isTaskComplete: (id: string) => tarkovStore.isTaskComplete(id),
    gameMode: traderGameMode.value,
    storyChapters: traderStoryCatalog.value,
    storyTraderUnlocks: traderStoryUnlocks.value,
    isStoryObjectiveComplete: tarkovStore.isStoryObjectiveComplete,
    isStoryChapterComplete: tarkovStore.isStoryChapterComplete,
    // Only recorded standing is evidence of a legacy unlock. Another trader's
    // quest can award reputation and automatic loyalty without opening this trader.
    getTraderLevel: (id: string) => tarkovStore.getCurrentProgressData()?.traders[id]?.level ?? 1,
    getTraderReputation: (id: string) =>
      tarkovStore.getCurrentProgressData()?.traders[id]?.reputation ?? 0,
  }));
  return { traderGameMode, traderLockDeps };
}
