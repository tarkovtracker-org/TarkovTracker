// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/utils/logger';
import {
  getImportCooldownRemainingMs,
  recordImportCompletion,
} from '@/utils/tarkovDevImportCooldown';
const STORAGE_KEY = 'tarkovtracker:tarkov-dev-import-cooldowns';
const HOUR_MS = 3_600_000;
describe('tarkovDevImportCooldown', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('reports no cooldown when nothing has been imported', () => {
    expect(getImportCooldownRemainingMs(8560316, 'pvp', HOUR_MS)).toBe(0);
  });
  it('tracks the remaining cooldown per profile and mode', () => {
    const now = 1_800_000_000_000;
    recordImportCompletion(8560316, 'pvp', HOUR_MS, now);
    expect(getImportCooldownRemainingMs(8560316, 'pvp', HOUR_MS, now + 15 * 60_000)).toBe(
      45 * 60_000
    );
    expect(getImportCooldownRemainingMs(8560316, 'pve', HOUR_MS, now + 15 * 60_000)).toBe(0);
    expect(getImportCooldownRemainingMs(999, 'pvp', HOUR_MS, now + 15 * 60_000)).toBe(0);
  });
  it('expires the cooldown after the window elapses', () => {
    const now = 1_800_000_000_000;
    recordImportCompletion(8560316, 'pvp', HOUR_MS, now);
    expect(getImportCooldownRemainingMs(8560316, 'pvp', HOUR_MS, now + HOUR_MS + 1)).toBe(0);
  });
  it('treats a disabled cooldown as always available', () => {
    recordImportCompletion(8560316, 'pvp', HOUR_MS);
    expect(getImportCooldownRemainingMs(8560316, 'pvp', 0)).toBe(0);
  });
  it('prunes stale entries when recording a new import', () => {
    const now = 1_800_000_000_000;
    recordImportCompletion(111, 'pvp', HOUR_MS, now - 25 * HOUR_MS);
    recordImportCompletion(222, 'pvp', HOUR_MS, now);
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<
      string,
      number
    >;
    expect(stored['pvp:111']).toBeUndefined();
    expect(stored['pvp:222']).toBe(now);
  });
  it('retains entries for cooldowns longer than the default cleanup age', () => {
    const now = 1_800_000_000_000;
    const cooldownMs = 48 * HOUR_MS;
    recordImportCompletion(111, 'pvp', cooldownMs, now - 25 * HOUR_MS);
    recordImportCompletion(222, 'pvp', cooldownMs, now);
    expect(getImportCooldownRemainingMs(111, 'pvp', cooldownMs, now)).toBe(23 * HOUR_MS);
  });
  it('survives corrupted storage payloads', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    expect(getImportCooldownRemainingMs(8560316, 'pvp', HOUR_MS)).toBe(0);
    recordImportCompletion(8560316, 'pvp', HOUR_MS);
    expect(getImportCooldownRemainingMs(8560316, 'pvp', HOUR_MS)).toBeGreaterThan(0);
  });
});
describe('tarkovDevImportCooldown storage parsing', () => {
  const now = 1_800_000_000_000;
  const earlier = now - 1000;
  const readStored = () => window.localStorage.getItem(STORAGE_KEY);
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it.each([
    ['an empty string', ''],
    ['invalid JSON', '{not json'],
    ['JSON null', 'null'],
    ['a number', '42'],
    ['a string', '"pvp:1"'],
    ['a boolean', 'true'],
    ['an array', `[${earlier}]`],
    ['an array of pairs', `[["pvp:1", ${earlier}]]`],
  ])('drops a stored payload that is %s', (_label, payload) => {
    window.localStorage.setItem(STORAGE_KEY, payload);
    expect(getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now)).toBe(0);
    recordImportCompletion(9, 'pvp', HOUR_MS, now);
    expect(readStored()).toBe(JSON.stringify({ 'pvp:9': now }));
  });
  it('keeps only finite positive timestamps, in stored order', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      `{"pvp:1":${earlier},"pvp:2":"${earlier}","pvp:3":0,"pvp:4":-5,"pvp:5":null,` +
        `"pvp:6":1e999,"pvp:7":{},"pvp:8":[1],"pvp:10":true,"pve:1":${earlier + 1}}`
    );
    expect(getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now)).toBe(HOUR_MS - 1000);
    expect(getImportCooldownRemainingMs(2, 'pvp', HOUR_MS, now)).toBe(0);
    expect(getImportCooldownRemainingMs(6, 'pvp', HOUR_MS, now)).toBe(0);
    recordImportCompletion(9, 'pvp', HOUR_MS, now);
    expect(readStored()).toBe(
      JSON.stringify({ 'pvp:1': earlier, 'pve:1': earlier + 1, 'pvp:9': now })
    );
  });
  it('drops a __proto__ entry instead of storing it as a profile key', () => {
    window.localStorage.setItem(STORAGE_KEY, `{"__proto__":${earlier},"pvp:1":${earlier}}`);
    recordImportCompletion(9, 'pvp', HOUR_MS, now);
    expect(readStored()).toBe(JSON.stringify({ 'pvp:1': earlier, 'pvp:9': now }));
  });
  it('logs and ignores storage that cannot be read', () => {
    const debug = vi.spyOn(logger, 'debug').mockImplementation(() => undefined);
    const failure = new Error('denied');
    const throwingStorage = {
      getItem: () => {
        throw failure;
      },
    };
    vi.stubGlobal('window', { localStorage: throwingStorage });
    expect(getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now)).toBe(0);
    expect(debug).toHaveBeenCalledWith(
      '[TarkovDevImportCooldown] Failed to read cooldown storage:',
      failure
    );
  });
  it('logs a failed JSON parse with the parse error', () => {
    const debug = vi.spyOn(logger, 'debug').mockImplementation(() => undefined);
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now);
    expect(debug).toHaveBeenCalledTimes(1);
    expect(debug).toHaveBeenCalledWith(
      '[TarkovDevImportCooldown] Failed to read cooldown storage:',
      expect.any(SyntaxError)
    );
  });
  it('does not log for empty or non-object payloads', () => {
    const debug = vi.spyOn(logger, 'debug').mockImplementation(() => undefined);
    for (const payload of ['', 'null', '[1]', '7']) {
      window.localStorage.setItem(STORAGE_KEY, payload);
      getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now);
    }
    expect(debug).not.toHaveBeenCalled();
  });
  it('reads and writes nothing without a window', () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'pvp:1': earlier }));
    const storage = window.localStorage;
    vi.stubGlobal('window', undefined);
    expect(getImportCooldownRemainingMs(1, 'pvp', HOUR_MS, now)).toBe(0);
    expect(() => recordImportCompletion(9, 'pvp', HOUR_MS, now)).not.toThrow();
    vi.unstubAllGlobals();
    expect(storage.getItem(STORAGE_KEY)).toBe(JSON.stringify({ 'pvp:1': earlier }));
  });
});
