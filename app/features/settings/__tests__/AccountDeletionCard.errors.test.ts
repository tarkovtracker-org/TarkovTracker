// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import AccountDeletionCard from '@/features/settings/AccountDeletionCard.vue';
import { logger } from '@/utils/logger';
const { getSession, invoke, refresh, remove, toastAdd, user } = vi.hoisted(() => ({
  getSession: vi.fn(),
  invoke: vi.fn(),
  refresh: vi.fn(),
  remove: vi.fn(),
  toastAdd: vi.fn(),
  user: { id: 'owner' as string | null, loggedIn: true, providers: [] },
}));
const reactiveUser = reactive(user);
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: reactiveUser,
    signOut: vi.fn(),
    signOutThisDevice: vi.fn(),
    client: { auth: { getSession }, functions: { invoke } },
  },
}));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
mockNuxtImport('useToast', () => () => ({ add: toastAdd }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock('@/utils/supabaseAuth', () => ({ refreshSupabaseSession: refresh }));
vi.mock('@/stores/tarkov/deviceData', () => ({
  recordDeviceDataRemovalOutcome: vi.fn(),
  removeAccountDeviceData: remove,
  requestDeviceDataRemoval: vi.fn(),
}));
vi.mock('@/stores/useTarkov', () => ({ resetTarkovSync: vi.fn() }));
const FALLBACK = 'Failed to delete account. Please try again.';
const HTTP_ERROR_MESSAGE = 'Edge Function returned a non-2xx status code';
const mountCard = () =>
  mount(AccountDeletionCard, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        GenericCard: { template: '<section><slot name="content" /></section>' },
        UModal: {
          props: ['open'],
          template:
            '<div v-if="open"><slot name="description" /><slot name="body" /><slot name="footer" :close="() => {}" /></div>',
        },
        UInput: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
        UButton: {
          props: ['disabled'],
          template: '<button :disabled="disabled"><slot /></button>',
        },
        UIcon: true,
        AppTooltip: true,
        UBadge: true,
        UAlert: true,
      },
    },
  });
const clickText = async (wrapper: ReturnType<typeof mountCard>, text: string) => {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === text);
  expect(button).toBeDefined();
  await button!.trigger('click');
  await flushPromises();
};
const attemptDeletion = async () => {
  const wrapper = mountCard();
  await clickText(wrapper, 'settings.account.begin_deletion');
  await wrapper.get('input').setValue('settings.account_data.confirm_phrase_value');
  await clickText(wrapper, 'settings.account_data.delete_forever');
  return wrapper;
};
const STATIC_ALERT_TITLES = new Set([
  'settings.account_data.irreversible_title',
  'settings.account_data.what_deleted_title',
  'settings.account_data.team_transfer_title',
]);
/** Titles of the deletion error alerts, without the dialog's fixed warnings. */
const alertTitles = (wrapper: ReturnType<typeof mountCard>) =>
  wrapper
    .findAll('u-alert-stub')
    .map((alert) => alert.attributes('title'))
    .filter((title) => !STATIC_ALERT_TITLES.has(title ?? ''));
const failWith = (error: unknown) => invoke.mockResolvedValueOnce({ data: null, error });
const responseError = (body: string, init: ResponseInit = { status: 400 }) => ({
  context: new Response(body, init),
  message: HTTP_ERROR_MESSAGE,
});
describe('account deletion failures', () => {
  beforeEach(() => {
    reactiveUser.id = 'owner';
    reactiveUser.loggedIn = true;
    getSession.mockResolvedValue({ data: { session: {} }, error: null });
    refresh.mockResolvedValue({ access_token: 'owner-token', user: { id: 'owner' } });
    invoke.mockResolvedValue({ data: { success: true }, error: null });
    remove.mockReturnValue(true);
  });
  it.each([
    [
      'a JSON error code',
      JSON.stringify({ error: 'Custom server failure' }),
      'Custom server failure',
    ],
    ['a numeric JSON error', JSON.stringify({ error: 7 }), '7'],
    ['a JSON string body', JSON.stringify('Plain JSON message'), 'Plain JSON message'],
    ['a text body', 'Upstream unavailable', 'Upstream unavailable'],
    ['a blank text body', '   ', HTTP_ERROR_MESSAGE],
    ['an empty JSON error', JSON.stringify({ error: '' }), HTTP_ERROR_MESSAGE],
    ['a JSON body without an error', JSON.stringify({ message: 'ignored' }), HTTP_ERROR_MESSAGE],
    ['a JSON array body', JSON.stringify(['ignored']), HTTP_ERROR_MESSAGE],
    ['a JSON number body', '42', HTTP_ERROR_MESSAGE],
    [
      'a JSON error that cannot become text',
      '{"error":{"toString":1,"valueOf":1}}',
      '{"error":{"toString":1,"valueOf":1}}',
    ],
    [
      'a rate limit with a wait time',
      JSON.stringify({ error: 'Too many deletion requests. Please wait 45 seconds.' }),
      'Rate limit exceeded. Please wait 45 seconds before trying again.',
    ],
    [
      'a rate limit without a wait time',
      JSON.stringify({ error: 'Too many deletion requests. Try later.' }),
      'Too many deletion requests. Try later.',
    ],
  ])('shows the server reason for %s', async (_case, body, expected) => {
    failWith(responseError(body));
    const wrapper = await attemptDeletion();
    expect(logger.error).toHaveBeenCalledWith('Edge function error:', expect.any(Object));
    expect(alertTitles(wrapper)).toEqual([expected]);
    expect(remove).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('uses the generic message when neither the body nor the error explains the failure', async () => {
    failWith({ context: new Response(JSON.stringify({ error: null }), { status: 500 }) });
    const wrapper = await attemptDeletion();
    expect(alertTitles(wrapper)).toEqual([FALLBACK]);
    wrapper.unmount();
  });
  it('logs both parse failures when the response body cannot be read', async () => {
    class UnreadableResponse extends Response {
      override clone(): Response {
        throw new TypeError('Body has already been consumed');
      }
    }
    failWith({ context: new UnreadableResponse('ignored', { status: 500 }), message: 'Relay' });
    const wrapper = await attemptDeletion();
    expect(logger.warn).toHaveBeenCalledWith('Failed to parse account deletion error response', {
      parseError: expect.any(TypeError),
      textError: expect.any(TypeError),
    });
    expect(alertTitles(wrapper)).toEqual(['Relay']);
    wrapper.unmount();
  });
  it.each([
    [
      'a context body error',
      { context: { body: { error: 'Context failure' } } },
      'Context failure',
    ],
    ['a context without a body', { context: {}, message: 'Relay failed' }, 'Relay failed'],
    ['a context body without an error', { context: { body: {} }, message: 42 }, FALLBACK],
  ])('shows the reason from %s', async (_case, error, expected) => {
    failWith(error);
    const wrapper = await attemptDeletion();
    expect(alertTitles(wrapper)).toEqual([expected]);
    wrapper.unmount();
  });
  it('requires a recent sign-in only for the recent-login error code', async () => {
    failWith(responseError(JSON.stringify({ error: 'account_deletion_billing_unavailable' })));
    const wrapper = await attemptDeletion();
    const deleteButton = () =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === 'settings.account_data.delete_forever')!;
    expect(alertTitles(wrapper)).toEqual(['settings.account_data.billing_unavailable']);
    expect(deleteButton().attributes('disabled')).toBeUndefined();
    failWith(responseError(JSON.stringify({ error: 'account_deletion_recent_login_required' })));
    await clickText(wrapper, 'settings.account_data.delete_forever');
    expect(alertTitles(wrapper)).toEqual(['settings.account_data.recent_login_required']);
    expect(deleteButton().attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
  it.each([
    [
      'a session read error',
      () =>
        getSession.mockResolvedValueOnce({ data: { session: null }, error: { message: 'locked' } }),
      'Session error: locked',
    ],
    [
      'a missing session',
      () => getSession.mockResolvedValueOnce({ data: { session: null }, error: null }),
      'You must be logged in to delete your account.',
    ],
    [
      'a failed session refresh',
      () => refresh.mockRejectedValueOnce(new Error('refresh failed')),
      'Your session has expired. Please refresh the page and try again.',
    ],
    [
      'an unverified session refresh',
      () => refresh.mockResolvedValueOnce(null),
      'Unable to verify your session. Please refresh the page and try again.',
    ],
    [
      'an unsuccessful response',
      () => invoke.mockResolvedValueOnce({ data: { success: false }, error: null }),
      'Failed to delete account.',
    ],
    [
      'a rejected request without a message',
      () => invoke.mockRejectedValueOnce(new Error('')),
      FALLBACK,
    ],
  ])('stops and explains %s', async (_case, arrange, expected) => {
    arrange();
    const wrapper = await attemptDeletion();
    expect(alertTitles(wrapper)).toEqual([expected]);
    expect(logger.error).toHaveBeenCalledWith('Account deletion error:', expect.any(Error));
    expect(remove).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('logs the session read error and the refresh failure before stopping', async () => {
    const sessionError = { message: 'locked' };
    getSession.mockResolvedValueOnce({ data: { session: null }, error: sessionError });
    const first = await attemptDeletion();
    expect(logger.error).toHaveBeenCalledWith('Session error:', sessionError);
    expect(refresh).not.toHaveBeenCalled();
    first.unmount();
    const refreshError = new Error('refresh failed');
    refresh.mockRejectedValueOnce(refreshError);
    const second = await attemptDeletion();
    expect(logger.error).toHaveBeenCalledWith(
      'Account deletion session refresh failed:',
      refreshError
    );
    expect(invoke).not.toHaveBeenCalled();
    second.unmount();
  });
  it('closes the dialog when the account changes while the failure is read', async () => {
    class SwitchingResponse extends Response {
      override clone(): Response {
        reactiveUser.id = 'new-owner';
        return super.clone();
      }
    }
    failWith({
      context: new SwitchingResponse(JSON.stringify({ error: 'Custom server failure' }), {
        status: 400,
      }),
    });
    const wrapper = await attemptDeletion();
    expect(toastAdd).toHaveBeenCalledWith({
      title: 'settings.account_data.session_changed',
      color: 'warning',
    });
    expect(wrapper.find('input').exists()).toBe(false);
    wrapper.unmount();
  });
  it('closes the dialog when the account changes before the failure is reported', async () => {
    invoke.mockImplementationOnce(async () => {
      reactiveUser.id = 'new-owner';
      return { data: null, error: responseError(JSON.stringify({ error: 'late' })) };
    });
    const wrapper = await attemptDeletion();
    expect(logger.error).not.toHaveBeenCalledWith('Edge function error:', expect.anything());
    expect(toastAdd).toHaveBeenCalledWith({
      title: 'settings.account_data.session_changed',
      color: 'warning',
    });
    expect(wrapper.find('input').exists()).toBe(false);
    wrapper.unmount();
  });
  it('sends the owner-scoped request with the refreshed token', async () => {
    const wrapper = await attemptDeletion();
    expect(invoke).toHaveBeenCalledExactlyOnceWith('account-delete', {
      headers: { Authorization: 'Bearer owner-token' },
      body: { action: 'delete_account' },
    });
    expect(remove).toHaveBeenCalledWith('owner');
    expect(wrapper.text()).toContain('settings.account_data.delete_success_description');
    wrapper.unmount();
  });
});
