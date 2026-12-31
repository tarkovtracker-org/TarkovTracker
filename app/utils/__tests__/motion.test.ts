import { afterEach, describe, expect, it, vi } from 'vitest';
import { preferredScrollBehavior } from '@/utils/motion';
const mockReducedMotion = (matches: boolean) =>
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches }));
describe('preferredScrollBehavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('scrolls smoothly by default', () => {
    mockReducedMotion(false);
    expect(preferredScrollBehavior()).toBe('smooth');
  });
  it('jumps when the visitor asks for reduced motion', () => {
    mockReducedMotion(true);
    expect(preferredScrollBehavior()).toBe('auto');
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });
});
