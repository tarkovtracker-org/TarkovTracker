import { describe, expect, it } from 'vitest';
import {
  buildCreateTokenRequest,
  isMissingTokenValueColumn,
  isTokenCapError,
  resolveCreatedToken,
  toTokenRow,
  toTokenRows,
} from '@/features/settings/apiTokenLifecycle';
import type { RawTokenRow, TokenPermission } from '@/types/api';
const rawRow = (overrides: Partial<RawTokenRow> = {}): RawTokenRow => ({
  token_id: 'token-1',
  note: 'Overlay',
  permissions: ['GP', 'WP'],
  game_mode: 'pve',
  created_at: '2026-03-10T12:00:00.000Z',
  last_used_at: '2026-03-11T12:00:00.000Z',
  usage_count: 12,
  is_active: false,
  token_value: 'PVE_abc',
  ...overrides,
});
describe('toTokenRow', () => {
  it('maps a stored row', () => {
    expect(toTokenRow(rawRow(), true)).toEqual({
      id: 'token-1',
      note: 'Overlay',
      permissions: ['GP', 'WP'],
      gameMode: 'pve',
      createdAt: '2026-03-10T12:00:00.000Z',
      lastUsedAt: '2026-03-11T12:00:00.000Z',
      usageCount: 12,
      isActive: false,
      tokenValue: 'PVE_abc',
    });
  });
  it('fills defaults for missing optional columns', () => {
    const row = rawRow({
      permissions: null as unknown as TokenPermission[],
      usage_count: null,
      is_active: null,
      token_value: undefined,
    });
    expect(toTokenRow(row, true)).toMatchObject({
      permissions: [],
      usageCount: 0,
      isActive: true,
      tokenValue: null,
    });
  });
  it('hides token values the database cannot store', () => {
    expect(toTokenRow(rawRow(), false).tokenValue).toBeNull();
  });
});
describe('toTokenRows', () => {
  it('maps every row in order and treats a missing result as empty', () => {
    expect(
      toTokenRows([rawRow(), rawRow({ token_id: 'token-2' })], false).map((row) => row.id)
    ).toEqual(['token-1', 'token-2']);
    expect(toTokenRows(null, true)).toEqual([]);
  });
});
describe('isMissingTokenValueColumn', () => {
  it.each([
    [{ code: '42703' }, true],
    [{ code: '42501' }, false],
    [{}, false],
    [null, false],
  ])('detects an undefined column for %j', (error, expected) => {
    expect(isMissingTokenValueColumn(error)).toBe(expected);
  });
});
describe('buildCreateTokenRequest', () => {
  const permissions: TokenPermission[] = ['GP'];
  it('sends the generated value and note when the database stores token values', () => {
    const request = buildCreateTokenRequest(
      { permissions, gameMode: 'pvp', note: 'Stream' },
      'PVP_raw',
      true
    );
    expect(request).toEqual({
      permissions: ['GP'],
      gameMode: 'pvp',
      note: 'Stream',
      tokenValue: 'PVP_raw',
    });
    expect(request.permissions).toBe(permissions);
  });
  it('leaves the value to the server and sends an empty note as null', () => {
    expect(
      buildCreateTokenRequest({ permissions, gameMode: 'seasonal', note: '' }, 'SZN_raw', false)
    ).toEqual({ permissions: ['GP'], gameMode: 'seasonal', note: null, tokenValue: undefined });
  });
});
describe('resolveCreatedToken', () => {
  it.each([
    [null, { tokenId: null, tokenValue: 'PVP_raw' }],
    [undefined, { tokenId: null, tokenValue: 'PVP_raw' }],
    [
      { tokenId: '', tokenValue: '' },
      { tokenId: null, tokenValue: 'PVP_raw' },
    ],
    [
      { tokenId: 'token-9', tokenValue: 'PVP_server' },
      { tokenId: 'token-9', tokenValue: 'PVP_server' },
    ],
  ])('resolves %j', (response, expected) => {
    expect(resolveCreatedToken(response, 'PVP_raw')).toEqual(expected);
  });
});
describe('isTokenCapError', () => {
  it.each([
    [{ status: 409 }, true],
    [{ status: 500, statusCode: 409 }, true],
    [new Error('Token limit reached (3 active)'), true],
    [{ status: 429, message: 'Too many requests' }, false],
    [{ statusCode: '409' }, false],
    ['Token limit reached', false],
    [null, false],
    [undefined, false],
    [0, false],
  ])('classifies %j', (error, expected) => {
    expect(isTokenCapError(error)).toBe(expected);
  });
});
