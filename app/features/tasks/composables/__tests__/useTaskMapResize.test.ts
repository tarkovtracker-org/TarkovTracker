import { afterEach, describe, expect, it } from 'vitest';
import { effectScope, ref } from 'vue';
import { useTaskMapResize } from '@/features/tasks/composables/useTaskMapResize';
const sizeWindow = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
};
const heights = (width: number, height: number) => {
  sizeWindow(width, height);
  const scope = effectScope();
  const { mapHeight, mapHeightMax } = scope.run(() => useTaskMapResize(ref(true)))!;
  const result = { auto: mapHeight.value, max: mapHeightMax.value };
  scope.stop();
  return result;
};
describe('useTaskMapResize', () => {
  afterEach(() => localStorage.clear());
  it('fills most of a desktop window and can grow past it', () => {
    expect(heights(1440, 1000)).toEqual({ auto: 800, max: 1250 });
  });
  it('always leaves part of a phone screen to scroll the page with', () => {
    expect(heights(390, 800)).toEqual({ auto: 560, max: 720 });
  });
});
