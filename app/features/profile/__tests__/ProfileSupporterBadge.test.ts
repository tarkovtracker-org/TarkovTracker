import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import ProfileSupporterBadge from '@/features/profile/ProfileSupporterBadge.vue';
describe('ProfileSupporterBadge', () => {
  it('keeps the supporter foreground bright on the always-dark shield', async () => {
    const wrapper = await mountSuspended(ProfileSupporterBadge, {
      props: { badge: 'supporter' },
      global: { stubs: { ProfileBadgeIcon: { template: '<div><slot /></div>' } } },
    });
    const shield = wrapper.get('path.fill-zinc-900');
    const foreground = shield.element.closest('span[aria-hidden="true"]');
    // supporter-300 flips to a dark tone in the light theme, so light mode needs supporter-500.
    expect([...(foreground?.classList ?? [])]).toEqual(
      expect.arrayContaining(['text-supporter-300', 'light:text-supporter-500'])
    );
  });
});
