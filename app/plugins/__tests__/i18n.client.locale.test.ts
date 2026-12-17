// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { serializeUserScopedStorage } from '@/utils/userScopedStorage';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
const markI18nReady = vi.hoisted(() => vi.fn());
vi.mock('@/utils/logger', () => ({ logger }));
vi.mock('@/composables/i18nHelpers', () => ({ markI18nReady }));
const mountHooks: Array<{ name: string; callback: () => Promise<void> }> = [];
const hook = (name: string, callback: () => Promise<void>) => {
  mountHooks.push({ name, callback });
};
const initialize = async (nuxtApp: Record<string, unknown>) => {
  const plugin = (await import('@/plugins/i18n.client')).default;
  await plugin.setup?.({ hook, ...nuxtApp } as unknown as Parameters<
    NonNullable<typeof plugin.setup>
  >[0]);
  for (const { callback } of mountHooks.splice(0)) await callback();
};
const SET_FAILED = '[i18n] Failed to set locale on i18n instance; skipping locale init.';
describe('i18n-ready plugin locale targets', () => {
  beforeEach(() => {
    vi.resetModules();
    mountHooks.length = 0;
    localStorage.clear();
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'de-DE' });
  });
  afterEach(() => {
    localStorage.clear();
  });
  it('marks i18n ready and skips locale init without an i18n instance', async () => {
    const plugin = (await import('@/plugins/i18n.client')).default;
    await plugin.setup?.({ hook } as unknown as Parameters<NonNullable<typeof plugin.setup>>[0]);
    expect(logger.warn).toHaveBeenCalledWith(
      '[i18n] Missing i18n instance on nuxtApp; skipping locale init.'
    );
    expect(markI18nReady).toHaveBeenCalledTimes(1);
    expect(mountHooks).toEqual([]);
  });
  it('marks i18n ready before the locale loads after mount', async () => {
    const setLocale = vi.fn();
    const plugin = (await import('@/plugins/i18n.client')).default;
    await plugin.setup?.({ hook, $i18n: { global: { setLocale } } } as unknown as Parameters<
      NonNullable<typeof plugin.setup>
    >[0]);
    expect(markI18nReady).toHaveBeenCalledTimes(1);
    expect(mountHooks.map(({ name }) => name)).toEqual(['app:mounted']);
    expect(setLocale).not.toHaveBeenCalled();
  });
  it('calls setLocale on a composer without a global wrapper', async () => {
    const composer = { setLocale: vi.fn(async function (this: unknown) {}) };
    await initialize({ $i18n: composer });
    expect(composer.setLocale).toHaveBeenCalledWith('de');
    expect(composer.setLocale.mock.contexts[0]).toBe(composer);
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('assigns a string locale when setLocale is missing', async () => {
    const global = { locale: 'en' };
    await initialize({ $i18n: { global } });
    expect(global.locale).toBe('de');
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('assigns a ref locale when setLocale is missing', async () => {
    const global = { locale: { value: 'en' } };
    await initialize({ $i18n: { global } });
    expect(global.locale.value).toBe('de');
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('prefers setLocale over a locale field', async () => {
    const global = { locale: 'en', setLocale: vi.fn() };
    await initialize({ $i18n: { global } });
    expect(global.setLocale).toHaveBeenCalledWith('de');
    expect(global.locale).toBe('en');
  });
  it.each([
    ['no locale field', {}],
    ['a null locale', { locale: null }],
    ['a numeric locale', { locale: 5 }],
    ['an object locale without value', { locale: { current: 'en' } }],
    ['a non-function setLocale', { setLocale: 'nope' }],
  ])('warns when the locale cannot be set on %s', async (_label, global) => {
    await initialize({ $i18n: { global } });
    expect(logger.warn).toHaveBeenCalledWith(SET_FAILED);
  });
  it('warns when setLocale rejects', async () => {
    const error = new Error('load failed');
    await initialize({ $i18n: { global: { setLocale: vi.fn().mockRejectedValue(error) } } });
    expect(logger.warn).toHaveBeenCalledWith(
      '[i18n] Failed to initialize locale on i18n instance:',
      error
    );
  });
  it('falls back to the browser locale when stored preferences cannot be read', async () => {
    const error = new Error('denied');
    const storage = {
      getItem: vi.fn(() => {
        throw error;
      }),
    };
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    // happy-dom's Storage ignores prototype and instance spies, so install a throwing fake.
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
    const setLocale = vi.fn();
    try {
      await initialize({ $i18n: { global: { setLocale } } });
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
    }
    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEYS.preferences);
    expect(logger.warn).toHaveBeenCalledWith(
      '[i18n] Failed to read locale from localStorage:',
      error
    );
    expect(setLocale).toHaveBeenCalledWith('de');
  });
  it('uses the browser locale without stored preferences or a Supabase context', async () => {
    const setLocale = vi.fn();
    await initialize({ $i18n: { global: { setLocale } } });
    expect(setLocale).toHaveBeenCalledWith('de');
  });
  it('applies an anonymous stored locale without a Supabase context', async () => {
    localStorage.setItem(
      STORAGE_KEYS.preferences,
      serializeUserScopedStorage({ localeOverride: 'fr' }, null)
    );
    const setLocale = vi.fn();
    await initialize({ $i18n: { global: { setLocale } } });
    expect(setLocale).toHaveBeenCalledWith('fr');
  });
  it.each([
    ['a non-string override', { localeOverride: 42 }],
    ['unparseable preferences', null],
  ])('ignores %s', async (_label, state) => {
    localStorage.setItem(
      STORAGE_KEYS.preferences,
      state === null ? '{not json' : serializeUserScopedStorage(state, null)
    );
    const setLocale = vi.fn();
    await initialize({ $i18n: { global: { setLocale } }, $supabase: { user: { id: null } } });
    expect(setLocale).toHaveBeenCalledWith('de');
  });
  it('ignores a stored locale owned by another user', async () => {
    localStorage.setItem(
      STORAGE_KEYS.preferences,
      serializeUserScopedStorage({ localeOverride: 'fr' }, 'user-1')
    );
    const setLocale = vi.fn();
    await initialize({ $i18n: { global: { setLocale } }, $supabase: { user: { id: 'user-2' } } });
    expect(setLocale).toHaveBeenCalledWith('de');
  });
});
