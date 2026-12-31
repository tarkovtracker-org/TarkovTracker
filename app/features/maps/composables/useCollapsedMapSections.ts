import { useStorage } from '@vueuse/core';
/**
 * Which titled sections of the map's side panels are folded away. The browser remembers them, and
 * folding a section never changes what the map draws.
 */
export function useCollapsedMapSections(storageKey: string, initial: string[] = []) {
  const collapsed = useStorage<string[]>(storageKey, initial);
  const isCollapsed = (key: string): boolean => collapsed.value.includes(key);
  const toggleSection = (key: string): void => {
    collapsed.value = isCollapsed(key)
      ? collapsed.value.filter((candidate) => candidate !== key)
      : [...collapsed.value, key];
  };
  return { isCollapsed, toggleSection };
}
