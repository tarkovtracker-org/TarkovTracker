import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_DELETION_FALLBACK_ERROR,
  formatAccountField,
  getCopyAccountIdState,
  getRevealToggle,
  listAuthProviderBadges,
  resolveAccountDeletionFailure,
} from '@/features/settings/accountDeletion';
import { logger } from '@/utils/logger';
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn() } }));
const translate = (key: string) => `translated:${key}`;
const HTTP_MESSAGE = 'Edge Function returned a non-2xx status code';
const httpError = (body: string) => ({
  context: new Response(body, { status: 400 }),
  message: HTTP_MESSAGE,
});
const resolve = (error: unknown) => resolveAccountDeletionFailure(error, translate);
describe('resolveAccountDeletionFailure', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
  });
  it.each([
    ['account_deletion_subscription_active', 'settings.account_data.subscription_active', false],
    ['account_deletion_billing_unavailable', 'settings.account_data.billing_unavailable', false],
    ['account_deletion_recent_login_required', 'settings.account_data.recent_login_required', true],
  ])('translates the %s code', async (code, key, requiresRecentLogin) => {
    await expect(resolve(httpError(JSON.stringify({ error: code })))).resolves.toEqual({
      message: `translated:${key}`,
      requiresRecentLogin,
    });
  });
  it.each([
    ['an unknown error code', JSON.stringify({ error: 'Server failure' }), 'Server failure'],
    ['a numeric error code', JSON.stringify({ error: 7 }), '7'],
    ['a JSON string body', JSON.stringify('Plain message'), 'Plain message'],
    ['a text body', 'Upstream unavailable', 'Upstream unavailable'],
    [
      'an error code that cannot become text',
      '{"error":{"toString":1,"valueOf":1}}',
      '{"error":{"toString":1,"valueOf":1}}',
    ],
  ])('uses %s without changing the sign-in requirement', async (_case, body, message) => {
    await expect(resolve(httpError(body))).resolves.toEqual({ message });
  });
  it.each([
    ['a blank text body', '  '],
    ['a blank JSON string body', JSON.stringify('  ')],
    ['an empty error code', JSON.stringify({ error: '' })],
    ['a body without an error code', JSON.stringify({ detail: 'ignored' })],
    ['an array body', JSON.stringify([{ error: 'ignored' }])],
    ['a number body', '42'],
    ['a null body', 'null'],
    ['the generic message itself', JSON.stringify({ error: ACCOUNT_DELETION_FALLBACK_ERROR })],
  ])('falls back to the error message for %s', async (_case, body) => {
    await expect(resolve(httpError(body))).resolves.toEqual({ message: HTTP_MESSAGE });
  });
  it('logs both read failures and falls back when the body cannot be read', async () => {
    class UnreadableResponse extends Response {
      override clone(): Response {
        throw new TypeError('Body has already been consumed');
      }
    }
    const error = { context: new UnreadableResponse('ignored'), message: 'Relay failed' };
    await expect(resolve(error)).resolves.toEqual({ message: 'Relay failed' });
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      'Failed to parse account deletion error response',
      { parseError: expect.any(TypeError), textError: expect.any(TypeError) }
    );
  });
  it.each([
    [{ context: { body: { error: 'Context failure' } } }, 'Context failure'],
    [{ context: { body: { error: '' } }, message: 'Fetch failed' }, 'Fetch failed'],
    [{ context: 'opaque', message: 'Fetch failed' }, 'Fetch failed'],
    [{ context: {}, message: 42 }, ACCOUNT_DELETION_FALLBACK_ERROR],
    [{ context: {}, message: '' }, ACCOUNT_DELETION_FALLBACK_ERROR],
  ])('reads a context without an HTTP response: %j', async (error, message) => {
    await expect(resolve(error)).resolves.toEqual({ message });
  });
  it.each([
    [
      'Too many deletion requests. Please wait 45 seconds.',
      'Rate limit exceeded. Please wait 45 seconds before trying again.',
    ],
    [
      'Too many deletion requests. Try again later.',
      'Too many deletion requests. Try again later.',
    ],
    ['Please wait 45 seconds.', 'Please wait 45 seconds.'],
  ])('rewrites the rate limit message %j', async (serverMessage, message) => {
    await expect(resolve(httpError(JSON.stringify({ error: serverMessage })))).resolves.toEqual({
      message,
    });
  });
});
describe('formatAccountField', () => {
  it.each([
    ['username', null, false, 'N/A'],
    ['username', 'pilot', true, 'pilot'],
    ['username', 'abc', false, '***'],
    ['username', 'abcd', false, 'ab***'],
    ['email', undefined, true, 'N/A'],
    ['email', 'pilot@example.com', true, 'pilot@example.com'],
    ['email', 'pilot@example.com', false, 'pi***@example.com'],
    ['email', 'p@example.com', false, 'p***@example.com'],
    ['email', '@example.com', false, '***'],
    ['email', 'not-an-email', false, '***'],
    ['accountId', '', false, 'N/A'],
    ['accountId', 'user-12345678', true, 'user-12345678'],
    ['accountId', 'abcd', false, '***'],
    ['accountId', 'user-12345678', false, '***5678'],
  ] as const)('shows %s %j (revealed: %s) as %j', (field, value, revealed, expected) => {
    expect(formatAccountField(field, value, revealed)).toBe(expected);
  });
});
describe('getRevealToggle', () => {
  it.each([
    ['username', 'settings.account_data.show_username', 'settings.account_data.hide_username'],
    ['email', 'settings.account_data.show_email', 'settings.account_data.hide_email'],
    ['accountId', 'settings.account_data.show_account_id', 'settings.account_data.hide_account_id'],
  ] as const)('labels the %s toggle', (field, showKey, hideKey) => {
    expect(getRevealToggle(field, false)).toEqual({
      tooltipKey: 'common.show',
      icon: 'i-mdi-eye',
      ariaLabelKey: showKey,
    });
    expect(getRevealToggle(field, true)).toEqual({
      tooltipKey: 'common.hide',
      icon: 'i-mdi-eye-off',
      ariaLabelKey: hideKey,
    });
  });
});
describe('getCopyAccountIdState', () => {
  it('switches the copy button to a confirmation', () => {
    expect(getCopyAccountIdState(false)).toEqual({
      labelKey: 'settings.account_data.copy_account_id',
      icon: 'i-mdi-content-copy',
      color: 'primary',
    });
    expect(getCopyAccountIdState(true)).toEqual({
      labelKey: 'settings.account_data.account_id_copied',
      icon: 'i-mdi-check',
      color: 'success',
    });
  });
});
describe('listAuthProviderBadges', () => {
  it('describes each supported linked provider in order', () => {
    expect(
      listAuthProviderBadges({ providers: ['github', 'email', 'google', 'discord', 'twitch'] })
    ).toEqual([
      {
        provider: 'github',
        label: 'Github',
        icon: 'i-mdi-github',
        badgeClass: 'ring-surface-600 text-white ring-1',
        badgeStyle: { backgroundColor: 'var(--color-github)' },
      },
      {
        provider: 'google',
        label: 'Google',
        icon: 'i-mdi-google',
        badgeClass: 'ring-surface-600 text-surface-900 ring-1 light:text-black',
        badgeStyle: { backgroundColor: 'white' },
      },
      {
        provider: 'discord',
        label: 'Discord',
        icon: 'i-mdi-discord',
        badgeClass: 'text-white ring-1 ring-white/10',
        badgeStyle: { backgroundColor: 'var(--color-discord)' },
      },
      {
        provider: 'twitch',
        label: 'Twitch',
        icon: 'i-mdi-twitch',
        badgeClass: 'text-white ring-1 ring-white/10',
        badgeStyle: { backgroundColor: 'var(--color-twitch)' },
      },
    ]);
  });
  it('ignores the sign-in provider when linked providers exist', () => {
    expect(
      listAuthProviderBadges({ providers: ['email'], provider: 'discord' }).map(
        (badge) => badge.provider
      )
    ).toEqual([]);
  });
  it.each([
    [{ providers: [], provider: 'twitch' }, ['twitch']],
    [{ providers: null, provider: 'google' }, ['google']],
    [{ provider: 'email' }, []],
    [{}, []],
    [null, []],
    [undefined, []],
  ])('falls back to the sign-in provider for %j', (user, expected) => {
    expect(listAuthProviderBadges(user).map((badge) => badge.provider)).toEqual(expected);
  });
});
