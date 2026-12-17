import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearEftLogAccountNameCache,
  eftLogAccountSuffix,
  useEftLogAccountNames,
} from '@/composables/useEftLogAccountNames';
import { UNIDENTIFIED_LOG_ACCOUNT } from '@/utils/eft-logs/questParser';
const store = vi.hoisted(() => ({
  getTarkovUid: vi.fn<() => number | null>(() => null),
  getDisplayName: vi.fn<() => string | null>(() => null),
}));
vi.mock('@/stores/useTarkov', () => ({ useTarkovStore: () => store }));
const fetchMock = vi.fn();
describe('useEftLogAccountNames', () => {
  beforeEach(() => {
    clearEftLogAccountNameCache();
    fetchMock.mockReset();
    store.getTarkovUid.mockReturnValue(null);
    store.getDisplayName.mockReturnValue(null);
    vi.stubGlobal('$fetch', fetchMock);
  });
  it('never exposes more than the account suffix', () => {
    expect(eftLogAccountSuffix('1234567')).toBe('4567');
  });
  it('prefers a local alias over every other source', async () => {
    store.getTarkovUid.mockReturnValue(1234567);
    store.getDisplayName.mockReturnValue('Linked');
    const names = useEftLogAccountNames(() => ({ '1234567': 'Main' }));
    expect(names.resolve('1234567')).toEqual({ nickname: 'Main', source: 'alias' });
    await names.resolveAccounts(['1234567']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('uses the linked profile name without any network request', async () => {
    store.getTarkovUid.mockReturnValue(1234567);
    store.getDisplayName.mockReturnValue('Linked');
    const names = useEftLogAccountNames();
    expect(names.resolve('1234567')).toEqual({ nickname: 'Linked', source: 'linked' });
    await names.resolveAccounts(['1234567']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('batches unresolved ids into one lookup and ignores the unidentified bucket', async () => {
    fetchMock.mockResolvedValue({ names: { '1111111': 'Alpha', '2222222': null } });
    const names = useEftLogAccountNames();
    expect(names.resolve('1111111')).toBeNull();
    await names.resolveAccounts(['1111111', '2222222', '1111111', UNIDENTIFIED_LOG_ACCOUNT]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/tarkov-dev/account-names', {
      query: { ids: '1111111,2222222' },
    });
    expect(names.resolve('1111111')).toEqual({ nickname: 'Alpha', source: 'tarkov-dev' });
    expect(names.resolve('2222222')).toBeNull();
    expect(names.resolve(UNIDENTIFIED_LOG_ACCOUNT)).toBeNull();
  });
  it('does not repeat lookups for resolved or already tried accounts', async () => {
    fetchMock.mockResolvedValue({ names: { '1111111': 'Alpha', '2222222': null } });
    const names = useEftLogAccountNames();
    await names.resolveAccounts(['1111111', '2222222']);
    await names.resolveAccounts(['1111111', '2222222']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useEftLogAccountNames().resolve('1111111')?.nickname).toBe('Alpha');
  });
  it('degrades gracefully when the lookup fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const names = useEftLogAccountNames();
    await expect(names.resolveAccounts(['3333333'])).resolves.toBeUndefined();
    expect(names.resolve('3333333')).toBeNull();
    expect(names.loading.value).toBe(false);
  });
});
