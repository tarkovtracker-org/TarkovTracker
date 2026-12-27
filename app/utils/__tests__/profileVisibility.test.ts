import { describe, expect, it, vi } from 'vitest';
import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
import {
  collectProfileVisibility,
  fetchProfileVisibilityRows,
  loadCurrentProfileVisibility,
} from '@/utils/profile';
type VisibilityClient = Parameters<typeof fetchProfileVisibilityRows>[0];
const createVisibilityClient = (result: { data: unknown; error: unknown }) => {
  const query: Record<string, unknown> = {};
  query.select = () => query;
  query.eq = () => query;
  query.in = () => query;
  query.then = (resolve: (value: unknown) => unknown) => resolve(result);
  const from = vi.fn((table: string) => {
    if (table !== 'user_game_mode_progress')
      throw new Error(`Unexpected visibility table: ${table}`);
    return query;
  });
  return { client: { from } as unknown as VisibilityClient, from };
};
describe('profile visibility loading', () => {
  it('keeps only active-season rows for supported modes', () => {
    expect(
      collectProfileVisibility([
        { game_mode: 'pvp', profile_public: true, season_number: 0 },
        { game_mode: 'pve', profile_public: true, season_number: 0 },
        { game_mode: 'seasonal', profile_public: true, season_number: ACTIVE_SEASON_NUMBER },
        { game_mode: 'seasonal', profile_public: false, season_number: ACTIVE_SEASON_NUMBER - 1 },
        { game_mode: 'arena', profile_public: true, season_number: 0 },
      ])
    ).toEqual({ pvp: true, pve: true, seasonal: true });
  });
  it('shows public only for modes with a normalized public row', async () => {
    const { client, from } = createVisibilityClient({
      data: [{ game_mode: 'pvp', profile_public: true, season_number: 0 }],
      error: null,
    });
    const result = await fetchProfileVisibilityRows(client, 'user-1');
    expect(from).toHaveBeenCalledExactlyOnceWith('user_game_mode_progress');
    expect(result.error).toBeNull();
    expect(collectProfileVisibility(result.data)).toEqual({
      pvp: true,
      pve: false,
      seasonal: false,
    });
  });
  it('keeps the normalized query error fatal', async () => {
    const modeError = new Error('mode rows unavailable');
    const { client } = createVisibilityClient({ data: null, error: modeError });
    const result = await fetchProfileVisibilityRows(client, 'user-1');
    expect(result.error).toBe(modeError);
  });
  it('discards a completed request when the user context changed', async () => {
    const result = await loadCurrentProfileVisibility(
      async () => ({
        data: [{ game_mode: 'pvp', profile_public: true, season_number: 0 }],
        error: null,
      }),
      () => false
    );
    expect(result).toEqual({ current: false });
  });
  it('returns a current request failure without replacing visibility', async () => {
    const failure = new Error('network unavailable');
    const result = await loadCurrentProfileVisibility(
      async () => {
        throw failure;
      },
      () => true
    );
    expect(result).toEqual({ current: true, error: failure, visibility: null });
  });
});
