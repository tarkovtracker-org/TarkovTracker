import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import GameItem from '@/components/ui/GameItem.vue';
import { openExternalUrl } from '@/utils/redirect';
const { copyToClipboardMock } = vi.hoisted(() => ({ copyToClipboardMock: vi.fn() }));
mockNuxtImport('useCopyToClipboard', () => () => ({ copyToClipboard: copyToClipboardMock }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: ref('en'),
    t: (key: string) => key,
  }),
}));
vi.mock('@/composables/useWikiLink', () => ({
  useWikiLink: () => ({
    toWikiUrl: (url: string | null | undefined) => (url?.startsWith('https://') ? url : undefined),
  }),
}));
vi.mock('@/utils/formatters', () => ({
  useLocaleNumberFormatter: () => (value: number) => String(value),
}));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/utils/redirect', () => ({
  openExternalUrl: vi.fn(),
}));
const openMock = vi.fn();
const ContextMenuStub = defineComponent({
  template: '<div><slot :close="close" /></div>',
  setup(_, { expose }) {
    const close = vi.fn();
    expose({ open: openMock, close });
    return { close };
  },
});
const defaultStubs = {
  AppTooltip: true,
  ContextMenu: ContextMenuStub,
  ContextMenuItem: true,
  ItemCountControls: true,
  NuxtImg: true,
  NuxtLink: true,
  UIcon: true,
};
describe('GameItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('keeps the copy action light over the fixed-dark action overlay', () => {
    const wrapper = mount(GameItem, {
      props: {
        itemId: 'test-item',
        itemName: 'Test Item',
        devLink: 'https://tarkov.dev/item/test',
      },
      global: {
        stubs: { ...defaultStubs, AppTooltip: { template: '<div><slot /></div>' } },
      },
    });
    expect(wrapper.get('button').classes()).toContain('light:text-white');
    wrapper.unmount();
  });
  it('suppresses native context menu synchronously on right-click', async () => {
    const wrapper = mount(GameItem, {
      props: {
        itemId: 'test-item',
        itemName: 'Test Item',
        devLink: 'https://tarkov.dev/item/test',
        simpleMode: true,
        isVisible: true,
      },
      global: { stubs: defaultStubs },
    });
    const rootDiv = wrapper.find('.group');
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    const stopPropagationSpy = vi.spyOn(event, 'stopPropagation');
    rootDiv.element.dispatchEvent(event);
    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(stopPropagationSpy).toHaveBeenCalled();
  });
  it('opens custom context menu after mount via nextTick', async () => {
    const wrapper = mount(GameItem, {
      props: {
        itemId: 'test-item',
        itemName: 'Test Item',
        devLink: 'https://tarkov.dev/item/test',
        simpleMode: true,
        isVisible: true,
      },
      global: { stubs: defaultStubs },
    });
    const rootDiv = wrapper.find('.group');
    await rootDiv.trigger('contextmenu');
    await flushPromises();
    expect(openMock).toHaveBeenCalledTimes(1);
  });
  it('falls back to the ID-derived tarkov.dev URL for an untrusted devLink', () => {
    const wrapper = mount(GameItem, {
      props: { itemId: 'test-item', devLink: 'javascript:alert(1)', wikiLink: 'data:text/html,x' },
      global: {
        stubs: { ...defaultStubs, AppTooltip: { template: '<div><slot /></div>' } },
      },
    });
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toEqual(['https://tarkov.dev/item/test-item']);
    wrapper.unmount();
  });
  it('keeps the ID-derived tarkov.dev URL when the adapter dropped the link', () => {
    const wrapper = mount(GameItem, {
      props: { itemId: 'test-item' },
      global: {
        stubs: { ...defaultStubs, AppTooltip: { template: '<div><slot /></div>' } },
      },
    });
    expect(wrapper.get('a').attributes('href')).toBe('https://tarkov.dev/item/test-item');
    wrapper.unmount();
  });
  it('does not open context menu when no links are available', async () => {
    const wrapper = mount(GameItem, {
      props: {
        src: 'https://assets.tarkov.dev/test-item-icon.webp',
        simpleMode: true,
        isVisible: true,
      },
      global: { stubs: defaultStubs },
    });
    const rootDiv = wrapper.find('.group');
    await rootDiv.trigger('contextmenu');
    await flushPromises();
    expect(openMock).not.toHaveBeenCalled();
  });
  describe('context menu entries', () => {
    const MenuItemStub = defineComponent({
      props: ['icon', 'label'],
      emits: ['click'],
      template: '<button class="menu-item" :data-icon="icon" @click="$emit(\'click\')" />',
    });
    const openMenu = async (props: Record<string, unknown>) => {
      const wrapper = mount(GameItem, {
        props: { simpleMode: true, ...props },
        global: { stubs: { ...defaultStubs, ContextMenuItem: MenuItemStub } },
      });
      await wrapper.find('.group').trigger('contextmenu');
      await flushPromises();
      return wrapper;
    };
    const entries = (wrapper: Awaited<ReturnType<typeof openMenu>>) =>
      wrapper
        .findAll('.menu-item, .border-t')
        .map((entry) => entry.attributes('data-icon') ?? 'divider');
    const WIKI = '/img/logos/wikilogo.webp';
    const DEV = '/img/logos/tarkovdevlogo.webp';
    const COPY = 'i-mdi-content-copy';
    it('separates the task, item link, and copy groups that are present', async () => {
      const links = { wikiLink: 'https://wiki/item', devLink: 'https://tarkov.dev/item/x' };
      const task = { taskWikiLink: 'https://wiki/task' };
      expect(entries(await openMenu({ ...task, ...links, itemName: 'Item' }))).toEqual([
        WIKI,
        'divider',
        WIKI,
        DEV,
        'divider',
        COPY,
      ]);
      expect(entries(await openMenu({ ...links }))).toEqual([WIKI, DEV]);
      expect(entries(await openMenu({ ...task, itemName: 'Item' }))).toEqual([
        WIKI,
        'divider',
        COPY,
      ]);
      expect(entries(await openMenu({ ...task }))).toEqual([WIKI]);
      expect(entries(await openMenu({ itemName: 'Item', itemId: 'item-1' }))).toEqual([
        DEV,
        'divider',
        COPY,
      ]);
    });
    it('opens each link and copies the copy value before closing the menu', async () => {
      const wrapper = await openMenu({
        taskWikiLink: 'https://wiki/task',
        wikiLink: 'https://wiki/item',
        devLink: 'https://tarkov.dev/item/x',
        itemName: 'Item',
        copyValue: 'Copied value',
      });
      for (const item of wrapper.findAll('.menu-item')) await item.trigger('click');
      expect(vi.mocked(openExternalUrl).mock.calls).toEqual([
        ['https://wiki/task'],
        ['https://wiki/item'],
        ['https://tarkov.dev/item/x'],
      ]);
      expect(copyToClipboardMock).toHaveBeenCalledExactlyOnceWith('Copied value');
      wrapper.unmount();
    });
  });
  it('links the wiki from the hover overlay and copies the item name', async () => {
    const wrapper = mount(GameItem, {
      props: { itemId: 'test-item', itemName: 'Test Item', wikiLink: 'https://wiki/item' },
      global: {
        stubs: { ...defaultStubs, AppTooltip: { template: '<div><slot /></div>' } },
      },
    });
    expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual([
      'https://tarkov.dev/item/test-item',
      'https://wiki/item',
    ]);
    await wrapper.get('button').trigger('click');
    expect(copyToClipboardMock).toHaveBeenCalledExactlyOnceWith('Test Item');
    wrapper.unmount();
  });
  it('hides the hover overlay when actions are off or no link resolves', () => {
    const overlay = (props: Record<string, unknown>) =>
      mount(GameItem, { props, global: { stubs: defaultStubs } })
        .find('.bg-black\\/80')
        .exists();
    expect(overlay({ itemId: 'test-item', itemName: 'Test Item' })).toBe(true);
    expect(overlay({ itemId: 'test-item', itemName: 'Test Item', showActions: false })).toBe(false);
    expect(overlay({ itemName: 'Test Item' })).toBe(false);
  });
});
