import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  sanitizeHexColor,
  sanitizeStreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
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
});
