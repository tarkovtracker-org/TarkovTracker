import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive, ref, shallowRef } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { saveRaidScreenshotHandoff } from '@/features/maps/utils/raidScreenshotHandoff';
import { useRaidScreenshotHandoff } from '@/shell/useRaidScreenshotHandoff';
import type { useRaidPosition } from '@/features/maps/composables/useRaidPosition';
const makeGuestHandoffFixture = async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/tasks/maps', component: { render: () => h('div') } }],
  });
  await router.push('/tasks/maps?map=factory');
  const metadata = { currentGameMode: 'pvp', hasInitialized: true };
  const auth = reactive({
    sessionHydrated: false,
    user: { id: null as string | null, email: null, loggedIn: false },
  });
  const restoreScreenshotAt = vi.fn<ReturnType<typeof useRaidPosition>['restoreScreenshotAt']>();
  const session = {
    status: ref<'watching'>('watching'),
    autoSwitchMode: ref<'screenshot'>('screenshot'),
    position: shallowRef(null),
    restoreScreenshotAt,
    captureScreenshotProof: vi.fn(),
  };
  const now = Date.now();
  const clear = saveRaidScreenshotHandoff({
    createdAt: now,
    capturedAt: now,
    mapId: 'factory',
    gameMode: 'pvp',
    ownerId: null,
    proof: { salt: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', digest: '0'.repeat(64) },
  });
  const wrapper = mount(
    defineComponent({
      setup() {
        useRaidScreenshotHandoff(router, session, metadata, auth);
        return () => h('div');
      },
    })
  );
  return {
    auth,
    restoreScreenshotAt,
    close: () => {
      clear?.();
      wrapper.unmount();
    },
  };
};
describe('raid screenshot handoff owner scope', () => {
  it('does not restore a guest cursor while the authenticated account is unknown', async () => {
    const fixture = await makeGuestHandoffFixture();
    try {
      await nextTick();
      expect(fixture.restoreScreenshotAt).not.toHaveBeenCalled();
      fixture.auth.user.id = 'different-owner';
      fixture.auth.sessionHydrated = true;
      await nextTick();
      expect(fixture.restoreScreenshotAt).not.toHaveBeenCalled();
    } finally {
      fixture.close();
    }
  });
  it('restores a guest cursor only after definitive guest hydration', async () => {
    const fixture = await makeGuestHandoffFixture();
    try {
      fixture.auth.sessionHydrated = true;
      await nextTick();
      expect(fixture.restoreScreenshotAt).toHaveBeenCalledTimes(1);
      const stillOwns = fixture.restoreScreenshotAt.mock.calls[0]![1];
      expect(stillOwns()).toBe(true);
      fixture.auth.user.id = 'different-owner';
      expect(stillOwns()).toBe(false);
    } finally {
      fixture.close();
    }
  });
});
