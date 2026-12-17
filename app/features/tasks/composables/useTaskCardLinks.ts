import { useCopyToClipboard, writeToClipboard } from '@/composables/useCopyToClipboard';
import { useWikiLink } from '@/composables/useWikiLink';
import { openExternalUrl } from '@/utils/redirect';
import type { Task } from '@/types/tarkov';
interface UseTaskCardLinksOptions {
  task: () => Task;
}
type SelectedTaskItem = {
  id: string;
  name?: string;
  wikiLink?: string;
};
interface UseTaskCardLinksReturn {
  selectedItem: Ref<SelectedTaskItem | null>;
  tarkovDevTaskUrl: ComputedRef<string>;
  copyTextToClipboard: (text: string) => Promise<boolean>;
  copyTaskLink: () => Promise<boolean>;
  openTaskWiki: () => void;
  openTaskOnTarkovDev: () => void;
  setSelectedItem: (item: SelectedTaskItem | null) => void;
  openItemOnTarkovDev: () => void;
  openItemOnWiki: () => void;
}
const itemWikiSearchUrl = (item: SelectedTaskItem): string =>
  `https://escapefromtarkov.fandom.com/wiki/Special:Search?query=${encodeURIComponent(item.name?.trim() || item.id)}`;
export function useTaskCardLinks(options: UseTaskCardLinksOptions): UseTaskCardLinksReturn {
  const { task } = options;
  const router = useRouter();
  const { toWikiUrl } = useWikiLink();
  const { copyToClipboard } = useCopyToClipboard();
  const selectedItem = ref<SelectedTaskItem | null>(null);
  const tarkovDevTaskUrl = computed(() => `https://tarkov.dev/task/${task().id}`);
  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    return writeToClipboard(text);
  };
  const copyTaskLink = async (): Promise<boolean> => {
    const href = router.resolve(`/tasks?task=${task().id}`).href;
    return copyToClipboard(`${window.location.origin}${href}`, { revealValue: false });
  };
  const openTaskWiki = () => {
    const wikiLink = toWikiUrl(task().wikiLink);
    if (wikiLink) {
      openExternalUrl(wikiLink);
    }
  };
  const openTaskOnTarkovDev = () => {
    openExternalUrl(tarkovDevTaskUrl.value);
  };
  const setSelectedItem = (item: SelectedTaskItem | null) => {
    selectedItem.value = item;
  };
  const openItemOnTarkovDev = () => {
    if (!selectedItem.value) return;
    openExternalUrl(`https://tarkov.dev/item/${selectedItem.value.id}`);
  };
  // An item's own wiki link wins even when it is untrusted; only a missing link falls back to search.
  const openItemOnWiki = () => {
    const item = selectedItem.value;
    if (!item) return;
    const wikiUrl = toWikiUrl(item.wikiLink || itemWikiSearchUrl(item));
    if (wikiUrl) openExternalUrl(wikiUrl);
  };
  return {
    selectedItem,
    tarkovDevTaskUrl,
    copyTextToClipboard,
    copyTaskLink,
    openTaskWiki,
    openTaskOnTarkovDev,
    setSelectedItem,
    openItemOnTarkovDev,
    openItemOnWiki,
  };
}
