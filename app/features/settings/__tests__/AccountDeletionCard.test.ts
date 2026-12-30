// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AccountDeletionCard from '@/features/settings/AccountDeletionCard.vue';
const mockUserState = {
  loggedIn: true,
  id: 'user-12345678',
  username: 'testuser',
  email: 'test@example.com',
  createdAt: new Date(2026, 4, 9, 12).toISOString(),
  providers: ['google', 'github', 'discord', 'twitch'] as string[],
};
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: mockUserState,
  },
}));
mockNuxtImport('useI18n', () => () => ({
  locale: { value: 'de' },
  t: (key: string) => key,
}));
const add = vi.fn();
mockNuxtImport('useToast', () => () => ({ add }));
vi.mock('@/stores/useActivityLogStore', () => ({
  useActivityLogStore: () => ({}),
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({}),
}));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStore: () => ({}),
}));
vi.mock('@/stores/useTeamStore', () => ({
  useTeamStore: () => ({}),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({}),
  resetTarkovSync: vi.fn(),
}));
describe('AccountDeletionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  const createWrapper = () =>
    mount(AccountDeletionCard, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          GenericCard: {
            template: '<section><slot name="content" /></section>',
          },
          LoginRequiredAlert: { template: '<div data-testid="login-required" />' },
          UTooltip: { template: '<div><slot /></div>' },
          AppTooltip: { template: '<div><slot /></div>' },
          UBadge: {
            inheritAttrs: false,
            props: ['size', 'variant'],
            template: '<span data-testid="provider-badge" :class="$attrs.class"><slot /></span>',
          },
          UButton: {
            template: '<button><slot /></button>',
          },
          UIcon: {
            props: ['name'],
            template: '<i :data-icon="name" />',
          },
          UModal: {
            template: '<div v-if="$attrs.modelValue"><slot /></div>',
          },
          UCard: {
            template: '<div><slot name="header" /><slot /><slot name="footer" /></div>',
          },
          UInput: {
            props: ['modelValue'],
            template: '<input :value="modelValue" />',
          },
        },
      },
    });
  it('copies the account ID and restores the initial label after two seconds', async ({
    onTestFinished,
  }) => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    onTestFinished(() => {
      vi.useRealTimers();
      write.mockRestore();
    });
    const card = createWrapper();
    const button = card.get('[aria-label="settings.account_data.copy_account_id"]');
    await button.trigger('click');
    await flushPromises();
    expect(write).toHaveBeenCalledExactlyOnceWith(mockUserState.id);
    expect(button.attributes('aria-label')).toBe('settings.account_data.account_id_copied');
    await vi.advanceTimersByTimeAsync(2000);
    expect(button.attributes('aria-label')).toBe('settings.account_data.copy_account_id');
    write.mockRejectedValueOnce(new Error('denied'));
    await button.trigger('click');
    await flushPromises();
    expect(add).toHaveBeenCalledWith({
      title: 'settings.account_data.copy_failed',
      color: 'error',
    });
  });
  it('shows the account creation date in the app language', () => {
    expect(createWrapper().text()).toContain('9.5.2026');
  });
  it('renders provider badges with theme-aware classes for all linked providers', () => {
    const wrapper = createWrapper();
    const badges = wrapper.findAll('[data-testid="provider-badge"]');
    expect(badges).toHaveLength(4);
    const googleBadge = badges[0]!;
    const githubBadge = badges[1]!;
    const discordBadge = badges[2]!;
    const twitchBadge = badges[3]!;
    // Google badge
    expect(googleBadge.classes()).toContain('light:text-black');
    // Github badge
    expect(githubBadge.classes()).toContain('text-white');
    // Discord badge
    expect(discordBadge.classes()).toContain('text-white');
    // Twitch badge
    expect(twitchBadge.classes()).toContain('text-white');
  });
});
