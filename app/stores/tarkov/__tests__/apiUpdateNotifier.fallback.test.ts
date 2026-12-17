// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  maybeNotifyApiUpdate,
  resetApiUpdateState,
  translateFallbackToastCopy,
} from '@/stores/tarkov/apiUpdateNotifier';
import { logger } from '@/utils/logger';
import type { useToastI18n } from '@/composables/useToastI18n';
import type { UserProgressData } from '@/stores/progressState';
import type { useMetadataStore } from '@/stores/useMetadata';
const { nuxtApp } = vi.hoisted(() => ({
  nuxtApp: { resolve: (): unknown => ({ $i18n: undefined }) },
}));
mockNuxtImport('useNuxtApp', () => () => nuxtApp.resolve());
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const metadataStore = { getTaskById: () => undefined } as unknown as ReturnType<
  typeof useMetadataStore
>;
const notify = (lastApiUpdate: UserProgressData['lastApiUpdate']) => {
  const showApiUpdated = vi.fn();
  maybeNotifyApiUpdate('pvp', { lastApiUpdate } as UserProgressData, metadataStore, 1_000, {
    showApiUpdated,
  } as unknown as ReturnType<typeof useToastI18n>);
  return showApiUpdated.mock.calls[0]?.[0];
};
describe('maybeNotifyApiUpdate without Nuxt i18n', () => {
  beforeEach(() => {
    resetApiUpdateState();
    nuxtApp.resolve = () => ({ $i18n: undefined });
  });
  it('formats labels, states and the remaining count from the English fallback copy', () => {
    expect(
      notify({
        at: 1_000,
        id: 'capped',
        source: 'api',
        taskCount: 30,
        tasks: [
          { id: 'task-a', state: 'active' },
          { id: 'task-b', state: 'completed' },
          { id: 'task-c', state: 'failed' },
          { id: 'task-d', state: 'uncompleted' },
        ],
      })
    ).toBe('Tasks updated: task-a -> active, task-b -> completed, task-c -> failed, +27 more.');
  });
  it('falls back to English copy and warns when the Nuxt app cannot be resolved', () => {
    const failure = new Error('no app');
    nuxtApp.resolve = () => {
      throw failure;
    };
    expect(
      notify({ at: 1_000, id: 'single', source: 'api', tasks: [{ id: 'a', state: 'uncompleted' }] })
    ).toBe('Task updated: a -> uncompleted.');
    expect(logger.warn).toHaveBeenCalledWith(
      '[TarkovStore] Could not resolve i18n translator for API update toast:',
      failure
    );
  });
  it('uses the fallback description when the update lists no tasks', () => {
    nuxtApp.resolve = () => ({ $i18n: { t: 'not a function' } });
    expect(notify({ at: 1_000, id: 'empty', source: 'api' })).toBe(
      'Your progress was updated via API.'
    );
  });
});
describe('translateFallbackToastCopy', () => {
  it('formats the remaining count only when it is a number', () => {
    expect(translateFallbackToastCopy('toast.api_updated.more', { count: 4 })).toBe(', +4 more');
    expect(translateFallbackToastCopy('toast.api_updated.more', { count: '4' })).toBe(
      'toast.api_updated.more'
    );
    expect(translateFallbackToastCopy('toast.api_updated.more')).toBe('toast.api_updated.more');
  });
  it('returns known copy regardless of params and unknown keys unchanged', () => {
    expect(translateFallbackToastCopy('toast.api_updated.label.single', { count: 1 })).toBe(
      'Task updated'
    );
    expect(translateFallbackToastCopy('toast.unknown')).toBe('toast.unknown');
  });
});
