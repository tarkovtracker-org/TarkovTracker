import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPwaStateForTests, setPwaReloadHandlerForTests, usePwa } from '@/composables/usePwa';
import PwaUpdateBanner from '@/shell/PwaUpdateBanner.vue';
import {
  acknowledgeStartupSync,
  recordLocalSave,
  recordLocalSavePending,
  resetCloudSaveStatus,
} from '@/stores/tarkov/progressSaveStatus';
const BANNER = '[data-testid="pwa-update-banner"]';
const RELOAD = '[data-testid="pwa-update-reload"]';
const BACKUP = '[data-testid="pwa-update-backup-link"]';
const DISMISS = '[data-testid="pwa-update-dismiss"]';
describe('PwaUpdateBanner', () => {
  beforeEach(() => {
    resetPwaStateForTests();
    acknowledgeStartupSync();
    resetCloudSaveStatus();
  });
  afterEach(() => {
    resetPwaStateForTests();
    acknowledgeStartupSync();
    resetCloudSaveStatus();
  });
  it('stays hidden until an update is available inside a polite live region', async () => {
    const wrapper = await mountSuspended(PwaUpdateBanner);
    expect(wrapper.find(BANNER).exists()).toBe(false);
    expect(wrapper.get('[data-testid="pwa-update-banner-region"]').attributes('role')).toBe(
      'status'
    );
  });
  it('shows update banner, triggers SKIP_WAITING on reload, and restores focus on dismiss', async () => {
    const main = document.createElement('main');
    main.id = 'main-content';
    main.tabIndex = -1;
    document.body.appendChild(main);
    try {
      const pwa = usePwa();
      const postMessage = vi.fn();
      pwa.setRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration);
      const wrapper = await mountSuspended(PwaUpdateBanner);
      expect(wrapper.find(BANNER).exists()).toBe(true);
      expect(wrapper.find(BACKUP).exists()).toBe(false);
      await wrapper.get(RELOAD).trigger('click');
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      await wrapper.get(DISMISS).trigger('click');
      expect(wrapper.find(BANNER).exists()).toBe(false);
      expect(document.activeElement).toBe(main);
    } finally {
      main.remove();
    }
  });
  it('warns and disables reload when unsaved progress exists, then clears once saved', async () => {
    const pwa = usePwa();
    const reload = vi.fn();
    setPwaReloadHandlerForTests(reload);
    const postMessage = vi.fn();
    pwa.setRegistration({ waiting: { postMessage } } as unknown as ServiceWorkerRegistration);
    recordLocalSavePending(false);
    const wrapper = await mountSuspended(PwaUpdateBanner);
    expect(wrapper.get(BANNER).text()).toContain('unsaved');
    const actionIds = wrapper
      .findAll('[data-testid="pwa-update-backup-link"], [data-testid="pwa-update-reload"]')
      .map((node) => node.attributes('data-testid'));
    expect(actionIds).toEqual(['pwa-update-backup-link', 'pwa-update-reload']);
    expect(wrapper.get(RELOAD).attributes('disabled')).toBeDefined();
    expect(wrapper.get(BACKUP).attributes('href')).toBe('/settings#backup-restore');
    await wrapper.get(RELOAD).trigger('click');
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    recordLocalSave(true);
    await wrapper.vm.$nextTick();
    expect(wrapper.find(BACKUP).exists()).toBe(false);
    expect(wrapper.get(RELOAD).attributes('disabled')).toBeUndefined();
  });
});
