import { describe, expect, it } from 'vitest';
import { hydrateUserFromSession, type HydratableUser } from '@/utils/userHydration';
import type { User } from '@supabase/supabase-js';
const createUser = (): Required<HydratableUser> => ({
  id: 'previous-id',
  loggedIn: true,
  email: 'previous@example.com',
  avatarUrl: 'https://example.com/previous.png',
  lastLoginAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2025-01-01T00:00:00.000Z',
  provider: 'google',
  providers: ['google'],
});
const sessionUser = (overrides: Record<string, unknown> = {}): User =>
  ({
    id: 'user-1',
    email: 'pilot@example.com',
    app_metadata: { provider: 'discord', providers: ['discord', 42, 'github'] },
    user_metadata: {
      global_name: 'Pilot',
      full_name: 'Pilot Full',
      avatar_url: 'https://example.com/avatar.png',
    },
    last_sign_in_at: '2026-03-01T10:00:00.000Z',
    created_at: '2025-06-01T10:00:00.000Z',
    ...overrides,
  }) as unknown as User;
/** Records property writes so reactive watchers see the same order after refactors. */
const recordWrites = <T extends object>(target: T) => {
  const writes: string[] = [];
  const proxy = new Proxy(target, {
    set(object, key, value) {
      writes.push(String(key));
      return Reflect.set(object, key, value);
    },
  });
  return { proxy, writes };
};
describe('hydrateUserFromSession', () => {
  it('clears a signed-out user in a stable order and keeps the linked providers list', () => {
    const { proxy, writes } = recordWrites(createUser());
    hydrateUserFromSession(proxy, null);
    expect(proxy).toEqual({
      id: null,
      loggedIn: false,
      email: null,
      avatarUrl: null,
      lastLoginAt: null,
      createdAt: null,
      provider: null,
      providers: ['google'],
    });
    expect(writes).toEqual([
      'id',
      'loggedIn',
      'email',
      'avatarUrl',
      'lastLoginAt',
      'createdAt',
      'provider',
    ]);
  });
  it('treats a non-object session user as signed out and skips absent provider fields', () => {
    const user: HydratableUser = { id: 'previous-id', loggedIn: true };
    hydrateUserFromSession(user, 'not-a-user' as unknown as User);
    expect(user).toEqual({
      id: null,
      loggedIn: false,
      email: null,
      avatarUrl: null,
      lastLoginAt: null,
      createdAt: null,
    });
    expect('provider' in user).toBe(false);
  });
  it('hydrates a signed-in user in a stable order', () => {
    const { proxy, writes } = recordWrites(createUser());
    hydrateUserFromSession(proxy, sessionUser());
    expect(proxy).toEqual({
      id: 'user-1',
      loggedIn: true,
      email: 'pilot@example.com',
      avatarUrl: 'https://example.com/avatar.png',
      lastLoginAt: '2026-03-01T10:00:00.000Z',
      createdAt: '2025-06-01T10:00:00.000Z',
      provider: 'discord',
      providers: ['discord', 'github'],
    });
    expect(writes).toEqual([
      'id',
      'loggedIn',
      'email',
      'provider',
      'providers',
      'avatarUrl',
      'lastLoginAt',
      'createdAt',
    ]);
  });
  it('falls back to the single provider, then to no providers', () => {
    const withProvider = createUser();
    hydrateUserFromSession(withProvider, sessionUser({ app_metadata: { provider: 'twitch' } }));
    expect(withProvider.provider).toBe('twitch');
    expect(withProvider.providers).toEqual(['twitch']);
    const withoutProvider = createUser();
    hydrateUserFromSession(withoutProvider, sessionUser({ app_metadata: { provider: 7 } }));
    expect(withoutProvider.provider).toBeNull();
    expect(withoutProvider.providers).toBeNull();
  });
  it('leaves provider fields alone when the user object does not track them', () => {
    const { proxy, writes } = recordWrites<HydratableUser>({ loggedIn: false });
    hydrateUserFromSession(proxy, sessionUser());
    expect(writes).not.toContain('provider');
    expect(writes).not.toContain('providers');
    expect('provider' in proxy).toBe(false);
    expect('providers' in proxy).toBe(false);
  });
  it('replaces non-string session fields and non-object metadata with empty values', () => {
    const user = createUser();
    hydrateUserFromSession(
      user,
      sessionUser({
        id: 12,
        email: undefined,
        app_metadata: 'invalid',
        user_metadata: null,
        last_sign_in_at: 0,
        created_at: null,
      })
    );
    expect(user).toEqual({
      id: null,
      loggedIn: true,
      email: null,
      avatarUrl: null,
      lastLoginAt: null,
      createdAt: null,
      provider: null,
      providers: null,
    });
  });
  it.each([
    [
      { avatar_url: '', picture: 'https://example.com/picture.png' },
      'https://example.com/picture.png',
    ],
    [
      { avatar_url: 3, picture: 'https://example.com/picture.png' },
      'https://example.com/picture.png',
    ],
    [{ picture: '' }, null],
    [{ avatar_url: null, picture: 5 }, null],
  ])('resolves the avatar from %j', (userMetadata, expected) => {
    const user = createUser();
    hydrateUserFromSession(user, sessionUser({ user_metadata: userMetadata }));
    expect(user.avatarUrl).toBe(expected);
  });
  it('does not keep the login account name', () => {
    const user = createUser();
    hydrateUserFromSession(
      user,
      sessionUser({ user_metadata: { name: 'Jane Doe', full_name: 'Jane Q Doe' } })
    );
    expect(JSON.stringify(user)).not.toContain('Jane');
  });
});
