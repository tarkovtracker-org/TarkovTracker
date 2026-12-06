import { describe, expect, it } from 'vitest';
import {
  getTaskSecondaryViewForPrimaryView,
  normalizeSecondaryView,
} from '@/utils/taskFilterNormalization';
describe('retired Active task filter', () => {
  it('opens Available for an existing Active preference', () => {
    expect(normalizeSecondaryView('active')).toBe('available');
    expect(getTaskSecondaryViewForPrimaryView('maps', 'active')).toBe('available');
    expect(getTaskSecondaryViewForPrimaryView('graph', 'active')).toBe('all');
  });
});
