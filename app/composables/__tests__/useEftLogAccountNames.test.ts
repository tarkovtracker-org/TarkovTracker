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
  it('shares a pending lookup when a detected account also becomes pinned', async () => {
    const names = useEftLogAccountNames();
    const pending = Promise.withResolvers<{ names: Record<string, string> }>();
    fetchMock.mockReturnValue(pending.promise);
    const detected = names.resolveAccounts(['1111111']);
    const pinned = names.resolveAccounts(['1111111', '1111111']);
    expect(names.loading.value).toBe(true);
    pending.resolve({ names: { '1111111': 'Alpha' } });
    await Promise.all([detected, pinned]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(names.loading.value).toBe(false);
    expect(names.resolve('1111111')?.nickname).toBe('Alpha');
  });
  it('shares an identical pending batch across views but keeps aliases local', async () => {
    const aliases: Record<string, string> = {};
    const bar = useEftLogAccountNames(() => aliases);
    const preview = useEftLogAccountNames();
    fetchMock.mockResolvedValue({ names: { '1111111': 'Alpha' } });
    const a = bar.resolveAccounts(['1111111']);
    const b = preview.resolveAccounts(['1111111']);
    aliases['1111111'] = 'Private';
    await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bar.resolve('1111111')?.nickname).toBe('Private');
    expect(preview.resolve('1111111')?.nickname).toBe('Alpha');
  });
  it('lets a peer finish when one view switches accounts before the next batch', async () => {
    const first = useEftLogAccountNames();
    const peer = useEftLogAccountNames();
    const ids = Array.from({ length: 10 }, (_, i) => String(i + 1));
    const pending = Promise.withResolvers<{ names: Record<string, string> }>();
    fetchMock.mockReturnValueOnce(pending.promise);
    const old = first.resolveAccounts([...ids, '11']);
    const shared = peer.resolveAccounts(ids);
    fetchMock.mockResolvedValueOnce({ names: { '12': 'Current' } });
    await first.resolveAccounts(['12']);
    expect(first.loading.value).toBe(false);
    expect(peer.loading.value).toBe(true);
    pending.resolve({ names: { '1': 'Peer', '12': 'Unexpected' } });
    await Promise.all([old, shared]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(peer.loading.value).toBe(false);
    expect(peer.resolve('1')?.nickname).toBe('Peer');
    expect(useEftLogAccountNames().resolve('12')?.nickname).toBe('Current');
  });
  it('keeps linked names local across a profile switch during a lookup', async () => {
    const names = useEftLogAccountNames();
    fetchMock.mockResolvedValueOnce({ names: { '123': 'Public' } });
    const lookup = names.resolveAccounts(['123']);
    store.getTarkovUid.mockReturnValue(123);
    store.getDisplayName.mockReturnValue('Private');
    await lookup;
    expect(names.resolve('123')?.nickname).toBe('Private');
    store.getTarkovUid.mockReturnValue(456);
    expect(names.resolve('123')?.nickname).toBe('Public');
    expect(useEftLogAccountNames().resolve('123')?.nickname).toBe('Public');
  });
  it('releases failed batches for a later view to retry', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const bar = useEftLogAccountNames();
    const preview = useEftLogAccountNames();
    await Promise.all([bar.resolveAccounts(['1111111']), preview.resolveAccounts(['1111111'])]);
    expect(bar.loading.value).toBe(false);
    expect(preview.loading.value).toBe(false);
    await bar.resolveAccounts(['1111111']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce({ names: { '1111111': 'Recovered' } });
    const retry = useEftLogAccountNames();
    await retry.resolveAccounts(['1111111']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(retry.resolve('1111111')?.nickname).toBe('Recovered');
    expect(bar.resolve('1111111')?.nickname).toBe('Recovered');
    expect(preview.resolve('1111111')?.nickname).toBe('Recovered');
  });
  it('does not combine different batches or apply a superseded result', async () => {
    const names = useEftLogAccountNames();
    const pending = Promise.withResolvers<{ names: Record<string, string> }>();
    fetchMock.mockReturnValueOnce(pending.promise);
    const old = names.resolveAccounts(['1111111']);
    fetchMock.mockResolvedValueOnce({ names: { '1111111': 'New', '2222222': 'Beta' } });
    await names.resolveAccounts(['1111111', '2222222']);
    pending.resolve({ names: { '1111111': 'Old' } });
    await old;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(names.resolve('1111111')?.nickname).toBe('New');
    expect(names.resolve('2222222')?.nickname).toBe('Beta');
  });
  it('degrades gracefully when the lookup fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const names = useEftLogAccountNames();
    await expect(names.resolveAccounts(['3333333'])).resolves.toBeUndefined();
    expect(names.resolve('3333333')).toBeNull();
    expect(names.loading.value).toBe(false);
  });
});
