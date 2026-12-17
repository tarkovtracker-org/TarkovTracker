// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
vi.mock('@/utils/logger', () => ({ logger }));
type ErrorHandler = (error: unknown, instance: unknown, info: string) => void;
type FakeNuxtApp = { vueApp: { config: { errorHandler?: ErrorHandler } } };
const listeners: Array<[string, EventListenerOrEventListenerObject]> = [];
const installPlugin = async (previous?: ErrorHandler): Promise<FakeNuxtApp> => {
  const nuxtApp: FakeNuxtApp = { vueApp: { config: { errorHandler: previous } } };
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
    for (const [type, listener] of listeners.splice(0)) {
      window.removeEventListener(type, listener);
    }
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
