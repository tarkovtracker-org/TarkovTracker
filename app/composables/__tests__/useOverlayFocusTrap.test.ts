import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computed, defineComponent, ref } from 'vue';
import { useOverlayFocusTrap } from '@/composables/useOverlayFocusTrap';
const mountedWrappers: ReturnType<typeof mount>[] = [];
const TWO_BUTTONS = `
        <button id="first-button" type="button">First</button>
        <button id="last-button" type="button">Last</button>`;
const mountHarness = (initialOverlayMode = true, content = TWO_BUTTONS) => {
  const Harness = defineComponent({
    setup() {
      const containerRef = ref<HTMLElement | null>(null);
      const overlayMode = ref(initialOverlayMode);
      const isOverlayMode = computed(() => overlayMode.value);
      const { restoreTriggerFocus, trapFocus } = useOverlayFocusTrap({
        containerRef,
        isOverlayMode,
      });
      return {
        containerRef,
        overlayMode,
        restoreTriggerFocus,
        trapFocus,
      };
    },
    template: `
      <aside ref="containerRef" tabindex="-1" @keydown="trapFocus">${content}
      </aside>
    `,
  });
  const wrapper = mount(Harness, {
    attachTo: document.body,
  });
  mountedWrappers.push(wrapper);
  return wrapper;
};
describe('useOverlayFocusTrap', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  afterEach(() => {
    mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    document.body.innerHTML = '';
  });
  it('keeps tab focus inside the overlay container', async () => {
    const triggerButton = document.createElement('button');
    triggerButton.type = 'button';
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    const wrapper = mountHarness();
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    const overlay = wrapper.get('aside').element as HTMLElement;
    const firstButton = wrapper.get('#first-button').element as HTMLButtonElement;
    const lastButton = wrapper.get('#last-button').element as HTMLButtonElement;
    expect(document.activeElement).toBe(overlay);
    lastButton.focus();
    lastButton.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Tab',
      })
    );
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(firstButton);
    firstButton.focus();
    firstButton.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Tab',
        shiftKey: true,
      })
    );
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(lastButton);
  });
  it('restores focus to the trigger element when requested', async () => {
    const triggerButton = document.createElement('button');
    triggerButton.type = 'button';
    triggerButton.textContent = 'Trigger';
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    const wrapper = mountHarness();
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    wrapper.vm.restoreTriggerFocus();
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(triggerButton);
  });
  it('captures the trigger even when mounted in docked mode', async () => {
    const triggerButton = document.createElement('button');
    triggerButton.type = 'button';
    triggerButton.textContent = 'Trigger';
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    const wrapper = mountHarness(false);
    await wrapper.vm.$nextTick();
    wrapper.vm.restoreTriggerFocus();
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(triggerButton);
  });
  it('captures the trigger and focuses the container when overlay mode turns on later', async () => {
    const triggerButton = document.createElement('button');
    triggerButton.type = 'button';
    triggerButton.textContent = 'Trigger';
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    const wrapper = mountHarness(false);
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(triggerButton);
    wrapper.vm.overlayMode = true;
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    const overlay = wrapper.get('aside').element as HTMLElement;
    expect(document.activeElement).toBe(overlay);
    wrapper.vm.restoreTriggerFocus();
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(triggerButton);
  });
  const pressTab = (target: Element, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Tab',
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  const mountFocused = async (initialOverlayMode = true, content = TWO_BUTTONS) => {
    const wrapper = mountHarness(initialOverlayMode, content);
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    return wrapper;
  };
  it('wraps from the focused container to the first or last element', async () => {
    const wrapper = await mountFocused();
    const overlay = wrapper.get('aside').element as HTMLElement;
    expect(document.activeElement).toBe(overlay);
    expect(pressTab(overlay).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(wrapper.get('#first-button').element);
    overlay.focus();
    expect(pressTab(overlay, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(wrapper.get('#last-button').element);
  });
  it.each([
    '<button hidden>Hidden</button>',
    '<div inert><button>Inert</button></div>',
    '<input type="hidden" tabindex="0" />',
    '<div v-show="false"><button>Hidden</button></div>',
    '<button style="visibility: hidden">Hidden</button>',
    '<div style="visibility: collapse"><button>Collapsed</button></div>',
  ])('wraps in both directions past %s at both edges', async (edge) => {
    const wrapper = await mountFocused(true, edge + TWO_BUTTONS + edge);
    const first = wrapper.get('#first-button').element as HTMLElement;
    const last = wrapper.get('#last-button').element as HTMLElement;
    last.focus();
    expect(pressTab(last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(pressTab(first, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });
  it('keeps an explicitly visible control inside a visibility:hidden ancestor in the trap', async () => {
    const wrapper = await mountFocused(
      true,
      '<div style="visibility: hidden"><button id="visible-edge" style="visibility: visible">Edge</button></div>' +
        TWO_BUTTONS
    );
    const visibleEdge = wrapper.get('#visible-edge').element as HTMLElement;
    const last = wrapper.get('#last-button').element as HTMLElement;
    last.focus();
    expect(pressTab(last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(visibleEdge);
    expect(pressTab(visibleEdge, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });
  it('lets Tab move normally away from the trap edges', async () => {
    const wrapper = await mountFocused(
      true,
      '<button id="a">A</button><button id="b">B</button><button id="c">C</button>'
    );
    const [first, middle, last] = ['#a', '#b', '#c'].map(
      (selector) => wrapper.get(selector).element as HTMLElement
    );
    for (const [element, shiftKey] of [
      [middle, false],
      [middle, true],
      [first, false],
      [last, true],
    ] as const) {
      element!.focus();
      expect(pressTab(element!, { shiftKey }).defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(element);
    }
  });
  it('skips disabled and negative tabindex elements when wrapping', async () => {
    const wrapper = await mountFocused(
      true,
      [
        '<button id="disabled-button" disabled>Off</button>',
        '<button id="first">First</button>',
        '<a id="hidden-link" href="#" tabindex="-1">Hidden</a>',
        '<span id="skipped" tabindex="-1">Skipped</span>',
        '<a id="link" href="#">Link</a>',
        '<input id="disabled-input" disabled />',
        '<div id="last" tabindex="0">Last</div>',
        '<textarea id="disabled-text" disabled></textarea>',
      ].join('')
    );
    const first = wrapper.get('#first').element as HTMLElement;
    const last = wrapper.get('#last').element as HTMLElement;
    last.focus();
    expect(pressTab(last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(pressTab(first, { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    const link = wrapper.get('#link').element as HTMLElement;
    link.focus();
    expect(pressTab(link).defaultPrevented).toBe(false);
  });
  it('holds focus on the container when nothing inside is focusable', async () => {
    const wrapper = await mountFocused(true, '<p>Nothing to focus</p>');
    const overlay = wrapper.get('aside').element as HTMLElement;
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const event = new KeyboardEvent('keydown', { cancelable: true, key: 'Tab', shiftKey: true });
    wrapper.vm.trapFocus(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(overlay);
  });
  it('ignores other keys and docked mode', async () => {
    const overlayWrapper = await mountFocused();
    const last = overlayWrapper.get('#last-button').element as HTMLElement;
    last.focus();
    expect(pressTab(last, { key: 'Enter' }).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(last);
    const dockedWrapper = await mountFocused(false);
    const dockedLast = dockedWrapper.get('#last-button').element as HTMLElement;
    dockedLast.focus();
    expect(pressTab(dockedLast).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(dockedLast);
  });
});
