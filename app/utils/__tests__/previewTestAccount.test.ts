// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPreviewSampleProgress,
  hasSeededPreviewProgress,
} from '@/utils/previewSampleProgress';
import {
  PREVIEW_TEST_HANDLE,
  PREVIEW_TEST_USER_ID,
  buildPreviewSharedProfile,
  buildPreviewStubClient,
  createPreviewTestUser,
  isPreviewTestAccountActive,
  readPreviewTestDb,
  resetPreviewTestDb,
  setPreviewTestAccountActive,
  writePreviewTestDb,
} from '@/utils/previewTestAccount';
import type { SupabaseClient } from '@supabase/supabase-js';
const createBaseStub = (): SupabaseClient =>
  ({
    from: () => ({
      select: () => Promise.resolve({ data: null, error: null }),
    }),
    rpc: () => Promise.resolve({ data: null, error: null }),
  }) as unknown as SupabaseClient;
describe('previewTestAccount', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPreviewTestDb();
  });
  it('activates, hydrates user metadata, and resets cleanly', () => {
    expect(isPreviewTestAccountActive()).toBe(false);
    setPreviewTestAccountActive(true);
    expect(isPreviewTestAccountActive()).toBe(true);
    const user = createPreviewTestUser();
    expect(user.id).toBe(PREVIEW_TEST_USER_ID);
    expect(user.loggedIn).toBe(true);
    expect(user.displayName).toBe('PreviewOperator');
    setPreviewTestAccountActive(false);
    expect(isPreviewTestAccountActive()).toBe(false);
  });
  it('serves supporter, handle, preferences, and visibility from localStorage while active', async () => {
    let active = true;
    const client = buildPreviewStubClient(createBaseStub(), () => active);
    const supporter = await client
      .from('supporters')
      .select('tier')
      .eq('user_id', PREVIEW_TEST_USER_ID)
      .maybeSingle();
    expect(supporter.data).toMatchObject({ tier: 'chad', has_ever_supported: true });
    const handleBefore = await client
      .from('profile_handles')
      .select('handle')
      .eq('user_id', PREVIEW_TEST_USER_ID)
      .maybeSingle();
    expect(handleBefore.data).toEqual({ handle: PREVIEW_TEST_HANDLE });
    await client
      .from('profile_handles')
      .update({ handle: 'custom_preview' })
      .eq('user_id', PREVIEW_TEST_USER_ID);
    expect(readPreviewTestDb().handle).toBe('custom_preview');
    await client.rpc('set_game_mode_profile_visibility', {
      p_game_mode: 'seasonal',
      p_profile_public: true,
    });
    expect(readPreviewTestDb().visibility.seasonal).toBe(true);
    const shared = buildPreviewSharedProfile('seasonal');
    expect(shared).toMatchObject({ mode: 'seasonal', visibility: 'public' });
    active = false;
    const fallback = await client.from('supporters').select('tier');
    expect(fallback.data).toBeNull();
  });
  it('builds sample progress from live catalog ids', () => {
    const sample = buildPreviewSampleProgress({
      tasks: [
        { id: 't1', minPlayerLevel: 1, kappaRequired: true, objectives: [{ id: 'o1' }] },
        { id: 't2', minPlayerLevel: 5, objectives: [{ id: 'o2' }] },
      ],
      hideoutStations: [
        {
          id: 's1',
          name: 'Generator',
          levels: [
            {
              id: 'h1',
              level: 1,
              constructionTime: 0,
              itemRequirements: [
                {
                  id: 'p1',
                  count: 2,
                  quantity: 2,
                  item: { id: 'i1', name: 'Spark plug' },
                },
              ],
              stationLevelRequirements: [],
              skillRequirements: [],
              traderRequirements: [],
              crafts: [],
            },
          ],
        },
      ],
      traders: [
        {
          id: 'prapor',
          name: 'Prapor',
          levels: [
            {
              id: 'l1',
              level: 1,
              requiredPlayerLevel: 1,
              requiredReputation: 0,
              requiredCommerce: 0,
            },
          ],
        },
      ],
      chapters: [
        {
          id: 'c1',
          name: 'Tour',
          normalizedName: 'tour',
          wikiLink: '',
          order: 1,
          objectives: { so1: { id: 'so1', order: 1, type: 'main', description: 'Escape' } },
        },
      ],
      achievements: [
        {
          id: 'a1',
          name: 'Rare',
          description: 'Desc',
          rarity: 'Legendary',
          adjustedPlayersCompletedPercent: 0.4,
        },
      ],
      now: 1_800_000_000_000,
    });
    expect(sample.level).toBe(38);
    expect(Object.keys(sample.taskCompletions)).toEqual(['t1', 't2']);
    expect(sample.hideoutModules.h1?.complete).toBe(true);
    expect(sample.hideoutParts.p1?.count).toBe(2);
    expect(sample.traders.prapor?.level).toBe(4);
    expect(sample.achievements?.a1?.complete).toBe(true);
    expect(sample.storyChapters.c1?.objectives?.so1?.complete).toBe(true);
    expect(hasSeededPreviewProgress(sample)).toBe(true);
    expect(hasSeededPreviewProgress({ taskCompletions: {} })).toBe(false);
  });
  it('falls back to in-memory DB when localStorage throws', () => {
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const removeSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    try {
      const db = readPreviewTestDb();
      db.handle = 'in_memory_handle';
      writePreviewTestDb(db);
      expect(readPreviewTestDb().handle).toBe('in_memory_handle');
      resetPreviewTestDb();
      expect(readPreviewTestDb().handle).toBe(PREVIEW_TEST_HANDLE);
      setPreviewTestAccountActive(true);
      expect(isPreviewTestAccountActive()).toBe(false);
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });
});
