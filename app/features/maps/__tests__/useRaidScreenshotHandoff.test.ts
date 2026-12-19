import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive, ref, shallowRef } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useRaidScreenshotHandoff } from '@/features/maps/composables/useRaidScreenshotHandoff';
import {
  saveRaidScreenshotHandoff,
  takeRaidScreenshotHandoff,
} from '@/features/maps/utils/raidScreenshotHandoff';
import type { useRaidPosition } from '@/features/maps/composables/useRaidPosition';
import type { RaidPosition } from '@/features/maps/composables/useRaidScreenshotCleanup';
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
describe('raid screenshot handoff capture', () => {
  type CapturedProof = Awaited<
    ReturnType<ReturnType<typeof useRaidPosition>['captureScreenshotProof']>
  >;
  const proof: NonNullable<CapturedProof> = {
    salt: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    digest: '0'.repeat(64),
  };
  const makeCaptureFixture = (ownerId: string | null = 'owner-1') => {
    const auth = reactive({
      sessionHydrated: true,
      user: { id: ownerId, email: null, loggedIn: ownerId !== null },
    });
    const metadata = reactive({ currentGameMode: 'pvp', hasInitialized: false });
    const point = { capturedAt: Date.now() } as RaidPosition;
    const session = {
      status: ref<'idle'>('idle'),
      autoSwitchMode: ref<'screenshot' | 'off'>('screenshot'),
      position: shallowRef<RaidPosition | null>(point),
      restoreScreenshotAt: vi.fn<ReturnType<typeof useRaidPosition>['restoreScreenshotAt']>(),
      captureScreenshotProof: vi.fn<ReturnType<typeof useRaidPosition>['captureScreenshotProof']>(
        async () => proof
      ),
    };
    let saveHandoff: ReturnType<typeof useRaidScreenshotHandoff> | undefined;
    const harness = mount(
      defineComponent({
        setup() {
          const router = createRouter({ history: createMemoryHistory(), routes: [] });
          saveHandoff = useRaidScreenshotHandoff(router, session, metadata, auth);
          return () => null;
        },
      })
    );
    return {
      auth,
      metadata,
      point,
      session,
      save: () => saveHandoff!('customs'),
      close: () => {
        takeRaidScreenshotHandoff();
        harness.unmount();
      },
    };
  };
  it.each(['owner-1', null])('saves the current screenshot for owner %s', async (ownerId) => {
    const fixture = makeCaptureFixture(ownerId);
    try {
      const before = Date.now();
      const clear = await fixture.save();
      expect(fixture.session.captureScreenshotProof).toHaveBeenCalledExactlyOnceWith(fixture.point);
      expect(clear).toBeTypeOf('function');
      const saved = takeRaidScreenshotHandoff();
      expect(saved).toMatchObject({
        mapId: 'customs',
        capturedAt: fixture.point.capturedAt,
        proof,
        gameMode: 'pvp',
        ownerId,
      });
      expect(saved!.createdAt).toBeGreaterThanOrEqual(before);
    } finally {
      fixture.close();
    }
  });
  it.each([
    [
      'there is no screenshot position',
      (fixture: ReturnType<typeof makeCaptureFixture>) => {
        fixture.session.position.value = null;
      },
    ],
    [
      'the map does not follow screenshots',
      (fixture: ReturnType<typeof makeCaptureFixture>) => {
        fixture.session.autoSwitchMode.value = 'off';
      },
    ],
    [
      'the session is not hydrated',
      (fixture: ReturnType<typeof makeCaptureFixture>) => {
        fixture.auth.sessionHydrated = false;
      },
    ],
  ])('skips capturing when %s', async (_case, prepare) => {
    const fixture = makeCaptureFixture();
    try {
      prepare(fixture);
      await expect(fixture.save()).resolves.toBeUndefined();
      expect(fixture.session.captureScreenshotProof).not.toHaveBeenCalled();
      expect(takeRaidScreenshotHandoff()).toBeUndefined();
    } finally {
      fixture.close();
    }
  });
  type CaptureOutcome = (fixture: ReturnType<typeof makeCaptureFixture>) => CapturedProof;
  it.each<[string, CaptureOutcome]>([
    ['no proof is captured', () => undefined],
    [
      'the screenshot position changes',
      (fixture) => {
        fixture.session.position.value = { capturedAt: fixture.point.capturedAt } as RaidPosition;
        return proof;
      },
    ],
    [
      'the account changes',
      (fixture) => {
        fixture.auth.user.id = 'owner-2';
        return proof;
      },
    ],
    [
      'the session hydration is lost',
      (fixture) => {
        fixture.auth.sessionHydrated = false;
        return proof;
      },
    ],
    [
      'the game mode changes',
      (fixture) => {
        fixture.metadata.currentGameMode = 'pve';
        return proof;
      },
    ],
  ])('drops the capture when %s meanwhile', async (_case, capture) => {
    const fixture = makeCaptureFixture();
    try {
      fixture.session.captureScreenshotProof.mockImplementation(async () => capture(fixture));
      await expect(fixture.save()).resolves.toBeUndefined();
      expect(takeRaidScreenshotHandoff()).toBeUndefined();
    } finally {
      fixture.close();
    }
  });
});
