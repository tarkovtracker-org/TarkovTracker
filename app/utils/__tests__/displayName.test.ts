import { describe, expect, it } from 'vitest';
import { getDefaultDisplayName, sanitizeDisplayName } from '@/utils/displayName';
const userId = '1a2b3c4d-0000-0000-0000-000000000001';
describe('sanitizeDisplayName', () => {
  it.each(['a', 'Killa_99', 'PVP-PMC', 'x'.repeat(15)])('keeps %s', (name) => {
    expect(sanitizeDisplayName(` ${name} `)).toBe(name);
  });
  it.each([
    'Jane Doe',
    'jane@gmail.com',
    'Jane.Doe',
    'x'.repeat(16),
    'Жанна',
    '',
    '  ',
    42,
    null,
    undefined,
  ])('rejects %j', (value) => {
    expect(sanitizeDisplayName(value)).toBeNull();
  });
});
describe('getDefaultDisplayName', () => {
  it.each([
    ['pvp', 'PVP-PMC-1a2b3c'],
    ['pve', 'PVE-PMC-1a2b3c'],
    ['seasonal', 'SZN-PMC-1a2b3c'],
  ] as const)('generates a valid %s name', (mode, expected) => {
    expect(getDefaultDisplayName(mode, userId)).toBe(expected);
    expect(sanitizeDisplayName(expected)).toBe(expected);
  });
});
