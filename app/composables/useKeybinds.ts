import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { usePreferencesStore } from '@/stores/usePreferences';
import { isEditableTarget } from '@/utils/editableTarget';
import { queueIdleTask } from '@/utils/idleScheduler';
import {
  DEFAULT_KEYBINDS,
  matchesKeybind,
  searchBindings,
  searchUndoConflict,
} from '@/utils/keybinds';
import { logger } from '@/utils/logger';
/** Asks the app-bar search to take focus; dispatched by the search shortcuts. */
export const FOCUS_APP_SEARCH_EVENT = 'focus-app-search';
const slashSearch = (event: KeyboardEvent) =>
  event.key === '/' && ![event.ctrlKey, event.altKey, event.metaKey].some(Boolean);
export function useKeybinds(): void {
  const preferencesStore = usePreferencesStore();
  const actionHistoryStore = useActionHistoryStore();
  const handleKeydown = (event: KeyboardEvent) => {
    if (isEditableTarget(document.activeElement) || isEditableTarget(event.target)) return;
    const matchesShortcut = (shortcut: string) => matchesKeybind(event, shortcut);
    const undoShortcut = preferencesStore.getKeybindUndo || DEFAULT_KEYBINDS.undo;
    const omnibarShortcut = preferencesStore.getKeybindOmnibar || DEFAULT_KEYBINDS.omnibar;
    // If two actions are bound to the same combination, firing either one would be
    // ambiguous (e.g. undoing while the user meant to search). Skip both and let the
    // settings UI surface the conflict for the user to resolve.
    if (searchUndoConflict(omnibarShortcut, undoShortcut) && matchesShortcut(undoShortcut)) {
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
    if (searchBindings(omnibarShortcut).some(matchesShortcut) || slashSearch(event)) {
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
