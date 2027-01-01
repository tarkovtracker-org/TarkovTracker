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
    expect(tarkovTime.value).toBe('12:00:00 / 00:00:00');
  });
  it('updates time automatically after interval', async () => {
    const mockDate = new Date('2024-01-01T12:00:00Z');
    vi.setSystemTime(mockDate);
    const { tarkovTime } = useTarkovTime();
    vi.advanceTimersByTime(4000);
    expect(tarkovTime.value).toBe('12:00:28 / 00:00:28');
  });
  it('wraps the two UTC-based readings across midnight', () => {
    vi.setSystemTime(new Date('2024-01-01T03:25:42Z'));
    const { tarkovTime } = useTarkovTime();
    expect(tarkovTime.value).toBe('23:59:54 / 11:59:54');
    vi.advanceTimersByTime(1000);
    expect(tarkovTime.value).toBe('00:00:01 / 12:00:01');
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
    expect(initial).toBe('12:00:00 / 00:00:00');
    expect(tarkovTime.value).toBe(initial);
    await setVisibility('visible');
    // One real minute is seven raid minutes, shown before any new tick.
    expect(tarkovTime.value).toBe('12:07:00 / 00:07:00');
    vi.advanceTimersByTime(1000);
    expect(tarkovTime.value).toBe('12:07:07 / 00:07:07');
    scope.stop();
    vi.restoreAllMocks();
  });
});
