import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetPwaStateForTests,
  setPwaReloadHandlerForTests,
  usePwa,
  type BeforeInstallPromptEvent,
} from '@/composables/usePwa';
import {
  acknowledgeStartupSync,
  recordLocalSavePending,
  resetCloudSaveStatus,
} from '@/stores/tarkov/progressSaveStatus';
function makeInstallEvent(outcome: 'accepted' | 'dismissed') {
  const preventDefault = vi.fn();
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = {
    preventDefault,
    prompt,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  } as unknown as BeforeInstallPromptEvent;
  return { event, preventDefault, prompt };
}
function makeRegistration(postMessage = vi.fn()) {
  const waiting = { postMessage } as unknown as ServiceWorker;
  return { waiting, postMessage };
}
describe('usePwa', () => {
  const listeners = new Map<string, Array<() => void>>();
  beforeEach(() => {
    resetPwaStateForTests();
    acknowledgeStartupSync();
    resetCloudSaveStatus();
    listeners.clear();
    Object.defineProperty(globalThis.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        addEventListener: (event: string, cb: () => void) => {
          listeners.set(event, [...(listeners.get(event) ?? []), cb]);
        },
      },
    });
  });
  afterEach(() => {
    resetPwaStateForTests();
    acknowledgeStartupSync();
    resetCloudSaveStatus();
  });
  it('tracks installability via beforeinstallprompt and clears prompt after acceptance', async () => {
    const pwa = usePwa();
    expect(pwa.canInstall.value).toBe(false);
    const { event, preventDefault, prompt } = makeInstallEvent('accepted');
    pwa.handleBeforeInstallPrompt(event);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(pwa.canInstall.value).toBe(true);
    const outcome = await pwa.promptInstall();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(pwa.canInstall.value).toBe(false);
  });
  it('refuses to activate waiting SW or reload when unsaved progress exists', () => {
    const pwa = usePwa();
    const reload = vi.fn();
    setPwaReloadHandlerForTests(reload);
    const { waiting, postMessage } = makeRegistration();
    pwa.setRegistration({ waiting } as unknown as ServiceWorkerRegistration);
    recordLocalSavePending(false);
    expect(pwa.applyUpdate()).toBe('blocked_unsaved');
    expect(pwa.updateBlockedByUnsaved.value).toBe(true);
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
  it('posts SKIP_WAITING and reloads once on controllerchange when safe', () => {
    const pwa = usePwa();
    const reload = vi.fn();
    setPwaReloadHandlerForTests(reload);
    const { waiting, postMessage } = makeRegistration();
    pwa.setRegistration({ waiting } as unknown as ServiceWorkerRegistration);
    expect(pwa.showUpdateBanner.value).toBe(true);
    expect(pwa.applyUpdate()).toBe('reloading');
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    for (const cb of listeners.get('controllerchange') ?? []) cb();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
