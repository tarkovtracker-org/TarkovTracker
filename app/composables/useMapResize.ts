import { useStorage, useWindowSize } from '@vueuse/core';
export type UseMapResizeOptions = {
  storageKey?: string;
  /** Fixed height used until resized; omit to size from the window via `autoHeightRatio`. */
  defaultHeight?: number;
  autoHeightRatio?: MaybeRefOrGetter<number>;
  minHeight?: number;
  maxHeightRatio?: MaybeRefOrGetter<number>;
  step?: number;
  /**
   * Whether the panel is shown at all. When given, resizing below the minimum hides the panel and
   * keeps its last height for when it is shown again.
   */
  expanded?: Ref<boolean>;
};
export interface UseMapResizeReturn {
  mapHeight: Ref<number>;
  mapHeightMax: Readonly<Ref<number>>;
  /** Lowest height the bar can reach: 0 when the panel can be hidden. */
  mapHeightMin: number;
  isAutoHeight: Readonly<Ref<boolean>>;
  isCollapsed: Readonly<Ref<boolean>>;
  resetHeight: () => void;
  resizeHandleRef: Ref<HTMLElement | null>;
  isResizing: Readonly<Ref<boolean>>;
  startResize: (event: PointerEvent) => void;
  stopResize: () => void;
  onResizeKeydown: (event: KeyboardEvent) => void;
}
const MAP_HEIGHT_MIN = 320;
const MAP_HEIGHT_MAX_FALLBACK = 1200;
const MAP_HEIGHT_STEP = 24;
/** Pointer travel before a press on the handle counts as a resize, so a click keeps auto height. */
const RESIZE_DRAG_THRESHOLD = 3;
/** Share of the window an untouched map fills, leaving room for its header and legend. */
const MAP_HEIGHT_AUTO_RATIO = 0.75;
/** Used before the window is measured (SSR) and as the old fixed tasks map default. */
const MAP_HEIGHT_FALLBACK = 520;
const heightSerializer = {
  read: (raw: string): number | null => {
    const value = Number(raw);
    return raw === '' || !Number.isFinite(value) ? null : value;
  },
  write: (value: number | null): string => (value === null ? '' : String(value)),
};
const readLegacyChoice = (raw: string | null, untouchedHeight: number): number | null => {
  const value = heightSerializer.read(raw ?? '');
  return value === untouchedHeight ? null : value;
};
/**
 * One-time move from the old key, which wrote its fixed default on first visit. A stored value
 * equal to that default means "never resized"; anything else was the user's choice and is kept.
 * Chosen heights live under a separate key, so a later choice of exactly that value is exact.
 */
function migrateLegacyHeight(legacyKey: string, choiceKey: string, untouchedHeight: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const legacy = localStorage.getItem(legacyKey);
    if (legacy === null) return;
    const choice = readLegacyChoice(legacy, untouchedHeight);
    // Persist the replacement before deleting the old value, so a storage error cannot lose it.
    if (choice !== null && localStorage.getItem(choiceKey) === null) {
      localStorage.setItem(choiceKey, String(choice));
    }
    localStorage.removeItem(legacyKey);
  } catch {
    // Storage can be unavailable (privacy modes); the automatic height still works.
  }
}
/**
 * Resizable panel height. Until the user resizes it, the height follows the window (or the fixed
 * `defaultHeight` when given); a chosen height persists, and `resetHeight` restores the default.
 * With `expanded`, the smallest size is hidden, and any action that grows the panel shows it again.
 */
export function useMapResize(options: UseMapResizeOptions = {}): UseMapResizeReturn {
  const {
    storageKey = 'tasks_map_height',
    defaultHeight,
    autoHeightRatio = MAP_HEIGHT_AUTO_RATIO,
    minHeight = MAP_HEIGHT_MIN,
    maxHeightRatio = 0.85,
    step = MAP_HEIGHT_STEP,
    expanded,
  } = options;
  const { height: windowHeight } = useWindowSize();
  const choiceKey = `${storageKey}_choice`;
  migrateLegacyHeight(storageKey, choiceKey, defaultHeight ?? MAP_HEIGHT_FALLBACK);
  const mapHeightStorage = useStorage<number | null>(choiceKey, null, undefined, {
    serializer: heightSerializer,
  });
  const measuredWindowHeight = computed(() =>
    Number.isFinite(windowHeight.value) && windowHeight.value > 0 ? windowHeight.value : null
  );
  const mapHeightMax = computed(() => {
    if (measuredWindowHeight.value === null) return MAP_HEIGHT_MAX_FALLBACK;
    return Math.max(minHeight, Math.round(measuredWindowHeight.value * toValue(maxHeightRatio)));
  });
  const clampHeight = (value: number) => Math.min(Math.max(value, minHeight), mapHeightMax.value);
  const autoHeight = computed(() => {
    if (defaultHeight !== undefined) return clampHeight(defaultHeight);
    const viewport = measuredWindowHeight.value;
    return clampHeight(
      viewport === null ? MAP_HEIGHT_FALLBACK : Math.round(viewport * toValue(autoHeightRatio))
    );
  });
  const mapHeight = computed({
    get: () => {
      const stored = mapHeightStorage.value;
      return typeof stored === 'number' ? clampHeight(stored) : autoHeight.value;
    },
    set: (value: number) => {
      mapHeightStorage.value = clampHeight(value);
    },
  });
  const isAutoHeight = computed(() => typeof mapHeightStorage.value !== 'number');
  const isCollapsed = computed(() => expanded?.value === false);
  const setExpanded = (value: boolean) => {
    if (expanded) expanded.value = value;
  };
  const resetHeight = () => {
    mapHeightStorage.value = null;
    setExpanded(true);
  };
  /** Pulled at least halfway below the minimum, the panel hides instead of stopping there. */
  const collapsesAt = (height: number) => expanded !== undefined && height < minHeight / 2;
  watch(mapHeightMax, (nextMax) => {
    const stored = mapHeightStorage.value;
    if (typeof stored === 'number' && stored > nextMax) {
      mapHeightStorage.value = nextMax;
    }
  });
  const resizeHandleRef = ref<HTMLElement | null>(null);
  const resizeState = ref<{
    startY: number;
    startHeight: number;
    /** The chosen height before this drag, restored if the drag ends up hiding the panel. */
    startChoice: number | null;
    pointerId: number;
    dragging: boolean;
  } | null>(null);
  const savedUserSelect = ref('');
  const isResizing = computed(() => resizeState.value !== null);
  const onResizeMove = (event: PointerEvent) => {
    const state = resizeState.value;
    if (!state) return;
    if (state.pointerId !== event.pointerId) return;
    const delta = event.clientY - state.startY;
    if (!state.dragging && Math.abs(delta) < RESIZE_DRAG_THRESHOLD) return;
    state.dragging = true;
    const height = Math.round(state.startHeight + delta);
    const collapses = collapsesAt(height);
    if (collapses) mapHeightStorage.value = state.startChoice;
    else mapHeight.value = height;
    setExpanded(!collapses);
  };
  /** A plain click or tap on the bar of a hidden panel shows it again at its last height. */
  const onResizeRelease = (event: PointerEvent) => {
    const state = resizeState.value;
    if (state?.pointerId === event.pointerId && !state.dragging) setExpanded(true);
    stopResize(event);
  };
  const stopResize = (event?: PointerEvent) => {
    const state = resizeState.value;
    if (!state) return;
    if (event && state.pointerId !== event.pointerId) return;
    const pointerId = state.pointerId;
    const handle = resizeHandleRef.value;
    resizeState.value = null;
    if (handle?.hasPointerCapture?.(pointerId)) {
      handle.releasePointerCapture(pointerId);
    }
    document.body.style.userSelect = savedUserSelect.value;
    savedUserSelect.value = '';
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeRelease);
    window.removeEventListener('pointercancel', stopResize);
    handle?.removeEventListener('lostpointercapture', stopResize);
  };
  const startResize = (event: PointerEvent) => {
    if (event.button !== 0 || resizeState.value) return;
    const handle = resizeHandleRef.value;
    if (!handle) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    resizeState.value = {
      startY: event.clientY,
      startHeight: isCollapsed.value ? 0 : mapHeight.value,
      startChoice: mapHeightStorage.value,
      pointerId: event.pointerId,
      dragging: false,
    };
    savedUserSelect.value = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeRelease);
    window.addEventListener('pointercancel', stopResize);
    handle?.addEventListener?.('lostpointercapture', stopResize);
  };
  const shrink = () => {
    if (isCollapsed.value) return;
    if (expanded && mapHeight.value <= minHeight) return setExpanded(false);
    mapHeight.value = mapHeight.value - step;
  };
  const grow = () => {
    if (isCollapsed.value) return setExpanded(true);
    mapHeight.value = mapHeight.value + step;
  };
  const jumpToSmallest = () => {
    if (expanded) return setExpanded(false);
    mapHeight.value = minHeight;
  };
  const jumpToLargest = () => {
    mapHeight.value = mapHeightMax.value;
    setExpanded(true);
  };
  // Arrows step, Home/End jump to the limits, and Enter returns to the automatic height.
  const keyActions: Record<string, () => void> = {
    ArrowUp: shrink,
    ArrowDown: grow,
    Home: jumpToSmallest,
    End: jumpToLargest,
    Enter: resetHeight,
  };
  const onResizeKeydown = (event: KeyboardEvent) => {
    const action = Object.hasOwn(keyActions, event.key) ? keyActions[event.key] : undefined;
    if (!action) return;
    action();
    event.preventDefault();
  };
  onScopeDispose(() => {
    stopResize();
  });
  return {
    mapHeight,
    mapHeightMax,
    mapHeightMin: expanded ? 0 : minHeight,
    isAutoHeight,
    isCollapsed,
    resetHeight,
    resizeHandleRef,
    isResizing,
    startResize,
    stopResize,
    onResizeKeydown,
  };
}
