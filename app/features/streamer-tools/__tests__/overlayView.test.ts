import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  type StreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
import {
  buildOverlayUrl,
  calculateSelfContainedPreviewHeight,
  hasCustomColorGroup,
  resolveConfiguredAppOrigin,
} from '@/features/streamer-tools/overlayView';
const settingsWith = (changes: Partial<StreamerToolsSettings>): StreamerToolsSettings => ({
  ...DEFAULT_STREAMER_TOOLS_SETTINGS,
  ...changes,
});
const DEFAULT_QUERY =
  'accent=kappa&align=bottom-left&bg=transparent&container=canvas&interval=60000&layout=card' +
  '&metric=tasks&resolution=1080p&showPercent=1&showRemaining=1&size=md';
describe('resolveConfiguredAppOrigin', () => {
  it.each<[unknown, string]>([
    ['https://tarkovtracker.org/', 'https://tarkovtracker.org'],
    ['https://tarkovtracker.org', 'https://tarkovtracker.org'],
    ['https://tarkovtracker.org//', 'https://tarkovtracker.org/'],
    ['   ', ''],
    ['', ''],
    [undefined, ''],
    [42, ''],
  ])('resolves %o to %o', (configured, expected) => {
    expect(resolveConfiguredAppOrigin(configured)).toBe(expected);
  });
});
describe('hasCustomColorGroup', () => {
  it.each([
    ['card', 'cardColor', 'cardOpacity'],
    ['border', 'borderColor', 'borderOpacity'],
    ['track', 'trackColor', 'trackOpacity'],
  ] as const)('detects a changed %s color or opacity', (group, colorKey, opacityKey) => {
    expect(hasCustomColorGroup(DEFAULT_STREAMER_TOOLS_SETTINGS, group)).toBe(false);
    expect(hasCustomColorGroup(settingsWith({ [colorKey]: '#010203' }), group)).toBe(true);
    expect(hasCustomColorGroup(settingsWith({ [opacityKey]: 99 }), group)).toBe(true);
  });
});
describe('buildOverlayUrl', () => {
  it.each<[string, Partial<StreamerToolsSettings>, string]>([
    ['marks the default background transparent', {}, `${DEFAULT_QUERY}&transparent=1`],
    [
      'sends flags as 0 and 1',
      { showPercent: false, showRemaining: true },
      `${DEFAULT_QUERY.replace('showPercent=1', 'showPercent=0')}&transparent=1`,
    ],
    [
      'sends a custom background instead of transparency',
      { background: 'custom', customBackgroundColor: '#123456', customBackgroundOpacity: 5 },
      `${DEFAULT_QUERY.replace('bg=transparent', 'bg=custom')}&bgColor=%23123456&bgOpacity=5`,
    ],
    [
      'sends the trimmed label, encoded and cut to 60 characters',
      { customLabel: `  ${'é'.repeat(61)}  ` },
      `${DEFAULT_QUERY}&transparent=1&label=${'%C3%A9'.repeat(60)}`,
    ],
    ['omits an empty label', { customLabel: ' \t ' }, `${DEFAULT_QUERY}&transparent=1`],
    [
      'sends hidden titles, fonts, and text colors only when they differ from the defaults',
      { font: 'oswald', showTitle: false, textColor: '#000000' },
      `${DEFAULT_QUERY}&transparent=1&font=oswald&showTitle=0&textColor=%23000000`,
    ],
    [
      'sends each changed color group with its opacity',
      { cardOpacity: 0, trackColor: '#ffffff' },
      `${DEFAULT_QUERY}&transparent=1&cardColor=%230f172a&cardOpacity=0` +
        '&trackColor=%23ffffff&trackOpacity=20',
    ],
  ])('%s', (_name, changes, expectedQuery) => {
    expect(buildOverlayUrl('https://x.test/overlay', settingsWith(changes))).toBe(
      `https://x.test/overlay?${expectedQuery}`
    );
  });
});
describe('calculateSelfContainedPreviewHeight', () => {
  it.each<[Partial<StreamerToolsSettings>, number]>([
    [{}, 224],
    [{ metric: 'summary' }, 304],
    [{ layout: 'minimal', metric: 'items' }, 104],
    [{ layout: 'text', metric: 'summary' }, 124],
    [{ resolution: '1440p' }, 291],
    [{ resolution: 'custom', customScalePercent: 75 }, 174],
    [{ resolution: '1440p', customScalePercent: 75 }, 291],
    [{ size: 'sm' }, 184],
    [{ size: 'lg', layout: 'minimal', metric: 'summary' }, 168],
    [{ layout: 'unknown' as StreamerToolsSettings['layout'] }, 224],
    [{ size: 'unknown' as StreamerToolsSettings['size'] }, 224],
  ])('sizes %o to %i pixels', (changes, expected) => {
    expect(calculateSelfContainedPreviewHeight(settingsWith(changes))).toBe(expected);
  });
});
