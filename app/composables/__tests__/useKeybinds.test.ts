import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
const createPreferencesStore = (omnibar: string, undo: string) => ({
  getKeybindOmnibar: omnibar,
  getKeybindUndo: undo,
});
const setup = async (omnibar: string, undo: string, idle = Promise.resolve()) => {
  const preferencesStore = createPreferencesStore(omnibar, undo);
  const undoLastAction = vi.fn();
  vi.resetModules();
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  vi.doMock('@/stores/useActionHistoryStore', () => ({
    useActionHistoryStore: () => ({ undoLastAction }),
  }));
  vi.doMock('@/utils/idleScheduler', () => ({
    queueIdleTask: (task: () => void) => idle.then(task),
  }));
  const { useKeybinds } = await import('@/composables/useKeybinds');
  const Component = defineComponent({
    setup() {
      useKeybinds();
      return () => h('div');
    },
  });
  const wrapper = mount(Component, { attachTo: document.body });
  await flushPromises();
  return { undoLastAction, wrapper };
};
describe('useKeybinds', () => {
  let toggleSpy: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    toggleSpy = vi.fn();
    window.addEventListener('focus-app-search', toggleSpy as EventListener);
  });
  afterEach(() => {
    window.removeEventListener('focus-app-search', toggleSpy as EventListener);
    vi.restoreAllMocks();
  });
  const press = (init: Partial<KeyboardEvent>, target: EventTarget = window) => {
    const event = new KeyboardEvent('keydown', {
      key: 'a',
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  it('does not undo on a conflicting default Command K alias', async () => {
    const { wrapper, undoLastAction } = await setup('ctrl+k', 'meta+k');
    try {
      press({ key: 'k', metaKey: true });
      expect(undoLastAction).not.toHaveBeenCalled();
      expect(toggleSpy).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });
  it('leaves slash with a focused select', async () => {
    const { wrapper } = await setup('ctrl+k', 'ctrl+z');
    const select = document.createElement('select');
    document.body.append(select);
    try {
      select.focus();
      press({ key: '/' });
      expect(toggleSpy).not.toHaveBeenCalled();
    } finally {
      select.remove();
      wrapper.unmount();
    }
  });
  it('accepts Command K with the default search binding', async () => {
    const { wrapper } = await setup('ctrl+k', 'ctrl+z');
    press({ key: 'k', metaKey: true });
    expect(toggleSpy).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('fires neither action when undo and omnibar share the same binding', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+q', 'ctrl+q');
    press({ key: 'q', ctrlKey: true });
    expect(undoLastAction).not.toHaveBeenCalled();
    expect(toggleSpy).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('fires the matching action when bindings are distinct', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+q', 'ctrl+z');
    press({ key: 'z', ctrlKey: true });
    expect(undoLastAction).toHaveBeenCalledTimes(1);
    expect(toggleSpy).not.toHaveBeenCalled();
    press({ key: 'q', ctrlKey: true });
    expect(toggleSpy).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('prevents the default action of handled shortcuts only', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+k', 'ctrl+z');
    expect(press({ key: 'z', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(press({ key: 'x', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(undoLastAction).toHaveBeenCalledTimes(1);
    expect(toggleSpy).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('opens search with slash unless Ctrl, Alt or Meta is held', async () => {
    const { wrapper } = await setup('ctrl+k', 'ctrl+z');
    expect(press({ key: '/' }).defaultPrevented).toBe(true);
    expect(press({ key: '/', shiftKey: true }).defaultPrevented).toBe(true);
    expect(toggleSpy).toHaveBeenCalledTimes(2);
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
      expect(press({ key: '/', [modifier]: true }).defaultPrevented).toBe(false);
    }
    expect(toggleSpy).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('ignores shortcuts aimed at editable targets', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+k', 'ctrl+z');
    const input = document.createElement('input');
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.tabIndex = 0;
    document.body.append(input, editor);
    try {
      expect(press({ key: 'z', ctrlKey: true }, input).defaultPrevented).toBe(false);
      editor.focus();
      expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(false);
      expect(undoLastAction).not.toHaveBeenCalled();
      expect(toggleSpy).not.toHaveBeenCalled();
    } finally {
      input.remove();
      editor.remove();
      wrapper.unmount();
    }
  });
  it('falls back to the default bindings when preferences are empty', async () => {
    const { undoLastAction, wrapper } = await setup('', '');
    press({ key: 'z', ctrlKey: true });
    press({ key: 'k', ctrlKey: true });
    press({ key: 'k', metaKey: true });
    expect(undoLastAction).toHaveBeenCalledTimes(1);
    expect(toggleSpy).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('still searches with a binding that only conflicts through the Command K alias', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+k', 'meta+k');
    expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(toggleSpy).toHaveBeenCalledOnce();
    expect(undoLastAction).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('warns about an ambiguous shortcut without preventing it', async () => {
    const { wrapper } = await setup('ctrl+q', 'ctrl+q');
    const { logger } = await import('@/utils/logger');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    expect(press({ key: 'q', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[useKeybinds] Ignoring ambiguous shortcut bound to multiple actions:',
      'ctrl+q'
    );
    wrapper.unmount();
  });
  it('stops listening once unmounted', async () => {
    const { undoLastAction, wrapper } = await setup('ctrl+k', 'ctrl+z');
    wrapper.unmount();
    press({ key: 'z', ctrlKey: true });
    press({ key: '/' });
    expect(undoLastAction).not.toHaveBeenCalled();
    expect(toggleSpy).not.toHaveBeenCalled();
  });
  it('ignores delayed shortcut registration after unmount and remount', async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    const previous = await setup('ctrl+k', 'ctrl+z', promise);
    previous.wrapper.unmount();
    const current = await setup('ctrl+k', 'ctrl+z');
    try {
      resolve(undefined);
      await flushPromises();
      press({ key: 'z', ctrlKey: true });
      press({ key: '/' });
      expect(previous.undoLastAction).not.toHaveBeenCalled();
      expect(current.undoLastAction).toHaveBeenCalledOnce();
      expect(toggleSpy).toHaveBeenCalledOnce();
    } finally {
      current.wrapper.unmount();
    }
  });
});
