// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS, STORAGE_VERSION } from '@/utils/storageKeys';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
vi.mock('@/utils/logger', () => ({ logger }));
type MemoryStorage = Storage & { keys: () => string[] };
// happy-dom's Storage ignores prototype and instance spies, so tests install plain fakes.
const createMemoryStorage = (): MemoryStorage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: vi.fn((key: string) => items.get(key) ?? null),
    key: (index: number) => [...items.keys()][index] ?? null,
    keys: () => [...items.keys()].sort(),
    removeItem: vi.fn((key: string) => {
      items.delete(key);
    }),
    setItem: vi.fn((key: string, value: string) => {
      items.set(key, value);
    }),
  } as unknown as MemoryStorage;
};
const LEGACY_KEYS = [
  LEGACY_STORAGE_KEYS.progress,
  LEGACY_STORAGE_KEYS.preferences,
  LEGACY_STORAGE_KEYS.user,
  LEGACY_STORAGE_KEYS.adminLastPurge,
];
const BACKUP_PREFIX = LEGACY_STORAGE_KEYS.progressBackupPrefix;
let local: MemoryStorage;
let session: MemoryStorage;
const originalStorage = {
  localStorage: Object.getOwnPropertyDescriptor(window, 'localStorage'),
  sessionStorage: Object.getOwnPropertyDescriptor(window, 'sessionStorage'),
};
const runPlugin = async () => {
  const plugin = (await import('@/plugins/00.storage-version.client')).default;
  await plugin({} as unknown as Parameters<typeof plugin>[0]);
};
const seedLegacyData = () => {
  for (const key of LEGACY_KEYS) local.setItem(key, 'legacy');
  local.setItem(`${BACKUP_PREFIX}1`, 'backup');
  local.setItem('keep-me', 'current');
  local.setItem(`${BACKUP_PREFIX}2`, 'backup');
  local.setItem(`x-${BACKUP_PREFIX}3`, 'not a prefix match');
  session.setItem(LEGACY_STORAGE_KEYS.sessionDataMigrated, 'true');
};
const fail = (method: ReturnType<typeof vi.fn>, error: Error) => {
  method.mockImplementation(() => {
    throw error;
  });
};
describe('storage version plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    local = createMemoryStorage();
    session = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', { configurable: true, value: local });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: session });
    seedLegacyData();
  });
  afterEach(() => {
    for (const [name, descriptor] of Object.entries(originalStorage)) {
      if (descriptor) Object.defineProperty(window, name, descriptor);
    }
  });
  it('keeps everything when the storage version is current', async () => {
    local.setItem(STORAGE_KEYS.storageVersion, STORAGE_VERSION);
    const before = local.keys();
    await runPlugin();
    expect(local.keys()).toEqual(before);
    expect(local.removeItem).not.toHaveBeenCalled();
    expect(session.removeItem).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it.each([
    ['missing', null],
    ['older', '1'],
  ])('clears legacy data when the storage version is %s', async (_label, version) => {
    if (version !== null) local.setItem(STORAGE_KEYS.storageVersion, version);
    await runPlugin();
    expect(local.keys()).toEqual(
      ['keep-me', `x-${BACKUP_PREFIX}3`, STORAGE_KEYS.storageVersion].sort()
    );
    expect(local.getItem(STORAGE_KEYS.storageVersion)).toBe(STORAGE_VERSION);
    expect(vi.mocked(local.removeItem).mock.calls.map(([key]) => key)).toEqual([
      ...LEGACY_KEYS,
      `${BACKUP_PREFIX}1`,
      `${BACKUP_PREFIX}2`,
    ]);
    expect(session.removeItem).toHaveBeenCalledWith(LEGACY_STORAGE_KEYS.sessionDataMigrated);
    expect(session.getItem(LEGACY_STORAGE_KEYS.sessionDataMigrated)).toBeNull();
    expect(logger.info).toHaveBeenCalledWith(
      '[Storage] Cleared legacy local data after storage version bump'
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('writes the version marker after clearing the session flag', async () => {
    await runPlugin();
    const setVersionOrder = vi.mocked(local.setItem).mock.invocationCallOrder.at(-1) ?? 0;
    const sessionOrder = vi.mocked(session.removeItem).mock.invocationCallOrder[0] ?? 0;
    const lastLocalRemoval = vi.mocked(local.removeItem).mock.invocationCallOrder.at(-1) ?? 0;
    expect(lastLocalRemoval).toBeLessThan(sessionOrder);
    expect(sessionOrder).toBeLessThan(setVersionOrder);
  });
  it('continues when the legacy session flag cannot be cleared', async () => {
    const error = new Error('session storage denied');
    fail(vi.mocked(session.removeItem), error);
    await runPlugin();
    expect(logger.warn).toHaveBeenCalledWith(
      '[Storage] Failed to clear legacy sessionStorage flag',
      error
    );
    expect(local.getItem(STORAGE_KEYS.storageVersion)).toBe(STORAGE_VERSION);
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.invocationCallOrder[0]).toBeLessThan(
      logger.info.mock.invocationCallOrder[0] ?? 0
    );
  });
  it('logs and stops when local storage cannot be read', async () => {
    const error = new Error('local storage denied');
    fail(vi.mocked(local.getItem), error);
    await runPlugin();
    expect(logger.warn).toHaveBeenCalledWith(
      '[Storage] Failed to run storage version cleanup',
      error
    );
    expect(local.removeItem).not.toHaveBeenCalled();
    expect(session.removeItem).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
  it('logs after removing legacy data when the version cannot be saved', async () => {
    const error = new Error('quota exceeded');
    fail(vi.mocked(local.setItem), error);
    await runPlugin();
    expect(local.keys()).toEqual(['keep-me', `x-${BACKUP_PREFIX}3`].sort());
    expect(session.getItem(LEGACY_STORAGE_KEYS.sessionDataMigrated)).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      '[Storage] Failed to run storage version cleanup',
      error
    );
    expect(logger.info).not.toHaveBeenCalled();
  });
  it('logs when removing a legacy key fails and skips the rest', async () => {
    const error = new Error('remove denied');
    fail(vi.mocked(local.removeItem), error);
    await runPlugin();
    expect(local.removeItem).toHaveBeenCalledTimes(1);
    expect(session.removeItem).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      '[Storage] Failed to run storage version cleanup',
      error
    );
  });
  it('does nothing without a window', async () => {
    vi.stubGlobal('window', undefined);
    try {
      await runPlugin();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(local.getItem).not.toHaveBeenCalled();
    expect(local.removeItem).not.toHaveBeenCalled();
  });
});
