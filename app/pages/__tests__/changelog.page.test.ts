// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, type Ref } from 'vue';
import type { ChangelogResponse } from '@/types/changelog';
type FetchRefs = { data: Ref<unknown>; error: Ref<unknown>; pending: Ref<boolean>; url: string };
const state = vi.hoisted(() => ({
  initial: { data: null as unknown, error: null as unknown, pending: false },
  onRefresh: (async () => undefined) as (request: FetchRefs) => Promise<void>,
  refresh: undefined as undefined | ReturnType<typeof vi.fn>,
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/utils/logger', () => ({ logger: state.log }));
mockNuxtImport('useFetch', () => (url: () => string) => {
  const data = ref(state.initial.data);
  const error = ref(state.initial.error);
  const pending = ref(state.initial.pending);
  const refresh = vi.fn(async () => state.onRefresh({ data, error, pending, url: url() }));
  state.refresh = refresh;
  return { data, error, pending, refresh };
});
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('en') }));
const response = (items: ChangelogResponse['items'], hasMore = false): ChangelogResponse => ({
  source: 'releases',
  items,
  hasMore,
});
const stubs = {
  UContainer: { template: '<div><slot /></div>' },
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
  UButton: {
    props: ['loading', 'disabled'],
    template: '<button :disabled="disabled"><slot /></button>',
  },
  UBadge: {
    props: ['color'],
    template: '<span data-testid="badge" :data-color="color"><slot /></span>',
  },
};
const mountPage = async () => {
  const { default: ChangelogPage } = await import('@/pages/changelog.vue');
  const wrapper = mount(ChangelogPage, { global: { stubs } });
  await flushPromises();
  return wrapper;
};
const texts = (wrapper: Awaited<ReturnType<typeof mountPage>>, selector: string) =>
  wrapper.findAll(selector).map((node) => node.text());
const buttonByText = (wrapper: Awaited<ReturnType<typeof mountPage>>, text: string) => {
  const button = wrapper.findAll('button').find((node) => node.text().includes(text));
  if (!button) throw new Error(`Missing button ${text}`);
  return button;
};
beforeEach(() => {
  state.initial = { data: null, error: null, pending: false };
  state.onRefresh = async () => undefined;
});
describe('changelog page', () => {
  it('groups entries by month and renders badges, cleaned text and stats', async () => {
    state.initial.data = response([
      { date: '2026-08-30', label: 'v1', bullets: ['Fixed old bug.'] },
      {
        date: '2026-09-05',
        label: 'v2',
        stats: { additions: 1234, deletions: 56 },
        bullets: [
          { text: 'Added map filters.', stats: { additions: 3, deletions: 1 } },
          'Improved loading.',
          'Changed layout',
          'updated  docs.',
        ],
      },
    ]);
    const wrapper = await mountPage();
    expect(texts(wrapper, 'section > h2')).toEqual(['September 2026', 'August 2026']);
    const [latest, older] = wrapper.findAll('article');
    expect(latest?.find('time').text()).toBe('Sat, Sep 5');
    expect(latest?.text()).toContain('v2');
    expect(latest?.find('.text-success-400').text()).toBe('+1.2k');
    expect(latest?.find('.text-error-400').text()).toBe('-56');
    expect(
      latest
        ?.findAll('[data-testid="badge"]')
        .map((badge) => [badge.text(), badge.attributes('data-color')])
    ).toEqual([
      ['page.changelog.types.added', 'success'],
      ['page.changelog.types.improved', 'info'],
      ['page.changelog.types.changed', 'neutral'],
      ['page.changelog.types.updated', 'warning'],
    ]);
    expect(latest?.findAll('li > .flex-1').map((node) => node.text())).toEqual([
      'map filters',
      'loading',
      'Changed layout',
      'docs',
    ]);
    expect(latest?.findAll('li')[0]?.find('.font-mono').text()).toBe('+3/ -1');
    expect(latest?.findAll('li .font-mono')).toHaveLength(1);
    expect(older?.find('[data-testid="badge"]').attributes('data-color')).toBe('error');
    expect(older?.find('.ml-auto').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('page.changelog.load_more');
  });
  it('shows the loading state until the first response arrives', async () => {
    state.initial.pending = true;
    const wrapper = await mountPage();
    expect(wrapper.text()).toContain('page.changelog.loading');
  });
  it('shows the empty state for a response without entries', async () => {
    state.initial.data = response([]);
    const wrapper = await mountPage();
    expect(wrapper.text()).toContain('page.changelog.empty');
    expect(state.log.error).not.toHaveBeenCalled();
  });
  it('logs request failures and retries from the error state', async () => {
    const failure = new Error('offline');
    state.initial.error = failure;
    const wrapper = await mountPage();
    expect(wrapper.text()).toContain('page.changelog.error');
    expect(state.log.error).toHaveBeenCalledWith('Failed to fetch changelog entries', failure);
    state.onRefresh = async ({ data, error }) => {
      error.value = null;
      data.value = response([{ date: '2026-09-05', bullets: ['Fixed maps.'] }]);
    };
    await buttonByText(wrapper, 'common.refresh_button').trigger('click');
    await flushPromises();
    expect(state.refresh).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('article')).toHaveLength(1);
  });
  it('logs response errors reported by the changelog API', async () => {
    state.initial.data = { ...response([]), error: 'Failed to fetch changelog' };
    const wrapper = await mountPage();
    expect(wrapper.text()).toContain('page.changelog.error');
    expect(state.log.error).toHaveBeenCalledWith('Failed to fetch changelog entries', {
      error: 'Failed to fetch changelog',
    });
  });
  it('loads more entries with a larger limit', async () => {
    state.initial.data = response([{ date: '2026-09-05', bullets: ['Fixed maps.'] }], true);
    const urls: string[] = [];
    state.onRefresh = async ({ data, url }) => {
      urls.push(url);
      data.value = response([
        { date: '2026-09-05', bullets: ['Fixed maps.'] },
        { date: '2026-09-01', bullets: ['Added filters.'] },
      ]);
    };
    const wrapper = await mountPage();
    await buttonByText(wrapper, 'page.changelog.load_more').trigger('click');
    await flushPromises();
    expect(urls).toEqual(['/api/changelog?limit=40']);
    expect(wrapper.findAll('article')).toHaveLength(2);
    expect(wrapper.text()).not.toContain('page.changelog.load_more');
  });
  const loadMoreFrom = async (onRefresh: (request: FetchRefs) => Promise<void>) => {
    state.initial.data = response([{ date: '2026-09-05', bullets: ['Fixed maps.'] }], true);
    const urls: string[] = [];
    state.onRefresh = async (request) => {
      urls.push(request.url);
      await onRefresh(request);
    };
    const wrapper = await mountPage();
    await buttonByText(wrapper, 'page.changelog.load_more').trigger('click');
    await flushPromises();
    return { wrapper, urls };
  };
  it.each([
    [
      'a request error',
      async ({ error }: FetchRefs) => {
        error.value = new Error('offline');
      },
    ],
    [
      'a response error',
      async ({ data }: FetchRefs) => {
        data.value = { ...response([]), error: 'Failed to fetch changelog' };
      },
    ],
  ])(
    'replaces the shown entries with the error state when loading more hits %s',
    async (_label, onRefresh) => {
      const { wrapper, urls } = await loadMoreFrom(onRefresh);
      expect(urls).toEqual(['/api/changelog?limit=40']);
      expect(wrapper.findAll('article')).toHaveLength(0);
      expect(wrapper.text()).toContain('page.changelog.error');
      expect(buttonByText(wrapper, 'common.refresh_button').exists()).toBe(true);
      expect(wrapper.text()).not.toContain('page.changelog.load_more');
      const failures = state.log.error.mock.calls.filter(
        ([message]) => message === 'Failed to fetch changelog entries'
      );
      expect(failures).toHaveLength(2);
    }
  );
  it('keeps the shown entries and offers another try when loading more throws', async () => {
    const failure = new Error('boom');
    const { wrapper, urls } = await loadMoreFrom(async () => {
      throw failure;
    });
    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.find('p.text-error-400').text()).toBe('page.changelog.error');
    expect(state.log.error).toHaveBeenCalledWith('Failed to load changelog', failure);
    const loadMore = buttonByText(wrapper, 'page.changelog.load_more');
    expect(loadMore.attributes('disabled')).toBeUndefined();
    await loadMore.trigger('click');
    await flushPromises();
    expect(urls).toEqual(['/api/changelog?limit=40', '/api/changelog?limit=40']);
  });
});
