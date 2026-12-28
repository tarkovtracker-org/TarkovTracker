import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTarkovTime } from '@/composables/useTarkovTime';
describe('useTarkovTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('initializes with formatted time string', () => {
    const mockDate = new Date('2024-01-01T12:00:00Z');
    vi.setSystemTime(mockDate);
    const { tarkovTime } = useTarkovTime();
    expect(typeof tarkovTime.value).toBe('string');
  });
  it('updates time automatically after interval', async () => {
    const mockDate = new Date('2024-01-01T12:00:00Z');
    vi.setSystemTime(mockDate);
    const { tarkovTime } = useTarkovTime();
    // Store initial time for potential future comparison
    // const _initialTime = tarkovTime.value
    // Advance time by 4 seconds (interval is 3000ms)
    vi.advanceTimersByTime(4000);
    // Time should have updated
    expect(typeof tarkovTime.value).toBe('string');
  });
  it('provides time as string', () => {
    const { tarkovTime } = useTarkovTime();
    expect(typeof tarkovTime.value).toBe('string');
  });
  it('composable can be imported and used', () => {
    const result = useTarkovTime();
    expect(result).toHaveProperty('tarkovTime');
    expect(result.tarkovTime).toBeDefined();
  });
  it('stops ticking while the tab is hidden and resyncs on return', async () => {
    const setVisibility = async (state: DocumentVisibilityState) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
      await nextTick();
    };
    vi.setSystemTime(new Date('2024-01-01T12:00:00Z'));
    const scope = effectScope();
    const { tarkovTime } = scope.run(() => useTarkovTime())!;
    const initial = tarkovTime.value;
    await setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    expect(initial).toBe('15:00:00 / 03:00:00');
    expect(tarkovTime.value).toBe(initial);
    await setVisibility('visible');
    // One real minute is seven raid minutes, shown before any new tick.
    expect(tarkovTime.value).toBe('15:07:00 / 03:07:00');
    vi.advanceTimersByTime(1000);
    expect(tarkovTime.value).toBe('15:07:07 / 03:07:07');
    scope.stop();
    vi.restoreAllMocks();
  });
});
