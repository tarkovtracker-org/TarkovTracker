// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount, flushPromises } from '@vue/test-utils';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import AdminSeasonPassReview from '@/features/admin/AdminSeasonPassReview.vue';
const { request, add, token } = vi.hoisted(() => ({
  request: vi.fn(),
  add: vi.fn(),
  token: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { client: {} } }));
mockNuxtImport('useToast', () => () => ({ add }));
vi.mock('@/utils/supabaseAuth', () => ({ getOrRefreshSupabaseAccessToken: token }));
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }),
}));
const row = {
  user_id: 'pass-owner',
  cap_at: '2027-12-25T00:00:00Z',
  paid_at: '2026-12-25T00:00:00Z',
};
const make = () =>
  mount(AdminSeasonPassReview, {
    global: {
      stubs: {
        UCard: { template: '<section><slot/></section>' },
        UAlert: { props: ['title'], template: '<span>{{title}}</span>' },
        UFormField: { template: '<div><slot/></div>' },
        UInput: {
          props: ['modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\',$event.target.value)"/>',
        },
        UButton: { template: '<button><slot/></button>' },
      },
    },
  });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('$fetch', request);
  token.mockResolvedValue('token');
});
afterEach(() => {
  vi.unstubAllGlobals();
});
it('shows an error when signed out', async () => {
  token.mockResolvedValue(null);
  const w = make();
  await flushPromises();
  expect(w.text()).toContain('admin.pass_review_error');
  expect(request).not.toHaveBeenCalled();
  w.unmount();
});
it('requires a reason, confirms, then refreshes the list', async () => {
  request.mockResolvedValueOnce([row]).mockResolvedValueOnce({}).mockResolvedValueOnce([]);
  const w = make();
  await flushPromises();
  expect(w.text()).toContain('pass-owner');
  await w.get('button').trigger('click');
  expect(w.get('button[type=submit]').attributes('disabled')).toBeDefined();
  await w.findAll('input')[1]!.setValue('Season delay');
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(request.mock.calls[1]![1].body).toEqual({
    action: 'extend',
    previous: row.cap_at,
    user: row.user_id,
    days: 30,
    reason: 'Season delay',
  });
  expect(w.text()).toContain('admin.pass_review_empty');
  w.unmount();
});
it('reports a rejected extension without hiding the pass', async () => {
  request.mockResolvedValueOnce([row]).mockRejectedValueOnce(new Error('stale'));
  const w = make();
  await flushPromises();
  await w.get('button').trigger('click');
  await w.findAll('input')[1]!.setValue('Reason');
  await w.get('form').trigger('submit');
  await flushPromises();
  expect(add).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }));
  expect(w.text()).toContain('pass-owner');
  w.unmount();
});
