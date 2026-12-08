import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveRaidScreenshotHandoff,
  takeRaidScreenshotHandoff,
} from '@/features/maps/utils/raidScreenshotHandoff';
const key = 'tt:raid-screenshot-handoff';
const cursor = {
  mapId: 'factory',
  capturedAt: 90_000,
  createdAt: 100_000,
  ownerId: 'account-one',
  proof: { salt: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', digest: '0'.repeat(64) },
  gameMode: 'pve',
};
describe('raid screenshot handoff cursor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(cursor.createdAt);
  });
  afterEach(() => {
    sessionStorage.removeItem(key);
    vi.clearAllTimers();
    vi.useRealTimers();
  });
  it('keeps only the same-tab cursor and consumes it once', () => {
    const cursorWithData = { ...cursor, x: 20, fileName: 'position.png' };
    saveRaidScreenshotHandoff(cursorWithData);
    expect(Object.keys(JSON.parse(sessionStorage.getItem(key)!)).sort()).toEqual([
      'capturedAt',
      'createdAt',
      'gameMode',
      'mapId',
      'ownerId',
      'proof',
    ]);
    expect(takeRaidScreenshotHandoff()).toEqual(cursor);
    expect(takeRaidScreenshotHandoff()).toBeUndefined();
  });
  it('discards expired and future cursors', () => {
    saveRaidScreenshotHandoff(cursor);
    vi.setSystemTime(cursor.createdAt + 30_001);
    expect(takeRaidScreenshotHandoff()).toBeUndefined();
    vi.setSystemTime(cursor.createdAt - 1);
    saveRaidScreenshotHandoff(cursor);
    expect(sessionStorage.getItem(key)).toBeNull();
    // Simulate a cursor from a document whose clock was ahead of this one.
    sessionStorage.setItem(key, JSON.stringify(cursor));
    expect(takeRaidScreenshotHandoff()).toBeUndefined();
    expect(sessionStorage.getItem(key)).toBeNull();
  });
  it('removes an unused cursor when it expires on the original document', () => {
    saveRaidScreenshotHandoff(cursor);
    vi.advanceTimersByTime(30_000);
    expect(sessionStorage.getItem(key)).toBeNull();
  });
  it.each([undefined, { ...cursor.proof, digest: 'not-a-digest' }])(
    'consumes a cursor without a valid proof: %j',
    (proof) => {
      sessionStorage.setItem(key, JSON.stringify({ ...cursor, proof }));
      expect(takeRaidScreenshotHandoff()).toBeUndefined();
      expect(sessionStorage.getItem(key)).toBeNull();
    }
  );
  it('consumes malformed input without starting a restore', () => {
    sessionStorage.setItem(key, '{');
    expect(takeRaidScreenshotHandoff()).toBeUndefined();
    expect(sessionStorage.getItem(key)).toBeNull();
  });
});
