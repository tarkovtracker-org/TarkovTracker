import { describe, expect, it } from 'vitest';
import {
  formatAccountField,
  getCopyAccountIdState,
  getRevealToggle,
  listAuthProviderBadges,
} from '@/features/settings/accountDeletion';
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
