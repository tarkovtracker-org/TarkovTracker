import { useStorage } from '@vueuse/core';
/** What the left rail shows beside the map. */
export type MapRailView = 'quests' | 'layers';
type SavedRailView = MapRailView | 'closed' | '';
/** Below this map width an open panel covers most of the map. */
export const MAP_PANELS_ROOMY_WIDTH = 880;
const LEGACY_LAYERS_PANEL_KEY = 'map_layers_panel_open';
const LEGACY_VIEWS: Record<string, SavedRailView> = { true: 'layers', false: 'closed' };
/** The panel that held the layers before the rail remembered only whether it was open. */
function legacyRailView(): SavedRailView {
  try {
    return LEGACY_VIEWS[localStorage.getItem(LEGACY_LAYERS_PANEL_KEY) ?? ''] ?? '';
  } catch {
    return '';
  }
}
/**
 * Open state of the map's side panels: the left rail (Quests or Layers) and Map options.
 *
 * A roomy map shows Layers until the user picks another view or closes the rail, and remembers
 * that choice. A small map starts with everything closed, shows one panel at a time and forgets it,
 * so a choice made with room to spare never covers the map later.
 */
export function useMapPanels(surfaceWidth: Readonly<Ref<number>>, hasQuests: () => boolean) {
  const isRoomy = computed(() => surfaceWidth.value >= MAP_PANELS_ROOMY_WIDTH);
  const savedView = useStorage<SavedRailView>('map_side_view', legacyRailView());
  const temporaryView = ref<MapRailView | null>(null);
  const isOptionsOpen = ref(false);
  /** Uncover a small map, e.g. to show a place the user asked for. */
  const closeCoveringPanels = () => {
    if (isRoomy.value) return;
    temporaryView.value = null;
    isOptionsOpen.value = false;
  };
  // A hidden map has no width, which says nothing about its size, so the last known answer stays.
  const isSmall = computed<boolean>((wasSmall) =>
    surfaceWidth.value > 0 ? !isRoomy.value : (wasSmall ?? false)
  );
  // A map that becomes small starts uncovered too, instead of keeping both panels open over it.
  watch(isSmall, closeCoveringPanels, { flush: 'sync' });
  const roomyView = (): MapRailView | null => {
    if (savedView.value === 'closed') return null;
    return savedView.value === 'quests' && hasQuests() ? 'quests' : 'layers';
  };
  const railView = computed(() => (isRoomy.value ? roomyView() : temporaryView.value));
  const setRailView = (view: MapRailView | null) => {
    if (isRoomy.value) {
      savedView.value = view ?? 'closed';
      return;
    }
    temporaryView.value = view;
    if (view) isOptionsOpen.value = false;
  };
  const toggleRailView = (view: MapRailView) => setRailView(railView.value === view ? null : view);
  const setOptionsOpen = (open: boolean) => {
    isOptionsOpen.value = open;
    if (open && !isRoomy.value) temporaryView.value = null;
  };
  return {
    isRoomy,
    railView,
    setRailView,
    toggleRailView,
    isOptionsOpen,
    setOptionsOpen,
    closeCoveringPanels,
  };
}
