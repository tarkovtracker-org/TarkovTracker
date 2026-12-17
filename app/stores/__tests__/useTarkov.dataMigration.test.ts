// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTarkovStore } from '@/stores/useTarkov';
import { logger } from '@/utils/logger';
import type { UserState } from '@/stores/progressState';
const { supabaseContext, syncProgressState } = vi.hoisted(() => ({
  supabaseContext: { user: { id: 'user-1' as string | null, loggedIn: true }, client: {} },
  syncProgressState: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: supabaseContext }));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/stores/tarkov/progressPersistence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/tarkov/progressPersistence')>()),
  syncProgressState,
}));
const MIGRATION_LOG = 'Migrating legacy data structure to gamemode-aware structure';
const setState = (store: ReturnType<typeof useTarkovStore>, mutate: (state: UserState) => void) =>
  store.$patch((state) => mutate(state as UserState));
describe('useTarkov migrateDataIfNeeded', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    supabaseContext.user.loggedIn = true;
    supabaseContext.user.id = 'user-1';
    syncProgressState.mockResolvedValue({ error: null });
  });
  it('does nothing when the state is current', async () => {
    const store = useTarkovStore();
    await store.migrateDataIfNeeded();
    expect(syncProgressState).not.toHaveBeenCalled();
    expect(logger.debug).not.toHaveBeenCalledWith(MIGRATION_LOG);
  });
  it('saves normalized legacy task completions under the schema error message', async () => {
    const store = useTarkovStore();
    setState(store, (state) => {
      state.pvp.taskCompletions = { legacy: true as never };
    });
    syncProgressState.mockResolvedValue({ error: { message: 'boom' } });
    await store.migrateDataIfNeeded();
    expect(store.pvp.taskCompletions.legacy).toEqual({ complete: true, failed: false });
    expect(syncProgressState).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      'Error saving task completion migration to Supabase:',
      expect.objectContaining({
        message: 'Error saving task completion migration to Supabase:: boom',
      })
    );
    expect(logger.debug).not.toHaveBeenCalledWith(MIGRATION_LOG);
  });
  it('restructures legacy state and saves it under the migration error message', async () => {
    const store = useTarkovStore();
    setState(store, (state) => {
      state.currentGameMode = '' as never;
      state.pve.taskCompletions = { legacy: false as never };
    });
    syncProgressState.mockResolvedValue({ error: { message: 'down' } });
    await store.migrateDataIfNeeded();
    expect(logger.debug).toHaveBeenCalledWith(MIGRATION_LOG);
    expect(store.currentGameMode).toBe('pvp');
    expect(store.pve.taskCompletions.legacy).toEqual({ complete: false, failed: false });
    expect(syncProgressState).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      'Error saving migrated data to Supabase:',
      expect.objectContaining({ message: 'Error saving migrated data to Supabase:: down' })
    );
  });
  it('migrates without saving while signed out', async () => {
    supabaseContext.user.loggedIn = false;
    supabaseContext.user.id = null;
    const store = useTarkovStore();
    setState(store, (state) => {
      state.currentGameMode = '' as never;
    });
    await store.migrateDataIfNeeded();
    expect(store.currentGameMode).toBe('pvp');
    expect(syncProgressState).not.toHaveBeenCalled();
  });
});
describe('useTarkov setTasksAndObjectivesUncompleted', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });
  it('uncompletes trimmed task and objective ids and skips blank or non-string ids', () => {
    const store = useTarkovStore();
    setState(store, (state) => {
      state.pvp.taskCompletions = {
        a: { complete: true, failed: false, timestamp: 1 },
        b: { complete: true, failed: false, timestamp: 1 },
      };
      state.pvp.taskObjectives = { o1: { complete: true }, o2: { complete: true } };
    });
    store.setTasksAndObjectivesUncompleted([' a ', '', '  ', 5 as never], ['o1 ', null as never]);
    expect(store.pvp.taskCompletions.a?.complete).toBe(false);
    expect(store.pvp.taskCompletions.b?.complete).toBe(true);
    expect(store.pvp.taskObjectives).toEqual({ o1: { complete: false }, o2: { complete: true } });
  });
  it('leaves state untouched when no id is usable', () => {
    const store = useTarkovStore();
    const before = JSON.stringify(store.$state);
    store.setTasksAndObjectivesUncompleted([' ', ''], []);
    expect(JSON.stringify(store.$state)).toBe(before);
  });
});
