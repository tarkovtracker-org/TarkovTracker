// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
vi.mock('@/utils/logger', () => ({ logger }));
type ErrorHandler = (error: unknown, instance: unknown, info: string) => void;
type FakeNuxtApp = { vueApp: { config: { errorHandler?: ErrorHandler } } };
const listeners: Array<[string, EventListenerOrEventListenerObject]> = [];
const installPlugin = async (
  previous?: ErrorHandler,
  runtimeDiagnostics = false
): Promise<FakeNuxtApp> => {
  const nuxtApp = {
    vueApp: { config: { errorHandler: previous } },
    $config: {
      public: {
        runtimeDiagnostics,
        progressDiagnosticSinkUrl: '/api/logs/progress',
        buildCommit: '',
      },
    },
  };
  const plugin = (await import('@/plugins/03.error-monitoring.client')).default;
  await plugin(nuxtApp as unknown as Parameters<typeof plugin>[0]);
  return nuxtApp;
};
const handleVueError = async (instance: unknown) => {
  const nuxtApp = await installPlugin();
  const error = new Error('render failed');
  nuxtApp.vueApp.config.errorHandler?.(error, instance, 'render function');
  return error;
};
describe('error monitoring plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    window.history.replaceState({}, '', '/tasks?view=all');
    const addEventListener = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation(((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions
    ) => {
      listeners.push([type, listener]);
      addEventListener(type, listener, options);
    }) as typeof window.addEventListener);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const [type, listener] of listeners.splice(0)) {
      window.removeEventListener(type, listener);
    }
  });
  it('batches only fixed counts including small saves and flushes pending counts once', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const app = await installPlugin(undefined, true);
    const { reportProgressPayload } = await import('@/utils/progressPayloadDiagnostics');
    const { clientProgressDiagnostic } = await import('@/utils/progressDiagnosticEvent');
    vi.useFakeTimers();
    app.vueApp.config.errorHandler?.(new Error('private'), null, 'private');
    window.dispatchEvent(new ErrorEvent('error', { filename: 'private.js' }));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'private' }));
    reportProgressPayload({}, {}, null);
    reportProgressPayload({}, {}, { message: 'private' });
    expect(fetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init!.body).not.toMatch(/private|tasks/);
    expect(clientProgressDiagnostic(JSON.parse(String(init!.body)))).toEqual({
      event: 'runtime_counts',
      buildCommit: '',
      counts: {
        vue: 1,
        window: 1,
        unhandled_rejection: 1,
        accepted: 1,
        failed: 1,
        superseded: 0,
        payload_too_large: 0,
      },
    });
    reportProgressPayload({}, {}, null);
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(30_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('logs Vue errors before delegating to the previous handler', async () => {
    const previous = vi.fn<ErrorHandler>();
    const nuxtApp = await installPlugin(previous);
    const error = new Error('render failed');
    const instance = { $: { type: { name: 'TaskCard' } } };
    nuxtApp.vueApp.config.errorHandler?.(error, instance, 'render function');
    expect(logger.error).toHaveBeenCalledWith('[VueError]', {
      componentName: 'TaskCard',
      error,
      info: 'render function',
      route: '/tasks',
    });
    expect(previous).toHaveBeenCalledWith(error, instance, 'render function');
    expect(logger.error.mock.invocationCallOrder[0]).toBeLessThan(
      previous.mock.invocationCallOrder[0] ?? 0
    );
  });
  it('handles Vue errors without a previous handler', async () => {
    const error = await handleVueError(null);
    expect(logger.error).toHaveBeenCalledWith('[VueError]', {
      componentName: null,
      error,
      info: 'render function',
      route: '/tasks',
    });
  });
  it.each([
    ['an empty name', { $: { type: { name: '' } } }, ''],
    ['a non-string name', { $: { type: { name: 42 } } }, null],
    ['a type without a name', { $: { type: {} } }, null],
    ['an inherited name', { $: { type: Object.create({ name: 'Base' }) } }, 'Base'],
    [
      'a functional component',
      { $: { type: Object.assign(() => null, { displayName: 'X' }) } },
      null,
    ],
    ['a null type', { $: { type: null } }, null],
    ['a missing internal instance', { $: null }, null],
    ['an instance without internals', {}, null],
    ['no instance', undefined, null],
  ])('reports the component name for %s', async (_label, instance, componentName) => {
    await handleVueError(instance);
    expect(logger.error).toHaveBeenCalledWith(
      '[VueError]',
      expect.objectContaining({ componentName })
    );
  });
  it('registers window error and unhandled rejection listeners', async () => {
    await installPlugin();
    expect(listeners.map(([type]) => type)).toEqual(['error', 'unhandledrejection']);
  });
  it('logs window errors', async () => {
    await installPlugin();
    const error = new Error('script failed');
    window.dispatchEvent(
      new ErrorEvent('error', { error, filename: 'app.js', lineno: 12, message: 'script failed' })
    );
    expect(logger.error).toHaveBeenCalledWith('[WindowError]', {
      error,
      filename: 'app.js',
      line: 12,
      message: 'script failed',
      route: '/tasks',
    });
  });
  it('logs unhandled promise rejections', async () => {
    await installPlugin();
    const reason = new Error('rejected');
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
    expect(logger.error).toHaveBeenCalledWith('[UnhandledRejection]', {
      reason,
      route: '/tasks',
    });
  });
});
