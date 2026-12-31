import { getMapReputationLevels, resolveMapReputation } from '@/utils/maps/mapTaskVisibility';
import type { Task } from '@/types/tarkov';
/**
 * The map's trader reputation filter. Its choices come from the quests the map would list without
 * it, so they follow the open map, the other filters and newly unlocked quests.
 *
 * The player's choice is kept as asked for, and `minimum` is the matching choice on the open map.
 * A minimum this map cannot reach reads as all quests until a map offers it again.
 */
export function useMapReputationFilter(eligibleTasks: () => readonly Task[]) {
  const requested = ref<number | null>(null);
  const levels = computed(() => getMapReputationLevels(eligibleTasks()));
  const minimum = computed<number | null>({
    get: () => resolveMapReputation(requested.value, levels.value),
    set: (value) => {
      requested.value = value;
    },
  });
  return { levels, minimum };
}
