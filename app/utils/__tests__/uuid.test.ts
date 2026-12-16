import { describe, expect, it } from 'vitest';
import { isUuid } from '@/utils/uuid';
describe('isUuid', () => {
  it('accepts canonical version 1 to 5 UUIDs in any case', () => {
    expect(isUuid('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
    expect(isUuid('6F9619FF-8B86-4D11-B42D-00C04FC964FF')).toBe(true);
    expect(isUuid('9b2c4a8e-1f3d-5e6a-9b7c-0d1e2f3a4b5c')).toBe(true);
  });
  it('rejects other versions, variants, and shapes', () => {
    expect(isUuid('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(isUuid('123e4567-e89b-62d3-a456-426614174000')).toBe(false);
    expect(isUuid('123e4567-e89b-42d3-c456-426614174000')).toBe(false);
    expect(isUuid('123e4567e89b42d3a456426614174000')).toBe(false);
    expect(isUuid(' 123e4567-e89b-42d3-a456-426614174000')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
  it('rejects non-string values', () => {
    expect(isUuid(undefined)).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid({ toString: () => '123e4567-e89b-42d3-a456-426614174000' })).toBe(false);
  });
});
