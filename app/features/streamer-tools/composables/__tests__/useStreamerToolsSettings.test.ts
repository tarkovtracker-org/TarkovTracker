import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  normalizeEditedStreamerToolsSettings,
  sanitizeHexColor,
  sanitizeStreamerToolsSettings,
  type StreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
describe('normalizeEditedStreamerToolsSettings', () => {
  const edit = (changes: Record<string, unknown>) =>
    normalizeEditedStreamerToolsSettings({
      ...DEFAULT_STREAMER_TOOLS_SETTINGS,
      ...changes,
    } as StreamerToolsSettings);
  it('keeps choices, toggles, and the raw label while normalizing a copy', () => {
    const edited = {
      ...DEFAULT_STREAMER_TOOLS_SETTINGS,
      accent: 'custom',
      customLabel: '  raw label  ',
      mode: 'pve',
      showTitle: false,
      textColor: '#ABCDEF',
    } as const;
    const normalized = normalizeEditedStreamerToolsSettings(edited);
    expect(normalized).toEqual({ ...edited, textColor: '#abcdef' });
    expect(normalized).not.toBe(edited);
    expect(edited.textColor).toBe('#ABCDEF');
  });
  it.each([
    'borderColor',
    'cardColor',
    'customAccentColor',
    'customBackgroundColor',
    'textColor',
    'trackColor',
  ] as const)('normalizes %s or falls back to its default', (key) => {
    expect(edit({ [key]: ' #A1B2C3 ' })[key]).toBe('#a1b2c3');
    expect(edit({ [key]: '#abc' })[key]).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS[key]);
    expect(edit({ [key]: 7 })[key]).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS[key]);
  });
  it.each(['borderOpacity', 'cardOpacity', 'customBackgroundOpacity', 'trackOpacity'] as const)(
    'rounds and clamps %s to 0-100 without coercing other types',
    (key) => {
      expect(edit({ [key]: 33.5 })[key]).toBe(34);
      expect(edit({ [key]: 120 })[key]).toBe(100);
      expect(edit({ [key]: -3 })[key]).toBe(0);
      expect(edit({ [key]: Number.NaN })[key]).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS[key]);
      expect(edit({ [key]: '40' })[key]).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS[key]);
    }
  );
  it('rounds and clamps the custom scale to 50-250 without coercing other types', () => {
    expect(edit({ customScalePercent: 137.6 }).customScalePercent).toBe(138);
    expect(edit({ customScalePercent: 49.4 }).customScalePercent).toBe(50);
    expect(edit({ customScalePercent: 300 }).customScalePercent).toBe(250);
    expect(edit({ customScalePercent: Number.NEGATIVE_INFINITY }).customScalePercent).toBe(100);
    expect(edit({ customScalePercent: '120' }).customScalePercent).toBe(100);
  });
});
describe('useStreamerToolsSettings', () => {
  it('sanitizes invalid settings values to defaults', () => {
    const sanitized = sanitizeStreamerToolsSettings({
      accent: 'invalid',
      borderColor: '#zzzzzz',
      cardOpacity: 500,
      customScalePercent: -10,
      mode: 'invalid',
    });
    expect(sanitized.accent).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS.accent);
    expect(sanitized.mode).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS.mode);
    expect(sanitized.borderColor).toBe(DEFAULT_STREAMER_TOOLS_SETTINGS.borderColor);
    expect(sanitized.cardOpacity).toBe(100);
    expect(sanitized.customScalePercent).toBe(50);
  });
  it('normalizes valid hex colors and rejects invalid values', () => {
    expect(sanitizeHexColor(' #AABBCC ', '#000000')).toBe('#aabbcc');
    expect(sanitizeHexColor('red', '#000000')).toBe('#000000');
  });
  it('returns a fresh copy of the defaults for a non-object value', () => {
    const sanitized = sanitizeStreamerToolsSettings(null);
    expect(sanitized).toEqual(DEFAULT_STREAMER_TOOLS_SETTINGS);
    expect(sanitized).not.toBe(DEFAULT_STREAMER_TOOLS_SETTINGS);
  });
  it.each<[unknown, number]>([
    ['120', 120],
    [49.5, 50],
    [251, 250],
    [null, 50],
    ['abc', 100],
    [undefined, 100],
  ])('coerces a saved custom scale of %o to %i', (customScalePercent, expected) => {
    expect(sanitizeStreamerToolsSettings({ customScalePercent }).customScalePercent).toBe(expected);
  });
  it.each<[unknown, number]>([
    ['40', 40],
    [100.6, 100],
    [-1, 0],
    [null, 0],
    [true, 1],
    [undefined, 88],
    ['abc', 88],
  ])('coerces a saved custom background opacity of %o to %i', (value, expected) => {
    expect(sanitizeStreamerToolsSettings({ customBackgroundOpacity: value })).toMatchObject({
      customBackgroundOpacity: expected,
    });
  });
  it.each<[unknown, number]>([
    ['30', 30],
    [12.5, 13],
    [Number.POSITIVE_INFINITY, 12],
    [{}, 12],
  ])('coerces a saved border opacity of %o to %i', (borderOpacity, expected) => {
    expect(sanitizeStreamerToolsSettings({ borderOpacity }).borderOpacity).toBe(expected);
  });
  it.each<[unknown, string]>([
    [' #ABCDEF ', '#abcdef'],
    ['#abc', '#0f172a'],
    [5, '#0f172a'],
  ])('sanitizes a saved custom background color of %o to %s', (value, expected) => {
    expect(sanitizeStreamerToolsSettings({ customBackgroundColor: value })).toMatchObject({
      customBackgroundColor: expected,
    });
  });
  it.each(['showPercent', 'showRemaining', 'showTitle'] as const)(
    'keeps only a saved boolean %s',
    (key) => {
      expect(sanitizeStreamerToolsSettings({ [key]: false })[key]).toBe(false);
      expect(sanitizeStreamerToolsSettings({ [key]: 'false' })[key]).toBe(true);
      expect(sanitizeStreamerToolsSettings({ [key]: 0 })[key]).toBe(true);
    }
  );
});
