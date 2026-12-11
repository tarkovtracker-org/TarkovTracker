import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { usePreferencesStore } from '@/stores/usePreferences';
import { queueIdleTask } from '@/utils/idleScheduler';
import { DEFAULT_KEYBINDS, keybindsConflict, matchesKeybind } from '@/utils/keybinds';
import { logger } from '@/utils/logger';
/** Asks the app-bar search to take focus; dispatched by the search shortcuts. */
export const FOCUS_APP_SEARCH_EVENT = 'focus-app-search';
function isEditing(element: Element | null) {
  if (!(element instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA'].includes(element.tagName) || element.isContentEditable;
}
const slashSearch = (event: KeyboardEvent) =>
  event.key === '/' && ![event.ctrlKey, event.altKey, event.metaKey].some(Boolean);
const matchesSearch = (event: KeyboardEvent, binding: string) =>
  matchesKeybind(event, binding) ||
  slashSearch(event) ||
  (keybindsConflict(binding, DEFAULT_KEYBINDS.omnibar) && matchesKeybind(event, 'meta+k'));
export function useKeybinds(): void {
  const preferencesStore = usePreferencesStore();
  const actionHistoryStore = useActionHistoryStore();
  const handleKeydown = (event: KeyboardEvent) => {
    if (isEditing(document.activeElement)) return;
    const matchesShortcut = (shortcut: string) => matchesKeybind(event, shortcut);
    const undoShortcut = preferencesStore.getKeybindUndo || DEFAULT_KEYBINDS.undo;
    const omnibarShortcut = preferencesStore.getKeybindOmnibar || DEFAULT_KEYBINDS.omnibar;
    // If two actions are bound to the same combination, firing either one would be
    // ambiguous (e.g. undoing while the user meant to search). Skip both and let the
    // settings UI surface the conflict for the user to resolve.
    if (keybindsConflict(undoShortcut, omnibarShortcut) && matchesShortcut(undoShortcut)) {
      logger.warn(
        '[useKeybinds] Ignoring ambiguous shortcut bound to multiple actions:',
        undoShortcut
      );
      return;
    }
    if (matchesShortcut(undoShortcut)) {
      event.preventDefault();
      void actionHistoryStore.undoLastAction();
      return;
    }
    if (matchesSearch(event, omnibarShortcut)) {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent(FOCUS_APP_SEARCH_EVENT));
      return;
    }
  };
  onMounted(() => {
    void queueIdleTask(
      () => {
        window.addEventListener('keydown', handleKeydown);
      },
      { timeout: 3000 }
    );
  });
  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown);
  });
}
