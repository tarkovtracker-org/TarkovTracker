// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, ref, watch, type Ref } from 'vue';
import { useStreamerToolsOverlay } from '@/features/streamer-tools/composables/useStreamerToolsOverlay';
import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  sanitizeStreamerToolsSettings,
  type StreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
type StreamerToolsOverlay = ReturnType<typeof useStreamerToolsOverlay>;
const { supabaseUser, persistedSettings } = vi.hoisted(() => ({
  supabaseUser: { loggedIn: true, id: 'user-1' as string | null },
  persistedSettings: { current: null as Ref<StreamerToolsSettings> | null },
}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, fallback?: string) => fallback ?? key,
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: supabaseUser, client: {} } }));
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { appUrl: 'https://cfg.example/' } }));
vi.mock(
  '@/features/streamer-tools/composables/useStreamerToolsSettings',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('@/features/streamer-tools/composables/useStreamerToolsSettings')
      >();
    return { ...actual, usePersistedStreamerToolsSettings: () => persistedSettings.current };
  }
);
vi.mock('@/utils/profileVisibility', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/profileVisibility')>();
  return {
    ...actual,
    loadCurrentProfileVisibility: vi.fn(async () => ({
      current: true,
      error: null,
      visibility: { pvp: true, pve: true, seasonal: true },
    })),
  };
});
const ORIGIN = window.location.origin;
const DEFAULT_QUERY =
  'accent=kappa&align=bottom-left&bg=transparent&container=canvas&interval=60000&layout=card' +
  '&metric=tasks&resolution=1080p&showPercent=1&showRemaining=1&size=md';
const CUSTOM_ACCENT_QUERY = DEFAULT_QUERY.replace('accent=kappa', 'accent=custom');
const CUSTOM_BACKGROUND_QUERY = DEFAULT_QUERY.replace('bg=transparent', 'bg=custom');
const CUSTOM_SCALE_QUERY = DEFAULT_QUERY.replace('resolution=1080p', 'resolution=custom');
const mountOverlay = async (settings: Partial<StreamerToolsSettings> = {}) => {
  const persisted = ref(sanitizeStreamerToolsSettings(settings));
  persistedSettings.current = persisted;
  const saves: StreamerToolsSettings[] = [];
  watch(persisted, (value) => saves.push(value), { flush: 'sync' });
  let overlay!: StreamerToolsOverlay;
  const wrapper = mount(
    defineComponent({
      setup() {
        overlay = useStreamerToolsOverlay();
        return () => null;
      },
    })
  );
  await flushPromises();
  return { overlay, saves, wrapper };
};
afterEach(() => {
  vi.useRealTimers();
  supabaseUser.loggedIn = true;
  supabaseUser.id = 'user-1';
});
describe('overlayUrl', () => {
  it.each<[string, (overlay: StreamerToolsOverlay) => void, string, string?]>([
    ['uses only the base parameters and transparency for defaults', () => {}, '&transparent=1'],
    [
      'adds a normalized custom accent color',
      (overlay) => {
        overlay.selectedAccent.value = 'custom';
        overlay.customAccentColor.value = ' #ABCDEF ';
      },
      '&accentColor=%23abcdef&transparent=1',
      CUSTOM_ACCENT_QUERY,
    ],
    [
      'falls back to the default custom accent for an invalid color',
      (overlay) => {
        overlay.selectedAccent.value = 'custom';
        overlay.customAccentColor.value = 'red';
      },
      '&accentColor=%23e61919&transparent=1',
      CUSTOM_ACCENT_QUERY,
    ],
    [
      'adds the custom background color and clamped opacity instead of transparency',
      (overlay) => {
        overlay.selectedBackground.value = 'custom';
        overlay.customBackgroundColor.value = '#ABCDEF';
        overlay.customBackgroundOpacity.value = 150;
      },
      '&bgColor=%23abcdef&bgOpacity=100',
      CUSTOM_BACKGROUND_QUERY,
    ],
    [
      'falls back to default custom background values when they are invalid',
      (overlay) => {
        overlay.selectedBackground.value = 'custom';
        overlay.customBackgroundColor.value = 'nope';
        overlay.customBackgroundOpacity.value = Number.NaN;
      },
      '&bgColor=%230f172a&bgOpacity=88',
      CUSTOM_BACKGROUND_QUERY,
    ],
    [
      'adds the rounded custom scale',
      (overlay) => {
        overlay.selectedResolution.value = 'custom';
        overlay.customScalePercent.value = 137.6;
      },
      '&transparent=1&scale=138',
      CUSTOM_SCALE_QUERY,
    ],
    [
      'clamps the custom scale to its range',
      (overlay) => {
        overlay.selectedResolution.value = 'custom';
        overlay.customScalePercent.value = 49.4;
      },
      '&transparent=1&scale=50',
      CUSTOM_SCALE_QUERY,
    ],
    [
      'adds a trimmed, encoded custom label',
      (overlay) => {
        overlay.customLabel.value = '  Kappa & me  ';
      },
      '&transparent=1&label=Kappa+%26+me',
    ],
    [
      'omits a whitespace-only custom label',
      (overlay) => {
        overlay.customLabel.value = '   ';
      },
      '&transparent=1',
    ],
    [
      'truncates the trimmed custom label to 60 characters',
      (overlay) => {
        overlay.customLabel.value = ` ${'a'.repeat(70)}`;
      },
      `&transparent=1&label=${'a'.repeat(60)}`,
    ],
    [
      'adds a non-default font',
      (overlay) => {
        overlay.selectedFont.value = 'roboto-mono';
      },
      '&transparent=1&font=roboto-mono',
    ],
    [
      'adds a hidden title flag',
      (overlay) => {
        overlay.showTitle.value = false;
      },
      '&transparent=1&showTitle=0',
    ],
    [
      'adds a normalized non-default text color',
      (overlay) => {
        overlay.textColor.value = '#ABCDEF';
      },
      '&transparent=1&textColor=%23abcdef',
    ],
    [
      'omits an invalid text color that falls back to the default',
      (overlay) => {
        overlay.textColor.value = 'white';
      },
      '&transparent=1',
    ],
    [
      'omits card values that normalize to the defaults',
      (overlay) => {
        overlay.cardOpacity.value = 45.4;
        overlay.cardColor.value = '#0F172A';
      },
      '&transparent=1',
    ],
    [
      'adds both card values when only the rounded card opacity changes',
      (overlay) => {
        overlay.cardOpacity.value = 60.5;
      },
      '&transparent=1&cardColor=%230f172a&cardOpacity=61',
    ],
    [
      'adds both border values when only the border color changes',
      (overlay) => {
        overlay.borderColor.value = '#000000';
      },
      '&transparent=1&borderColor=%23000000&borderOpacity=12',
    ],
    [
      'adds both track values when only the track opacity changes',
      (overlay) => {
        overlay.trackOpacity.value = -5;
      },
      '&transparent=1&trackColor=%2394a3b8&trackOpacity=0',
    ],
  ])('%s', async (_name, configure, optionalQuery, baseQuery = DEFAULT_QUERY) => {
    const { overlay } = await mountOverlay();
    configure(overlay);
    expect(overlay.overlayUrl.value).toBe(
      `${ORIGIN}/overlay/kappa/user-1/pvp?${baseQuery}${optionalQuery}`
    );
  });
  it('orders every parameter the same way when all options are set', async () => {
    const { overlay } = await mountOverlay({
      accent: 'custom',
      align: 'top-right',
      background: 'custom',
      borderColor: '#000000',
      borderOpacity: 50,
      cardColor: '#111111',
      cardOpacity: 30,
      container: 'self-contained',
      customAccentColor: '#123abc',
      customBackgroundColor: '#abcdef',
      customBackgroundOpacity: 37,
      customLabel: 'Label',
      customScalePercent: 137,
      font: 'inter',
      intervalMs: 300000,
      layout: 'text',
      metric: 'summary',
      mode: 'pve',
      resolution: 'custom',
      showPercent: false,
      showRemaining: false,
      showTitle: false,
      size: 'lg',
      textColor: '#fefefe',
      trackColor: '#222222',
      trackOpacity: 21,
    });
    expect(overlay.overlayUrl.value).toBe(
      `${ORIGIN}/overlay/kappa/user-1/pve?accent=custom&align=top-right&bg=custom` +
        '&container=self-contained&interval=300000&layout=text&metric=summary&resolution=custom' +
        '&showPercent=0&showRemaining=0&size=lg&accentColor=%23123abc&bgColor=%23abcdef' +
        '&bgOpacity=37&scale=137&label=Label&font=inter&showTitle=0&textColor=%23fefefe' +
        '&cardColor=%23111111&cardOpacity=30&borderColor=%23000000&borderOpacity=50' +
        '&trackColor=%23222222&trackOpacity=21'
    );
    expect(overlay.apiUrl.value).toBe(`${ORIGIN}/api/streamer/user-1/pve/kappa`);
  });
  it('follows the selected game mode in the overlay path', async () => {
    const { overlay } = await mountOverlay();
    overlay.selectedMode.value = 'seasonal';
    expect(overlay.overlayUrl.value).toBe(
      `${ORIGIN}/overlay/kappa/user-1/seasonal?${DEFAULT_QUERY}&transparent=1`
    );
  });
  it('returns empty links without a signed-in user id', async () => {
    supabaseUser.loggedIn = false;
    supabaseUser.id = null;
    const { overlay } = await mountOverlay();
    expect(overlay.overlayUrl.value).toBe('');
    expect(overlay.apiUrl.value).toBe('');
  });
});
describe('selfContainedPreviewHeight', () => {
  it.each<[Partial<StreamerToolsSettings>, number]>([
    [{ layout: 'card', metric: 'tasks', resolution: '1080p', size: 'md' }, 224],
    [{ layout: 'card', metric: 'summary', resolution: '1080p', size: 'md' }, 304],
    [{ layout: 'minimal', metric: 'tasks', resolution: '1080p', size: 'md' }, 104],
    [{ layout: 'minimal', metric: 'summary', resolution: '1080p', size: 'md' }, 144],
    [{ layout: 'text', metric: 'items', resolution: '1080p', size: 'md' }, 84],
    [{ layout: 'text', metric: 'summary', resolution: '1080p', size: 'md' }, 124],
    [{ layout: 'card', metric: 'tasks', resolution: '1440p', size: 'md' }, 291],
    [{ layout: 'card', metric: 'tasks', resolution: '1080p', size: 'sm' }, 184],
    [{ layout: 'card', metric: 'tasks', resolution: '1080p', size: 'lg' }, 264],
    [{ layout: 'minimal', metric: 'items', resolution: '1440p', size: 'sm' }, 109],
    [
      {
        layout: 'text',
        metric: 'summary',
        resolution: 'custom',
        customScalePercent: 137,
        size: 'lg',
      },
      188,
    ],
    [
      {
        layout: 'card',
        metric: 'summary',
        resolution: 'custom',
        customScalePercent: 250,
        size: 'sm',
      },
      584,
    ],
    [{ layout: 'card', metric: 'tasks', resolution: '1440p', customScalePercent: 200 }, 291],
  ])('sizes %o to %i pixels', async (settings, expected) => {
    const { overlay } = await mountOverlay(settings);
    expect(overlay.selfContainedPreviewHeight.value).toBe(expected);
  });
  it.each<[number, number]>([
    [49.4, 124],
    [300, 524],
    [Number.NaN, 224],
  ])('normalizes an edited custom scale of %d', async (scale, expected) => {
    const { overlay } = await mountOverlay({ resolution: 'custom' });
    overlay.customScalePercent.value = scale;
    expect(overlay.selfContainedPreviewHeight.value).toBe(expected);
  });
});
describe('normalized editor values', () => {
  it('exposes clamped opacities, scale, and non-default flags', async () => {
    const { overlay } = await mountOverlay();
    expect(overlay.isNonDefaultCardColor.value).toBe(false);
    overlay.customBackgroundOpacity.value = 12.5;
    overlay.customScalePercent.value = 999;
    overlay.cardOpacity.value = 101;
    overlay.borderOpacity.value = Number.POSITIVE_INFINITY;
    overlay.trackOpacity.value = 3.2;
    overlay.textColor.value = '#FFFFFF';
    overlay.selectedFont.value = 'inter';
    expect(overlay.normalizedCustomBackgroundOpacity.value).toBe(13);
    expect(overlay.normalizedCustomScalePercent.value).toBe(250);
    expect(overlay.normalizedCardOpacity.value).toBe(100);
    expect(overlay.normalizedBorderOpacity.value).toBe(12);
    expect(overlay.normalizedTrackOpacity.value).toBe(3);
    expect(overlay.isNonDefaultTextColor.value).toBe(false);
    expect(overlay.isNonDefaultCardColor.value).toBe(true);
    expect(overlay.isNonDefaultBorderColor.value).toBe(false);
    expect(overlay.isNonDefaultTrackColor.value).toBe(true);
    expect(overlay.isNonDefaultFont.value).toBe(true);
  });
});
describe('saved settings', () => {
  it('starts every editor value from the saved settings', async () => {
    const { overlay } = await mountOverlay({ intervalMs: 120000, layout: 'text', mode: 'pve' });
    expect(overlay.intervalMs.value).toBe(120000);
    expect(overlay.selectedLayout.value).toBe('text');
    expect(overlay.selectedMode.value).toBe('pve');
    expect(overlay.customLabel.value).toBe('');
  });
  it('saves normalized settings once after edits settle', async () => {
    const { overlay, saves } = await mountOverlay();
    vi.useFakeTimers();
    overlay.customAccentColor.value = ' #ABCDEF ';
    await nextTick();
    vi.advanceTimersByTime(200);
    overlay.cardOpacity.value = 150;
    overlay.customLabel.value = `  ${'b'.repeat(70)}`;
    await nextTick();
    vi.advanceTimersByTime(399);
    expect(saves).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(saves).toHaveLength(1);
    expect(JSON.stringify(saves[0])).toBe(
      JSON.stringify({
        ...DEFAULT_STREAMER_TOOLS_SETTINGS,
        cardOpacity: 100,
        customAccentColor: '#abcdef',
        customLabel: `  ${'b'.repeat(58)}`,
      })
    );
  });
  it('saves pending edits immediately when the editor unmounts', async () => {
    const { overlay, saves, wrapper } = await mountOverlay();
    vi.useFakeTimers();
    overlay.selectedLayout.value = 'minimal';
    await nextTick();
    wrapper.unmount();
    expect(saves).toEqual([{ ...DEFAULT_STREAMER_TOOLS_SETTINGS, layout: 'minimal' }]);
    vi.advanceTimersByTime(400);
    expect(saves).toHaveLength(1);
  });
  it('does not save on unmount without pending edits', async () => {
    const { saves, wrapper } = await mountOverlay();
    wrapper.unmount();
    expect(saves).toHaveLength(0);
  });
  it('restores every setting to its default and saves the defaults once', async () => {
    const { overlay, saves } = await mountOverlay({
      accent: 'custom',
      cardColor: '#111111',
      customLabel: 'Label',
      layout: 'text',
      mode: 'pve',
      showTitle: false,
    });
    vi.useFakeTimers();
    overlay.resetSettings();
    expect(overlay.selectedAccent.value).toBe('kappa');
    expect(overlay.cardColor.value).toBe('#0f172a');
    expect(overlay.customLabel.value).toBe('');
    expect(overlay.selectedLayout.value).toBe('card');
    expect(overlay.selectedMode.value).toBe('pvp');
    expect(overlay.showTitle.value).toBe(true);
    await nextTick();
    vi.advanceTimersByTime(400);
    expect(saves).toEqual([DEFAULT_STREAMER_TOOLS_SETTINGS]);
  });
});
