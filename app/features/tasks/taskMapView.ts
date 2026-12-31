import type { MapViewState } from '@/composables/useLeafletMap';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { TarkovMap, Task } from '@/types/tarkov';
import type { MapTaskVisibilityActions } from '@/utils/maps/mapTaskVisibility';
import type { CultistWindowScope } from '@/utils/mapTime';
/**
 * One async wrapper for the inline and fullscreen Tasks maps, so opening fullscreen renders the
 * map chunk the inline card already loaded instead of resolving it a second time.
 */
export const TaskLeafletMap = defineAsyncComponent(() => import('@/features/maps/LeafletMap.vue'));
/** One raid clock reading in a Tasks map header, labelled for display. */
export interface TaskMapClockEntry {
  icon: string;
  period: string;
  label: string;
  value: string;
  cultist?: boolean;
  cultistScope?: CultistWindowScope;
}
/** Map state that the inline Tasks map card and its fullscreen overlay both render. */
export interface TaskMapView {
  map: TarkovMap | null;
  marks: MapMark[];
  raidPosition: RaidPositionSession | undefined;
  taskVisibilityActions: MapTaskVisibilityActions;
  showExtracts: boolean;
  clockEntries: TaskMapClockEntry[];
  /** Quests listed in the visibility panel above the map. */
  planTasks: Task[];
  hiddenTaskIds: ReadonlySet<string>;
  taskColors: ReadonlyMap<string, string>;
  /** Trader reputation minimums the listed quests can meet, smallest first. */
  reputationLevels: readonly number[];
  /** Quest rewards are loaded, so an empty list of minimums means no quest grants reputation. */
  reputationReady: boolean;
  /** The game has quests on this map, whether or not the current filters list any. */
  hasMapQuests: boolean;
  highlightedTaskId: string | null;
  lockedTaskId: string | null;
}
/** Methods the Tasks page calls on a rendered Leaflet map. */
export interface TaskLeafletMapHandle {
  /** `zoom` also centers the objective, close enough to separate it from nearby markers. */
  activateObjectivePopup: (id: string, options?: { zoom?: boolean }) => boolean;
  /** Changes with every marker draw on the finished map; 0 while the map is still loading. */
  readonly objectiveDraw: number;
  closeActivePopup: () => void;
  getViewState: () => MapViewState | null;
  setViewState: (state: MapViewState) => void;
  getFloor: () => string;
  setFloor: (floor: string) => void;
}
