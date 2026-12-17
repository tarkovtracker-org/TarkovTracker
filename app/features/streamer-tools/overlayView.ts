import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  type OverlayLayout,
  type OverlaySize,
  type StreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
/** Origin used without a browser window: the configured app URL without its trailing slash. */
export const resolveConfiguredAppOrigin = (configured: unknown): string =>
  typeof configured === 'string' && configured.trim().length > 0
    ? configured.replace(/\/$/, '')
    : '';
type OverlayColorGroup = 'border' | 'card' | 'track';
const COLOR_GROUP_KEYS = {
  border: ['borderColor', 'borderOpacity'],
  card: ['cardColor', 'cardOpacity'],
  track: ['trackColor', 'trackOpacity'],
} as const;
/** True when a group's normalized color or opacity differs from its default. */
export const hasCustomColorGroup = (
  settings: StreamerToolsSettings,
  group: OverlayColorGroup
): boolean => {
  const [colorKey, opacityKey] = COLOR_GROUP_KEYS[group];
  return (
    settings[colorKey] !== DEFAULT_STREAMER_TOOLS_SETTINGS[colorKey] ||
    settings[opacityKey] !== DEFAULT_STREAMER_TOOLS_SETTINGS[opacityKey]
  );
};
type OverlayQueryEntry = readonly [name: string, value: string];
type OverlayQueryEntries = (settings: StreamerToolsSettings) => OverlayQueryEntry[];
const OVERLAY_LABEL_MAX_LENGTH = 60;
const flag = (enabled: boolean): string => (enabled ? '1' : '0');
const includeWhen = (condition: boolean, entries: OverlayQueryEntry[]): OverlayQueryEntry[] =>
  condition ? entries : [];
const labelEntries: OverlayQueryEntries = (settings) => {
  const label = settings.customLabel.trim().slice(0, OVERLAY_LABEL_MAX_LENGTH);
  return includeWhen(label.length > 0, [['label', label]]);
};
const colorGroupEntries =
  (group: OverlayColorGroup): OverlayQueryEntries =>
  (settings) => {
    const [colorKey, opacityKey] = COLOR_GROUP_KEYS[group];
    return includeWhen(hasCustomColorGroup(settings, group), [
      [colorKey, settings[colorKey]],
      [opacityKey, String(settings[opacityKey])],
    ]);
  };
/** Optional parameters in link order; each is omitted while its setting needs no override. */
const OPTIONAL_QUERY_ENTRIES: readonly OverlayQueryEntries[] = [
  (settings) =>
    includeWhen(settings.accent === 'custom', [['accentColor', settings.customAccentColor]]),
  (settings) => includeWhen(settings.background === 'transparent', [['transparent', '1']]),
  (settings) =>
    includeWhen(settings.background === 'custom', [
      ['bgColor', settings.customBackgroundColor],
      ['bgOpacity', String(settings.customBackgroundOpacity)],
    ]),
  (settings) =>
    includeWhen(settings.resolution === 'custom', [['scale', String(settings.customScalePercent)]]),
  labelEntries,
  (settings) =>
    includeWhen(settings.font !== DEFAULT_STREAMER_TOOLS_SETTINGS.font, [['font', settings.font]]),
  (settings) => includeWhen(!settings.showTitle, [['showTitle', '0']]),
  (settings) =>
    includeWhen(settings.textColor !== DEFAULT_STREAMER_TOOLS_SETTINGS.textColor, [
      ['textColor', settings.textColor],
    ]),
  colorGroupEntries('card'),
  colorGroupEntries('border'),
  colorGroupEntries('track'),
];
/**
 * Appends the overlay query for normalized settings to `baseUrl`. The overlay page and saved
 * browser sources depend on this format: base parameters first, then the optional ones in order.
 */
export const buildOverlayUrl = (baseUrl: string, settings: StreamerToolsSettings): string => {
  const query = new URLSearchParams({
    accent: settings.accent,
    align: settings.align,
    bg: settings.background,
    container: settings.container,
    interval: String(settings.intervalMs),
    layout: settings.layout,
    metric: settings.metric,
    resolution: settings.resolution,
    showPercent: flag(settings.showPercent),
    showRemaining: flag(settings.showRemaining),
    size: settings.size,
  });
  for (const entriesFor of OPTIONAL_QUERY_ENTRIES) {
    for (const [name, value] of entriesFor(settings)) query.set(name, value);
  }
  return `${baseUrl}?${query.toString()}`;
};
const PREVIEW_BASE_HEIGHTS: Record<OverlayLayout, { single: number; summary: number }> = {
  card: { single: 200, summary: 280 },
  minimal: { single: 80, summary: 120 },
  text: { single: 60, summary: 100 },
};
const PREVIEW_SIZE_MULTIPLIERS: Partial<Record<OverlaySize, number>> = { lg: 1.2, sm: 0.8 };
const PREVIEW_FRAME_PADDING_PX = 24;
const previewBaseHeight = (settings: StreamerToolsSettings): number => {
  const heights = PREVIEW_BASE_HEIGHTS[settings.layout] ?? PREVIEW_BASE_HEIGHTS.card;
  return settings.metric === 'summary' ? heights.summary : heights.single;
};
const previewResolutionScale = (settings: StreamerToolsSettings): number => {
  if (settings.resolution === 'custom') return settings.customScalePercent / 100;
  return settings.resolution === '1440p' ? 4 / 3 : 1;
};
/** Height of the self-contained preview frame for normalized settings, in whole pixels. */
export const calculateSelfContainedPreviewHeight = (settings: StreamerToolsSettings): number =>
  Math.round(
    previewBaseHeight(settings) *
      previewResolutionScale(settings) *
      (PREVIEW_SIZE_MULTIPLIERS[settings.size] ?? 1) +
      PREVIEW_FRAME_PADDING_PX
  );
