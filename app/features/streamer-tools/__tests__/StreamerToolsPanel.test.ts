// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { shallowMount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import StreamerToolsPanel from '@/features/streamer-tools/StreamerToolsPanel.vue';
const { add } = vi.hoisted(() => ({ add: vi.fn() }));
mockNuxtImport('useToast', () => () => ({ add }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/features/streamer-tools/composables/useStreamerToolsOverlay', () => ({
  useStreamerToolsOverlay: () => ({
    isModePublic: ref(true),
    overlayUrl: ref('https://example.org/overlay'),
  }),
}));
afterEach(() => {
  vi.unstubAllGlobals();
});
it.each([
  [true, 'success', 'streamer_tools.copy_success'],
  [false, 'error', 'streamer_tools.copy_failed'],
] as const)('reports one overlay copy result when success is %s', async (success, color, title) => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  if (!success) writeText.mockRejectedValue(new Error('denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const wrapper = shallowMount(StreamerToolsPanel);
  await (wrapper.vm as unknown as { copyOverlayUrl: () => Promise<void> }).copyOverlayUrl();
  expect(writeText).toHaveBeenCalledWith('https://example.org/overlay');
  expect(add).toHaveBeenCalledExactlyOnceWith({ color, title });
  wrapper.unmount();
});
