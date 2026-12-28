// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import {
  createSeasonPicks,
  createSeasonPicksRepository,
} from '@/features/seasonal-modifiers/seasonPicksStore';
import type { PicksBySeason, SeasonPicks } from '@/utils/seasonPicks';
import type { SupabaseClient } from '@supabase/supabase-js';
const pick = 'a'.repeat(24);
const other = 'b'.repeat(24);
let effects: ReturnType<typeof effectScope>;
function openStore(owner = ref<string | null>('owner')) {
  const repository = {
    read: vi.fn<(owner: string | null) => Promise<PicksBySeason>>().mockResolvedValue({}),
    save: vi
      .fn<(owner: string | null, picks: SeasonPicks) => Promise<void>>()
      .mockResolvedValue(undefined),
  };
  const store = effects.run(() => createSeasonPicks(owner, repository))!;
  return { owner, repository, store };
}
beforeEach(() => {
  effects = effectScope();
});
afterEach(() => {
  effects.stop();
  localStorage.clear();
});
describe('imported season picks', () => {
  it('replaces one season and keeps the other', async () => {
    const { repository, store } = openStore();
    repository.read.mockResolvedValueOnce({ 1: [pick], 2: [pick] });
    await store.load();
    await store.save({ season: 2, ids: [other] });
    expect(repository.save).toHaveBeenCalledWith('owner', { season: 2, ids: [other] });
    expect(store.picks.value).toEqual({ 1: [pick], 2: [other] });
  });
  it('keeps the shown picks when a save fails', async () => {
    const { repository, store } = openStore();
    repository.read.mockResolvedValueOnce({ 1: [pick] });
    await store.load();
    repository.save.mockRejectedValueOnce(new Error('offline'));
    await expect(store.save({ season: 1, ids: [other] })).rejects.toThrow('offline');
    expect(store.picks.value).toEqual({ 1: [pick] });
  });
  it('never shows one account’s picks to another', async () => {
    const { owner, repository, store } = openStore();
    const read = Promise.withResolvers<PicksBySeason>();
    const write = Promise.withResolvers<undefined>();
    repository.read.mockReturnValueOnce(read.promise);
    repository.save.mockReturnValueOnce(write.promise);
    const pending = [store.load(), store.save({ season: 1, ids: [pick] })];
    owner.value = 'other';
    read.resolve({ 2: [pick] });
    write.resolve(undefined);
    await Promise.all(pending);
    expect(store.picks.value).toEqual({});
  });
  it('ignores a read that started before a save', async () => {
    const { repository, store } = openStore();
    const read = Promise.withResolvers<PicksBySeason>();
    repository.read.mockReturnValueOnce(read.promise);
    const loading = store.load();
    await store.save({ season: 1, ids: [other] });
    read.resolve({ 1: [pick] });
    await loading;
    expect(store.picks.value).toEqual({ 1: [other] });
  });
});
describe('season picks storage', () => {
  it('keeps guest picks in the browser without using the account table', async () => {
    const getClient = vi.fn<() => SupabaseClient>();
    const repository = createSeasonPicksRepository(getClient);
    await repository.save(null, { season: 1, ids: [pick] });
    await repository.save(null, { season: 2, ids: [other] });
    expect(await repository.read(null)).toEqual({ 1: [pick], 2: [other] });
    expect(getClient).not.toHaveBeenCalled();
  });
  it('saves an account row per season and reports a rejected save', async () => {
    const abortSignal = vi.fn().mockResolvedValueOnce({ error: null });
    const upsert = vi.fn(() => ({ abortSignal }));
    const from = vi.fn(() => ({ upsert }));
    const repository = createSeasonPicksRepository(() => ({ from }) as unknown as SupabaseClient);
    await repository.save('owner', { season: 2, ids: [pick] });
    expect(from).toHaveBeenCalledWith('season_modifier_picks');
    expect(upsert).toHaveBeenCalledWith(
      { user_id: 'owner', season: 2, modifier_ids: [pick] },
      { onConflict: 'user_id,season' }
    );
    abortSignal.mockResolvedValueOnce({ error: new Error('refused') });
    await expect(repository.save('owner', { season: 2, ids: [pick] })).rejects.toThrow('refused');
  });
});
