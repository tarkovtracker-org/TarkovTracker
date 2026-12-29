import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import ContextMenu from '@/components/ui/ContextMenu.vue';
import ContextMenuItem from '@/components/ui/ContextMenuItem.vue';
type MenuApi = { open: (event: MouseEvent) => void; close: () => void };
const setViewport = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width, writable: true });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: height,
    writable: true,
  });
};
const mockMenuRect = (rect: { right: number; bottom: number; width: number; height: number }) => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    if (!this.classList.contains('context-menu')) return original.call(this);
    return { ...rect, left: rect.right - rect.width, top: rect.bottom - rect.height } as DOMRect;
  });
};
const mountMenu = (withItems = true) => {
  const menu = ref<MenuApi | null>(null);
  const clicks: string[] = [];
  const Harness = defineComponent({
    setup: () => () => [
      h('button', {
        id: 'trigger',
        onContextmenu: (event: MouseEvent) => menu.value?.open(event),
      }),
      h(ContextMenu, { ref: menu }, () =>
        withItems
          ? ['One', 'Two', 'Three'].map((label) =>
              h(ContextMenuItem, {
                label,
                disabled: label === 'Two',
                onClick: () => clicks.push(label),
              })
            )
          : [h('p', 'Nothing to pick')]
      ),
    ],
  });
  const wrapper = mount(Harness, { attachTo: document.body, global: { stubs: { UIcon: true } } });
  const trigger = wrapper.get('#trigger').element as HTMLButtonElement;
  const openAt = async (clientX = 100, clientY = 120) => {
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
    });
    trigger.dispatchEvent(event);
    await flushPromises();
    await nextTick();
    return event;
  };
  return { wrapper, trigger, clicks, openAt };
};
const menuElement = () => document.body.querySelector<HTMLElement>('[role="menu"]');
const items = () => Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'));
const press = (target: EventTarget, key: string) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key });
  target.dispatchEvent(event);
  return event;
};
describe('ContextMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    setViewport(1024, 768);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });
  it('opens at the pointer, consumes the event and focuses the first enabled item', async () => {
    const { wrapper, openAt } = mountMenu();
    const event = await openAt(100, 120);
    expect(event.defaultPrevented).toBe(true);
    expect(menuElement()?.style.left).toBe('100px');
    expect(menuElement()?.style.top).toBe('120px');
    expect(document.activeElement).toBe(items()[0]);
    wrapper.unmount();
  });
  it.each([
    [{ x: 1000, y: 700, right: 1200, bottom: 850, width: 200, height: 150 }, '816px', '610px'],
    [{ x: 2, y: 3, right: 202, bottom: 153, width: 200, height: 150 }, '8px', '8px'],
    [{ x: 900, y: 600, right: 2900, bottom: 2600, width: 2000, height: 2000 }, '8px', '8px'],
    [{ x: 500, y: 400, right: 1017, bottom: 761, width: 300, height: 200 }, '716px', '560px'],
    [{ x: 500, y: 400, right: 1016, bottom: 760, width: 300, height: 200 }, '500px', '400px'],
  ])('keeps the menu inside the viewport for %o', async (geometry, left, top) => {
    mockMenuRect(geometry);
    const { wrapper, openAt } = mountMenu();
    await openAt(geometry.x, geometry.y);
    expect(menuElement()?.style.left).toBe(left);
    expect(menuElement()?.style.top).toBe(top);
    wrapper.unmount();
  });
  it('moves focus between enabled items and wraps at both ends', async () => {
    const { wrapper, openAt } = mountMenu();
    await openAt();
    const [one, , three] = items();
    const menu = menuElement()!;
    expect(press(menu, 'ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(three);
    press(menu, 'ArrowDown');
    expect(document.activeElement).toBe(one);
    expect(press(menu, 'ArrowUp').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(three);
    press(menu, 'ArrowUp');
    expect(document.activeElement).toBe(one);
    expect(press(menu, 'End').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(three);
    expect(press(menu, 'Home').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(one);
    wrapper.unmount();
  });
  it('starts from the ends when focus is outside the items', async () => {
    const { wrapper, openAt } = mountMenu();
    await openAt();
    const [one, , three] = items();
    const menu = menuElement()!;
    menu.focus();
    press(menu, 'ArrowDown');
    expect(document.activeElement).toBe(one);
    menu.focus();
    press(menu, 'ArrowUp');
    expect(document.activeElement).toBe(three);
    wrapper.unmount();
  });
  it('ignores other keys inside the menu', async () => {
    const { wrapper, openAt } = mountMenu();
    await openAt();
    const menu = menuElement()!;
    expect(press(menu, 'Tab').defaultPrevented).toBe(false);
    expect(press(menu, 'a').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(items()[0]);
    wrapper.unmount();
  });
  it('focuses the menu itself and ignores navigation when it has no items', async () => {
    const { wrapper, openAt } = mountMenu(false);
    await openAt();
    const menu = menuElement()!;
    expect(document.activeElement).toBe(menu);
    expect(press(menu, 'ArrowDown').defaultPrevented).toBe(false);
    expect(press(menu, 'End').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(menu);
    wrapper.unmount();
  });
  it('closes without taking focus from a clicked input outside the menu', async () => {
    const { wrapper, openAt } = mountMenu();
    const input = document.body.appendChild(document.createElement('input'));
    await openAt();
    input.focus();
    input.click();
    await flushPromises();
    expect(menuElement()).toBeNull();
    expect(document.activeElement).toBe(input);
    wrapper.unmount();
  });
  it('closes on Escape inside the menu without bubbling and refocuses the trigger', async () => {
    const { wrapper, trigger, openAt } = mountMenu();
    const outerListener = vi.fn();
    document.body.addEventListener('keydown', outerListener);
    await openAt();
    const escape = press(menuElement()!, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(outerListener).not.toHaveBeenCalled();
    await nextTick();
    await nextTick();
    expect(menuElement()).toBeNull();
    expect(document.activeElement).toBe(trigger);
    document.body.removeEventListener('keydown', outerListener);
    wrapper.unmount();
  });
  it('closes on a document Escape only while visible', async () => {
    const { wrapper, trigger, openAt } = mountMenu();
    expect(press(document, 'Escape').defaultPrevented).toBe(false);
    await openAt();
    expect(press(document, 'Escape').defaultPrevented).toBe(true);
    await nextTick();
    await nextTick();
    expect(menuElement()).toBeNull();
    expect(document.activeElement).toBe(trigger);
    wrapper.unmount();
  });
});
describe('ContextMenuItem', () => {
  const mountItem = (props: { icon?: string; disabled?: boolean } = {}) =>
    mount(ContextMenuItem, {
      props: { label: 'Copy', ...props },
      global: { stubs: { UIcon: true } },
    });
  it.each([
    '/icons/copy.png',
    'https://cdn.example/icon',
    'httpish-name',
    'copy.webp',
    'copy.png',
    'copy.svg',
    'copy.jpg',
    'copy.jpeg',
  ])('renders %s as a decorative image alongside the label', (icon) => {
    const wrapper = mountItem({ icon });
    expect(wrapper.get('img').attributes()).toMatchObject({ src: icon, alt: '' });
    expect(wrapper.get('[role="menuitem"]').text()).toBe('Copy');
    expect(wrapper.find('u-icon-stub').exists()).toBe(false);
  });
  it.each(['i-mdi-content-copy', 'copy.gif', 'copy.PNG'])('renders %s as an icon', (icon) => {
    const wrapper = mountItem({ icon });
    expect(wrapper.get('u-icon-stub').attributes('name')).toBe(icon);
    expect(wrapper.find('img').exists()).toBe(false);
  });
  it.each([undefined, ''])('renders no icon for %o', (icon) => {
    const wrapper = mountItem({ icon });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('u-icon-stub').exists()).toBe(false);
    expect(wrapper.text()).toBe('Copy');
  });
  it('exposes enabled and disabled menu item states', () => {
    const enabled = mountItem().get('[role="menuitem"]');
    expect(enabled.attributes()).toMatchObject({ 'aria-disabled': 'false', tabindex: '0' });
    expect(enabled.classes()).toContain('cursor-pointer');
    const disabled = mountItem({ disabled: true }).get('[role="menuitem"]');
    expect(disabled.attributes()).toMatchObject({ 'aria-disabled': 'true', tabindex: '-1' });
    expect(disabled.classes()).toEqual(
      expect.arrayContaining(['cursor-not-allowed', 'opacity-60'])
    );
  });
  it('activates on click, Enter keydown and Space keyup', async () => {
    const wrapper = mountItem();
    const item = wrapper.get('[role="menuitem"]');
    await item.trigger('click');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    item.element.dispatchEvent(enter);
    const spaceDown = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    item.element.dispatchEvent(spaceDown);
    expect(wrapper.emitted('click')).toHaveLength(2);
    const spaceUp = new KeyboardEvent('keyup', { key: ' ', cancelable: true });
    item.element.dispatchEvent(spaceUp);
    const otherKey = new KeyboardEvent('keydown', { key: 'a', cancelable: true });
    item.element.dispatchEvent(otherKey);
    expect(wrapper.emitted('click')).toHaveLength(3);
    expect([enter, spaceDown, spaceUp, otherKey].map((event) => event.defaultPrevented)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
  it('ignores activation while disabled', async () => {
    const wrapper = mountItem({ disabled: true });
    const item = wrapper.get('[role="menuitem"]');
    await item.trigger('click');
    const events = [
      new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }),
      new KeyboardEvent('keydown', { key: ' ', cancelable: true }),
      new KeyboardEvent('keyup', { key: ' ', cancelable: true }),
    ];
    events.forEach((event) => item.element.dispatchEvent(event));
    expect(wrapper.emitted('click')).toBeUndefined();
    expect(events.some((event) => event.defaultPrevented)).toBe(false);
  });
});
