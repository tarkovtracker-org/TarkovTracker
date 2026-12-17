import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTaskCardLinks } from '@/features/tasks/composables/useTaskCardLinks';
import { openExternalUrl } from '@/utils/redirect';
vi.mock('@/utils/redirect', () => ({ openExternalUrl: vi.fn() }));
vi.mock('@/composables/useWikiLink', () => ({
  useWikiLink: () => ({
    toWikiUrl: (url: string | null | undefined) => (url?.startsWith('https://') ? url : undefined),
  }),
}));
vi.mock('@/composables/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: vi.fn() }),
  writeToClipboard: vi.fn(),
}));
const SEARCH_URL = 'https://escapefromtarkov.fandom.com/wiki/Special:Search?query=';
const openItemOnWiki = (item: { id: string; name?: string; wikiLink?: string } | null) => {
  const links = useTaskCardLinks({ task: () => ({ id: 'task-1' }) });
  links.setSelectedItem(item);
  links.openItemOnWiki();
};
describe('useTaskCardLinks openItemOnWiki', () => {
  beforeEach(() => {
    vi.mocked(openExternalUrl).mockClear();
  });
  it('does nothing without a selected item', () => {
    openItemOnWiki(null);
    expect(openExternalUrl).not.toHaveBeenCalled();
  });
  it("opens the item's own trusted wiki link", () => {
    openItemOnWiki({ id: 'item-1', name: 'Item', wikiLink: 'https://wiki.example/Item' });
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith('https://wiki.example/Item');
  });
  it('does not fall back to a search when the own wiki link is untrusted', () => {
    openItemOnWiki({ id: 'item-1', name: 'Item', wikiLink: 'javascript:alert(1)' });
    expect(openExternalUrl).not.toHaveBeenCalled();
  });
  it('searches the wiki by the trimmed item name when the link is missing', () => {
    openItemOnWiki({ id: 'item-1', name: '  Old key & lock ' });
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(
      `${SEARCH_URL}${encodeURIComponent('Old key & lock')}`
    );
  });
  it('searches the wiki by item id when the name is blank', () => {
    openItemOnWiki({ id: 'item-1', name: '   ', wikiLink: '' });
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(`${SEARCH_URL}item-1`);
  });
});
