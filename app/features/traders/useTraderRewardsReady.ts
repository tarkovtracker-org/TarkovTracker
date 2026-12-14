import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
export function useTraderRewardsReady() {
  const metadata = useMetadataStore();
  const tarkov = useTarkovStore();
  return computed(
    () =>
      metadata.tasksRewardsHydrated &&
      !metadata.tasksRewardsLoading &&
      !metadata.tasksRewardsError &&
      metadata.tasksRewardsGameMode === tarkov.getCurrentGameMode()
  );
}
