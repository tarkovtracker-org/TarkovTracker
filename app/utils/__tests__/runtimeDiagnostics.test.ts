// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countRuntimeSignal, installRuntimeDiagnostics } from '@/utils/runtimeDiagnostics';
const config = {
  runtimeDiagnostics: true,
  progressDiagnosticSinkUrl: '/api/logs/progress',
  buildCommit: 'private',
};
describe('runtime diagnostics', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it.each([
    { runtimeDiagnostics: false },
    { runtimeDiagnostics: 'true' },
    { progressDiagnosticSinkUrl: 'https://example.org' },
  ])('requires explicit opt-in and a private sink: %o', (override) => {
    expect(installRuntimeDiagnostics({ ...config, ...override })).toBeUndefined();
  });
  it('bounds counts and batches even when transport throws', () => {
    const send = vi.fn(() => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', send);
    const dispose = installRuntimeDiagnostics(config);
    try {
      for (let i = 0; i < 1001; i++) countRuntimeSignal('window');
      for (let i = 0; i < 31; i++) {
        countRuntimeSignal('vue');
        window.dispatchEvent(new Event('pagehide'));
      }
      expect(send).toHaveBeenCalledTimes(30);
      expect(send).toHaveBeenNthCalledWith(
        1,
        '/api/logs/progress',
        expect.objectContaining({ body: expect.stringContaining('"window":1000') })
      );
    } finally {
      dispose?.();
    }
  });
  it('discards pending and future signals after disposal', () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
    const dispose = installRuntimeDiagnostics(config);
    countRuntimeSignal('window');
    dispose?.();
    countRuntimeSignal('vue');
    window.dispatchEvent(new Event('pagehide'));
    vi.runAllTimers();
    expect(fetch).not.toHaveBeenCalled();
  });
});
