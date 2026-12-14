import { TASK_ROUTE_PATHS, TASK_VIEW_TAB_PATHS } from '@/utils/taskRouteView';
import type { PageHelpKey } from '@/composables/usePageHelpContent';
export interface PageHelpCloseOptions {
  restoreFocus?: boolean;
}
const PAGE_HELP_PATHS: Record<PageHelpKey, string[]> = {
  dashboard: ['/'],
  hideout: ['/hideout'],
  needed_items: ['/needed-items', '/neededitems'],
  tasks: [...Object.values(TASK_VIEW_TAB_PATHS), TASK_ROUTE_PATHS.traders],
};
export function usePageHelpState(pageKey: PageHelpKey): {
  isOpen: globalThis.Ref<boolean>;
  open: () => void;
  close: (options?: PageHelpCloseOptions) => void;
  toggle: () => void;
  consumeRestoreFocusOnClose: () => boolean;
} {
  const isOpen = useState<boolean>(`pageHelp:${pageKey}:isOpen`, () => false);
  const restoreFocusOnClose = useState<boolean>(`pageHelp:${pageKey}:restoreFocus`, () => true);
  const route = useRoute();
  const open = () => {
    restoreFocusOnClose.value = true;
    isOpen.value = true;
  };
  const close = (options: PageHelpCloseOptions = {}) => {
    restoreFocusOnClose.value = options.restoreFocus ?? true;
    isOpen.value = false;
  };
  const toggle = () => {
    if (isOpen.value) {
      close();
      return;
    }
    open();
  };
  const consumeRestoreFocusOnClose = () => {
    const shouldRestoreFocus = restoreFocusOnClose.value;
    restoreFocusOnClose.value = true;
    return shouldRestoreFocus;
  };
  watch(
    () => route.path,
    (path) => {
      if (PAGE_HELP_PATHS[pageKey].includes(path.replace(/\/+$/, '') || '/')) return;
      restoreFocusOnClose.value = true;
      isOpen.value = false;
    },
    { immediate: true }
  );
  return {
    isOpen,
    open,
    close,
    toggle,
    consumeRestoreFocusOnClose,
  };
}
