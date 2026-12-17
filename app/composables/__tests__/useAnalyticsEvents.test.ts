import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnalyticsEvents } from '@/composables/useAnalyticsEvents';
describe('useAnalyticsEvents', () => {
  beforeEach(() => {
    delete window.gtag;
    delete window.clarity;
    delete window.__ttGoogleAnalyticsReady;
    delete window.__ttMicrosoftClarityReady;
  });
  it('does not emit events before any analytics destination is ready', () => {
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('task_complete', { task_id: 'task-1' });
    expect(window.gtag).toBeUndefined();
    expect(window.clarity).toBeUndefined();
  });
  it('emits to queueing stubs before readiness flags flip', () => {
    window.gtag = vi.fn() as NonNullable<Window['gtag']>;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('login_start', { method: 'discord' });
    expect(window.gtag).toHaveBeenCalledWith('event', 'login_start', {
      method: 'discord',
    });
  });
  it('does not emit to existing stubs after consent explicitly disables both providers', () => {
    window.gtag = vi.fn() as NonNullable<Window['gtag']>;
    window.clarity = vi.fn() as unknown as NonNullable<Window['clarity']>;
    window.__ttGoogleAnalyticsReady = false;
    window.__ttMicrosoftClarityReady = false;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('task_complete', { task_id: 'task-1' });
    expect(window.gtag).not.toHaveBeenCalled();
    expect(window.clarity).not.toHaveBeenCalled();
  });
  it('emits only to Google Analytics when only GA is ready', () => {
    window.gtag = vi.fn() as NonNullable<Window['gtag']>;
    window.__ttGoogleAnalyticsReady = true;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('task_complete', { task_id: 'task-1', skipped: undefined });
    expect(window.gtag).toHaveBeenCalledWith('event', 'task_complete', {
      task_id: 'task-1',
    });
    expect(window.clarity).toBeUndefined();
  });
  it('emits to both providers when both are ready', () => {
    window.gtag = vi.fn() as NonNullable<Window['gtag']>;
    window.clarity = vi.fn() as unknown as NonNullable<Window['clarity']>;
    window.__ttGoogleAnalyticsReady = true;
    window.__ttMicrosoftClarityReady = true;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('task_complete', { task_id: 'task-1' });
    expect(window.gtag).toHaveBeenCalledWith('event', 'task_complete', {
      task_id: 'task-1',
    });
    expect(window.clarity).toHaveBeenCalledWith('event', 'task_complete');
  });
});
describe('useAnalyticsEvents destination readiness', () => {
  type Flag = boolean | string | undefined;
  beforeEach(() => {
    delete window.gtag;
    delete window.clarity;
    delete window.__ttGoogleAnalyticsReady;
    delete window.__ttMicrosoftClarityReady;
  });
  const setFlag = (key: '__ttGoogleAnalyticsReady' | '__ttMicrosoftClarityReady', flag: Flag) => {
    if (flag !== undefined) window[key] = flag as boolean;
  };
  // A destination is ready when its flag is true, or when no boolean flag is set and its
  // queueing stub exists.
  const readiness: Array<[Flag, boolean, boolean]> = [
    [undefined, true, true],
    [undefined, false, false],
    [true, true, true],
    [true, false, true],
    [false, true, false],
    [false, false, false],
    ['true', true, true],
    ['true', false, false],
  ];
  it.each(readiness)(
    'Google Analytics with flag %j and stub %j sends: %j',
    (flag, hasStub, sends) => {
      const gtag = vi.fn();
      if (hasStub) window.gtag = gtag;
      setFlag('__ttGoogleAnalyticsReady', flag);
      const { trackEvent } = useAnalyticsEvents();
      expect(() => trackEvent('task_complete', { task_id: 'task-1' })).not.toThrow();
      expect(gtag).toHaveBeenCalledTimes(sends && hasStub ? 1 : 0);
    }
  );
  it.each(readiness)('Clarity with flag %j and stub %j sends: %j', (flag, hasStub, sends) => {
    const clarity = vi.fn();
    if (hasStub) window.clarity = clarity as unknown as NonNullable<Window['clarity']>;
    setFlag('__ttMicrosoftClarityReady', flag);
    const { trackEvent } = useAnalyticsEvents();
    expect(() => trackEvent('task_complete', { task_id: 'task-1' })).not.toThrow();
    expect(clarity).toHaveBeenCalledTimes(sends && hasStub ? 1 : 0);
  });
  it('decides each destination independently', () => {
    const gtag = vi.fn();
    const clarity = vi.fn();
    window.gtag = gtag;
    window.clarity = clarity as unknown as NonNullable<Window['clarity']>;
    window.__ttGoogleAnalyticsReady = false;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('login_start');
    expect(gtag).not.toHaveBeenCalled();
    expect(clarity).toHaveBeenCalledWith('event', 'login_start');
  });
  it('sends only non-null params to Google Analytics and only the name to Clarity', () => {
    const gtag = vi.fn();
    const clarity = vi.fn();
    window.gtag = gtag;
    window.clarity = clarity as unknown as NonNullable<Window['clarity']>;
    const { trackEvent } = useAnalyticsEvents();
    trackEvent('task_complete', {
      count: 0,
      empty: '',
      flag: false,
      gone: null,
      skipped: undefined,
    });
    trackEvent('login_start');
    expect(gtag.mock.calls).toEqual([
      ['event', 'task_complete', { count: 0, empty: '', flag: false }],
      ['event', 'login_start', {}],
    ]);
    expect(clarity.mock.calls).toEqual([
      ['event', 'task_complete'],
      ['event', 'login_start'],
    ]);
  });
  it('sends Google Analytics before Clarity', () => {
    const gtag = vi.fn();
    const clarity = vi.fn();
    window.gtag = gtag;
    window.clarity = clarity as unknown as NonNullable<Window['clarity']>;
    useAnalyticsEvents().trackEvent('task_complete');
    expect(gtag.mock.invocationCallOrder[0]).toBeLessThan(clarity.mock.invocationCallOrder[0] ?? 0);
  });
});
