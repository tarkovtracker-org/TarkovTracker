import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, ref } from 'vue';
import { useSetupStepAnalytics } from '@/composables/useProgressImportAnalytics';
import { googleAnalyticsReady } from '@/composables/useSupporterFunnelAnalytics';
import type { SetupPath, SetupStep } from '@/features/setup/useSetupCheckpoint';
describe('guided setup analytics', () => {
  afterEach(() => {
    googleAnalyticsReady.value = false;
    vi.unstubAllGlobals();
  });
  it('reports the resumed step when analytics is ready and records subsequent navigation', async () => {
    const step = ref<SetupStep>('eft-logs');
    const path = ref<SetupPath>('import');
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    const wrapper = mount(
      defineComponent({
        setup() {
          useSetupStepAnalytics(step, path);
          return () => null;
        },
      })
    );
    expect(gtag).not.toHaveBeenCalled();
    vi.stubGlobal('__ttGoogleAnalyticsReady', true);
    googleAnalyticsReady.value = true;
    await nextTick();
    step.value = 'catch-up';
    await nextTick();
    expect(gtag.mock.calls).toEqual([
      ['event', 'setup_step_view', { setup_step: 'eft-logs', setup_path: 'import' }],
      ['event', 'setup_step_view', { setup_step: 'catch-up', setup_path: 'import' }],
    ]);
    vi.stubGlobal('__ttGoogleAnalyticsReady', false);
    googleAnalyticsReady.value = false;
    step.value = 'done';
    await nextTick();
    expect(gtag).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
});
