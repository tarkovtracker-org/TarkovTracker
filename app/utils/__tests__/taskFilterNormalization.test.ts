import { describe, expect, it } from 'vitest';
import {
  getTaskSecondaryViewForPrimaryView,
  normalizeSecondaryView,
  normalizeSortMode,
} from '@/utils/taskFilterNormalization';
describe('retired Active task filter', () => {
  it('opens Available for an existing Active preference', () => {
    expect(normalizeSecondaryView('active')).toBe('available');
    expect(getTaskSecondaryViewForPrimaryView('maps', 'active')).toBe('available');
    expect(getTaskSecondaryViewForPrimaryView('graph', 'active')).toBe('all');
  });
});
describe('task sort normalization', () => {
  it('accepts direct and wrapped modes and falls back to none for invalid values', () => {
    expect(normalizeSortMode('impact')).toBe('impact');
    expect(normalizeSortMode({ value: 'level' })).toBe('level');
    expect(normalizeSortMode({ value: 'invalid' })).toBe('none');
    expect(normalizeSortMode({ value: 1 })).toBe('none');
  });
});
