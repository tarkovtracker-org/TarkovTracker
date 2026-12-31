import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useMapResize } from '@/composables/useMapResize';
const setWindowHeight = (height: number) => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
};
const setup = (options?: Parameters<typeof useMapResize>[0]) => {
  const scope = effectScope();
  const result = scope.run(() => useMapResize(options))!;
  return { scope, ...result };
};
const press = (key: string) => new KeyboardEvent('keydown', { key, cancelable: true });
describe('useMapResize', () => {
  beforeEach(() => {
    localStorage.clear();
    setWindowHeight(1000);
  });
  afterEach(() => {
    localStorage.clear();
  });
  it('follows the window height until the user resizes', async () => {
    const { scope, mapHeight, isAutoHeight } = setup();
    expect(isAutoHeight.value).toBe(true);
    expect(mapHeight.value).toBe(750);
    setWindowHeight(800);
    await nextTick();
    expect(mapHeight.value).toBe(600);
    expect(localStorage.getItem('tasks_map_height_choice')).toBeNull();
    scope.stop();
  });
  it('drops the legacy stored default once and keeps other legacy choices', () => {
    localStorage.setItem('tasks_map_height', '520');
    const untouched = setup();
    expect(untouched.isAutoHeight.value).toBe(true);
    expect(untouched.mapHeight.value).toBe(750);
    expect(localStorage.getItem('tasks_map_height')).toBeNull();
    untouched.scope.stop();
    localStorage.setItem('tasks_map_height', '600');
    const chosen = setup();
    expect(chosen.isAutoHeight.value).toBe(false);
    expect(chosen.mapHeight.value).toBe(600);
    expect(localStorage.getItem('tasks_map_height')).toBeNull();
    expect(localStorage.getItem('tasks_map_height_choice')).toBe('600');
    chosen.scope.stop();
  });
  it('remembers a chosen height of exactly the old default', async () => {
    const first = setup();
    first.mapHeight.value = 520;
    await nextTick();
    first.scope.stop();
    const second = setup();
    expect(second.isAutoHeight.value).toBe(false);
    expect(second.mapHeight.value).toBe(520);
    second.scope.stop();
  });
  it('resets to the automatic size from code and with the Enter key', async () => {
    const { scope, mapHeight, isAutoHeight, resetHeight, onResizeKeydown } = setup();
    mapHeight.value = 700;
    await nextTick();
    expect(localStorage.getItem('tasks_map_height_choice')).toBe('700');
    resetHeight();
    await nextTick();
    expect(isAutoHeight.value).toBe(true);
    expect(mapHeight.value).toBe(750);
    const arrow = press('ArrowDown');
    onResizeKeydown(arrow);
    expect(arrow.defaultPrevented).toBe(true);
    expect(mapHeight.value).toBe(774);
    const enter = press('Enter');
    onResizeKeydown(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(isAutoHeight.value).toBe(true);
    const other = press('a');
    onResizeKeydown(other);
    expect(other.defaultPrevented).toBe(false);
    scope.stop();
  });
  it('keeps the automatic height for a click on the handle and saves a real drag', async () => {
    const { scope, mapHeight, isAutoHeight, resizeHandleRef, startResize } = setup();
    const handle = document.createElement('div');
    Object.assign(handle, { setPointerCapture: () => {}, hasPointerCapture: () => false });
    resizeHandleRef.value = handle;
    const pointer = (type: string, clientY: number) =>
      Object.assign(new Event(type, { cancelable: true }), { clientY, pointerId: 1, button: 0 });
    startResize(pointer('pointerdown', 500) as PointerEvent);
    window.dispatchEvent(pointer('pointermove', 502));
    window.dispatchEvent(pointer('pointerup', 502));
    await nextTick();
    expect(isAutoHeight.value).toBe(true);
    expect(localStorage.getItem('tasks_map_height_choice')).toBeNull();
    startResize(pointer('pointerdown', 500) as PointerEvent);
    window.dispatchEvent(pointer('pointermove', 540));
    window.dispatchEvent(pointer('pointerup', 540));
    await nextTick();
    expect(isAutoHeight.value).toBe(false);
    expect(mapHeight.value).toBe(790);
    scope.stop();
  });
  it('uses a fixed default height when one is given', () => {
    localStorage.setItem('tasks_graph_height', '620');
    const { scope, mapHeight, isAutoHeight } = setup({
      defaultHeight: 620,
      storageKey: 'tasks_graph_height',
    });
    expect(isAutoHeight.value).toBe(true);
    expect(mapHeight.value).toBe(620);
    scope.stop();
  });
  it('clamps chosen heights to the window-based maximum', () => {
    const { scope, mapHeight, mapHeightMax } = setup();
    mapHeight.value = 5000;
    expect(mapHeight.value).toBe(mapHeightMax.value);
    expect(mapHeightMax.value).toBe(850);
    mapHeight.value = 10;
    expect(mapHeight.value).toBe(320);
    scope.stop();
  });
  describe('with a panel that can be hidden', () => {
    const drag = (type: string, clientY: number) =>
      window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientY }));
    const setupHideable = () => {
      const expanded = ref(true);
      const resize = setup({ expanded, minHeight: 240 });
      const handle = document.createElement('div');
      handle.setPointerCapture = () => {};
      resize.resizeHandleRef.value = handle;
      const grab = (clientY: number) =>
        resize.startResize(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientY }));
      return { expanded, grab, ...resize };
    };
    it('hides when dragged well below the minimum and keeps the height from before', () => {
      const { scope, expanded, grab, mapHeight, isCollapsed } = setupHideable();
      mapHeight.value = 600;
      grab(600);
      drag('pointermove', 200);
      expect(expanded.value).toBe(true);
      expect(mapHeight.value).toBe(240);
      drag('pointermove', 40);
      expect(isCollapsed.value).toBe(true);
      drag('pointerup', 40);
      expect(isCollapsed.value).toBe(true);
      expect(mapHeight.value).toBe(600);
      scope.stop();
    });
    it('reopens with a click, a drag down or the keyboard', () => {
      const { scope, expanded, grab, mapHeight, onResizeKeydown } = setupHideable();
      expanded.value = false;
      grab(0);
      drag('pointerup', 0);
      expect(expanded.value).toBe(true);
      expect(mapHeight.value).toBe(750);
      onResizeKeydown(press('Home'));
      expect(expanded.value).toBe(false);
      grab(0);
      drag('pointermove', 400);
      drag('pointerup', 400);
      expect(expanded.value).toBe(true);
      expect(mapHeight.value).toBe(400);
      mapHeight.value = 240;
      onResizeKeydown(press('ArrowUp'));
      expect(expanded.value).toBe(false);
      onResizeKeydown(press('ArrowDown'));
      expect(expanded.value).toBe(true);
      expect(mapHeight.value).toBe(240);
      scope.stop();
    });
    it('keeps the last height when shrinking an already hidden panel', () => {
      const { scope, expanded, mapHeight, onResizeKeydown } = setupHideable();
      mapHeight.value = 600;
      onResizeKeydown(press('Home'));
      onResizeKeydown(press('ArrowUp'));
      onResizeKeydown(press('ArrowDown'));
      expect(expanded.value).toBe(true);
      expect(mapHeight.value).toBe(600);
      scope.stop();
    });
    it('stays hidden when the browser cancels the press', () => {
      const { scope, expanded, grab } = setupHideable();
      expanded.value = false;
      grab(0);
      drag('pointercancel', 0);
      expect(expanded.value).toBe(false);
      scope.stop();
    });
  });
});
