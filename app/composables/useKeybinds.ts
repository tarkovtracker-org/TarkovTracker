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
interface ShortcutBindings {
  undo: string;
  omnibar: string;
}
interface ShortcutAction {
  matches: (event: KeyboardEvent, bindings: ShortcutBindings) => boolean;
  run: (event: KeyboardEvent, bindings: ShortcutBindings) => void;
}
const slashSearch = (event: KeyboardEvent) =>
  event.key === '/' && ![event.ctrlKey, event.altKey, event.metaKey].some(Boolean);
const isEditableKeyEvent = (event: KeyboardEvent) =>
  isEditableTarget(document.activeElement) || isEditableTarget(event.target);
const matchesSearch = (event: KeyboardEvent, { omnibar }: ShortcutBindings) =>
  searchBindings(omnibar).some((shortcut) => matchesKeybind(event, shortcut)) || slashSearch(event);
export function useKeybinds(): void {
  const preferencesStore = usePreferencesStore();
  const actionHistoryStore = useActionHistoryStore();
  const readBindings = (): ShortcutBindings => ({
    undo: preferencesStore.getKeybindUndo || DEFAULT_KEYBINDS.undo,
    omnibar: preferencesStore.getKeybindOmnibar || DEFAULT_KEYBINDS.omnibar,
  });
  // Checked in order: the first action that matches handles the key press.
  const shortcutActions: ShortcutAction[] = [
    {
      // If two actions are bound to the same combination, firing either one would be
      // ambiguous (e.g. undoing while the user meant to search). Skip both and let the
      // settings UI surface the conflict for the user to resolve.
      matches: (event, { omnibar, undo }) =>
        searchUndoConflict(omnibar, undo) && matchesKeybind(event, undo),
      run: (_event, { undo }) => {
        logger.warn('[useKeybinds] Ignoring ambiguous shortcut bound to multiple actions:', undo);
      },
    },
    {
      matches: (event, { undo }) => matchesKeybind(event, undo),
      run: (event) => {
        event.preventDefault();
        void actionHistoryStore.undoLastAction();
      },
    },
    {
      matches: matchesSearch,
      run: (event) => {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(FOCUS_APP_SEARCH_EVENT));
      },
    },
  ];
  const handleKeydown = (event: KeyboardEvent) => {
    if (isEditableKeyEvent(event)) return;
    const bindings = readBindings();
    shortcutActions.find((action) => action.matches(event, bindings))?.run(event, bindings);
  };
  let disposed = false;
  onMounted(() => {
    void queueIdleTask(
      () => {
        if (disposed) return;
        window.addEventListener('keydown', handleKeydown);
      },
      { timeout: 3000 }
    );
  });
  onUnmounted(() => {
    disposed = true;
    window.removeEventListener('keydown', handleKeydown);
  });
}
