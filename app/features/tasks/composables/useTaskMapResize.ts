import { useWindowSize } from '@vueuse/core';
import { useMapResize } from '@/composables/useMapResize';
/** Below this width the page is a phone layout, where a map taller than the screen traps scrolling. */
const PHONE_MAX_WIDTH = 640;
const TASK_MAP_MIN_HEIGHT = 240;
/**
 * Height of the Tasks map. By default the map, the clock above it and the resize bar below it fill
 * the window. It can grow past the window on larger screens and can be hidden with the same bar.
 */
export function useTaskMapResize(expanded: Ref<boolean>) {
  const { width } = useWindowSize();
  const isPhone = computed(() => width.value < PHONE_MAX_WIDTH);
  return useMapResize({
    expanded,
    minHeight: TASK_MAP_MIN_HEIGHT,
    autoHeightRatio: () => (isPhone.value ? 0.7 : 0.8),
    maxHeightRatio: () => (isPhone.value ? 0.9 : 1.25),
  });
}
