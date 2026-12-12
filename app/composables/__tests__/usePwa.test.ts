import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetPwaStateForTests,
  setPwaReloadHandlerForTests,
  usePwa,
  type BeforeInstallPromptEvent,
} from '@/composables/usePwa';
import {
  acknowledgeStartupSync,
  recordLocalSave,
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
  it('clears deferred install prompt even when dismissed because beforeinstallprompt is one-shot', async () => {
    const pwa = usePwa();
    const { event, prompt } = makeInstallEvent('dismissed');
    pwa.handleBeforeInstallPrompt(event);
    expect(pwa.canInstall.value).toBe(true);
    const outcome = await pwa.promptInstall();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('dismissed');
    expect(pwa.canInstall.value).toBe(false);
    expect(await pwa.promptInstall()).toBe('unavailable');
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
  it('blocks reload on controllerchange if local save fails after SKIP_WAITING, then retries once saved', () => {
    const pwa = usePwa();
    const reload = vi.fn();
    setPwaReloadHandlerForTests(reload);
    const { waiting, postMessage } = makeRegistration();
    pwa.setRegistration({ waiting } as unknown as ServiceWorkerRegistration);
    expect(pwa.applyUpdate()).toBe('reloading');
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    pwa.dismissUpdate();
    expect(pwa.showUpdateBanner.value).toBe(false);
    recordLocalSavePending(false);
    recordLocalSave(false, 'quota');
    for (const cb of listeners.get('controllerchange') ?? []) cb();
    expect(reload).not.toHaveBeenCalled();
    expect(pwa.isApplyingUpdate.value).toBe(false);
    expect(pwa.updateBlockedByUnsaved.value).toBe(true);
    expect(pwa.showUpdateBanner.value).toBe(true);
    recordLocalSave(true);
    expect(pwa.updateBlockedByUnsaved.value).toBe(false);
    pwa.setRegistration({ waiting: null } as unknown as ServiceWorkerRegistration);
    expect(pwa.applyUpdate()).toBe('reloading');
    expect(pwa.updateBlockedByUnsaved.value).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('re-surfaces a dismissed banner and reloads when another tab already activated the waiting worker', () => {
    const pwa = usePwa();
    const reload = vi.fn();
    setPwaReloadHandlerForTests(reload);
    const { waiting } = makeRegistration();
    pwa.setRegistration({ waiting } as unknown as ServiceWorkerRegistration);
    pwa.dismissUpdate();
    expect(pwa.showUpdateBanner.value).toBe(false);
    pwa.setRegistration({ waiting: null } as unknown as ServiceWorkerRegistration);
    for (const cb of listeners.get('controllerchange') ?? []) cb();
    expect(reload).not.toHaveBeenCalled();
    expect(pwa.showUpdateBanner.value).toBe(true);
    expect(pwa.applyUpdate()).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
