import {
  GAME_MODE_VALUES,
  getGameModeSeasonNumber,
  isGameMode,
  type GameMode,
} from '@/utils/constants';
import type { SupabaseUser } from '@/types/supabase-plugin';
import type { SupabaseClient } from '@supabase/supabase-js';
/**
 * A browser-local test account for deployments without Supabase (development and Cloudflare Pages
 * previews). It never talks to a server: every row the app reads or writes lives in localStorage,
 * so reviewers can exercise signed-in screens without any production credential.
 */
export const PREVIEW_TEST_USER_ID = '00000000-0000-4000-8000-000000000001';
export const PREVIEW_TEST_HANDLE = 'preview';
export const PREVIEW_TEST_ACTIVE_KEY = 'tt:preview-test-account:active';
export const PREVIEW_TEST_DB_KEY = 'tt:preview-test-account:db';
const PREVIEW_TEST_CREATED_AT = '2026-01-15T00:00:00.000Z';
interface PreviewUserProgressRow {
  user_id: string;
  current_game_mode: GameMode;
  game_edition: number;
  tarkov_uid: number | null;
  updated_at: string;
}
export interface PreviewTestDb {
  handle: string | null;
  visibility: Record<GameMode, boolean>;
  preferences: Record<string, unknown>;
  userProgress: PreviewUserProgressRow;
  modeProgress: Partial<Record<GameMode, unknown>>;
}
type OperationKind = 'select' | 'insert' | 'update' | 'upsert';
interface Operation {
  kind: OperationKind;
  payload: unknown;
  columns: string;
  single: boolean;
}
/** Returns the rows an operation produced and may change `db`; the caller persists it. */
type TableHandler = (db: PreviewTestDb, operation: Operation) => unknown[];
const SUPPORTER_ROW = {
  tier: 'chad',
  status: 'active',
  type: 'subscription',
  has_ever_supported: true,
  expires_at: null,
  started_at: PREVIEW_TEST_CREATED_AT,
  one_time_tier: null,
  one_time_remaining_seconds: null,
  one_time_expires_at: null,
  stripe_subscription_id: 'sub_preview_demo',
};
export const createPreviewTestDb = (): PreviewTestDb => ({
  handle: PREVIEW_TEST_HANDLE,
  visibility: { pvp: true, pve: true, seasonal: false },
  preferences: {},
  userProgress: {
    user_id: PREVIEW_TEST_USER_ID,
    current_game_mode: 'pvp',
    game_edition: 3,
    tarkov_uid: null,
    updated_at: PREVIEW_TEST_CREATED_AT,
  },
  modeProgress: {},
});
let memoryFallbackDb: PreviewTestDb | null = null;
const cloneDb = (db: PreviewTestDb): PreviewTestDb => ({
  ...db,
  visibility: { ...db.visibility },
  preferences: { ...db.preferences },
  userProgress: { ...db.userProgress },
  modeProgress: { ...db.modeProgress },
});
const readStorage = (key: string): { ok: boolean; value: string | null } => {
  try {
    return { ok: true, value: localStorage.getItem(key) };
  } catch {
    return { ok: false, value: null };
  }
};
const writeStorage = (key: string, value: string | null): boolean => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const parseDb = (raw: string | null): Partial<PreviewTestDb> => {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isRecord(parsed) ? (parsed as Partial<PreviewTestDb>) : {};
  } catch {
    return {};
  }
};
export const readPreviewTestDb = (): PreviewTestDb => {
  const fallback = createPreviewTestDb();
  const storage = readStorage(PREVIEW_TEST_DB_KEY);
  if (!storage.ok && memoryFallbackDb) return cloneDb(memoryFallbackDb);
  const stored = parseDb(storage.value);
  return {
    handle: stored.handle === undefined ? fallback.handle : stored.handle,
    visibility: { ...fallback.visibility, ...stored.visibility },
    preferences: isRecord(stored.preferences) ? stored.preferences : fallback.preferences,
    userProgress: { ...fallback.userProgress, ...stored.userProgress },
    modeProgress: isRecord(stored.modeProgress) ? stored.modeProgress : fallback.modeProgress,
  };
};
export const writePreviewTestDb = (db: PreviewTestDb): void => {
  memoryFallbackDb = cloneDb(db);
  if (writeStorage(PREVIEW_TEST_DB_KEY, JSON.stringify(db))) memoryFallbackDb = null;
};
export const resetPreviewTestDb = (): void => {
  memoryFallbackDb = null;
  writeStorage(PREVIEW_TEST_DB_KEY, null);
};
export const isPreviewTestAccountActive = (): boolean =>
  readStorage(PREVIEW_TEST_ACTIVE_KEY).value === '1';
export const setPreviewTestAccountActive = (active: boolean): void => {
  writeStorage(PREVIEW_TEST_ACTIVE_KEY, active ? '1' : null);
};
export const createPreviewTestUser = (): SupabaseUser => ({
  id: PREVIEW_TEST_USER_ID,
  loggedIn: true,
  email: 'preview@tarkovtracker.local',
  displayName: 'PreviewOperator',
  username: 'preview_operator',
  avatarUrl: '/img/factions/USEC.webp',
  provider: 'discord',
  providers: ['discord'],
  createdAt: PREVIEW_TEST_CREATED_AT,
  lastLoginAt: new Date().toISOString(),
});
export const signedOutPreviewUser = (): Partial<SupabaseUser> => ({
  id: null,
  loggedIn: false,
  email: null,
  displayName: null,
  username: null,
  avatarUrl: null,
  provider: null,
  providers: null,
  createdAt: null,
  lastLoginAt: null,
});
const payloadRecord = (payload: unknown): Record<string, unknown> =>
  isRecord(payload) ? payload : {};
const handleRows = (db: PreviewTestDb): unknown[] => (db.handle ? [{ handle: db.handle }] : []);
const profileHandlesHandler: TableHandler = (db, { kind, payload }) => {
  if (kind !== 'select') {
    const handle = payloadRecord(payload).handle;
    db.handle = typeof handle === 'string' ? handle : db.handle;
  }
  return handleRows(db);
};
const SELECT_ALL = '*';
const supportersHandler: TableHandler = () => [SUPPORTER_ROW];
const preferencesRows = (db: PreviewTestDb, columns: string): unknown[] => {
  if (columns === SELECT_ALL) {
    return Object.keys(db.preferences).length ? [{ ...db.preferences }] : [];
  }
  return [{ show_supporter_badge: true, ...db.preferences }];
};
const preferencesHandler: TableHandler = (db, { kind, payload, columns }) => {
  if (kind !== 'select') Object.assign(db.preferences, payloadRecord(payload));
  return preferencesRows(db, columns);
};
const userProgressHandler: TableHandler = (db, { kind, payload }) => {
  if (kind !== 'select') {
    Object.assign(db.userProgress, payloadRecord(payload), { user_id: PREVIEW_TEST_USER_ID });
  }
  return [{ ...db.userProgress }];
};
const modeRow = (db: PreviewTestDb, mode: GameMode, withProgress: boolean) => ({
  game_mode: mode,
  season_number: getGameModeSeasonNumber(mode),
  profile_public: db.visibility[mode] === true,
  ...(withProgress
    ? { progress_data: db.modeProgress[mode], progress_updated_at: db.userProgress.updated_at }
    : {}),
});
const modeProgressHandler: TableHandler = (db, { columns }) => {
  const withProgress = columns.includes('progress_data');
  const modes = withProgress
    ? GAME_MODE_VALUES.filter((mode) => db.modeProgress[mode] !== undefined)
    : GAME_MODE_VALUES;
  return modes.map((mode) => modeRow(db, mode, withProgress));
};
const TABLE_HANDLERS: Record<string, TableHandler> = {
  supporters: supportersHandler,
  profile_handles: profileHandlesHandler,
  user_preferences: preferencesHandler,
  user_progress: userProgressHandler,
  user_game_mode_progress: modeProgressHandler,
};
const selectedColumns = (columns: unknown): string =>
  typeof columns === 'string' ? columns : SELECT_ALL;
const resolveOperation = (table: string, operation: Operation): { data: unknown; error: null } => {
  const db = readPreviewTestDb();
  const rows = TABLE_HANDLERS[table]!(db, operation);
  if (operation.kind !== 'select') writePreviewTestDb(db);
  return { data: operation.single ? (rows[0] ?? null) : rows, error: null };
};
const markSingle = (operation: Operation): void => {
  operation.single = true;
};
const startWrite =
  (kind: OperationKind) =>
  (operation: Operation, args: unknown[]): void => {
    operation.kind = kind;
    operation.payload = args[0];
  };
const CALL_HANDLERS: Record<string, (operation: Operation, args: unknown[]) => void> = {
  single: markSingle,
  maybeSingle: markSingle,
  insert: startWrite('insert'),
  update: startWrite('update'),
  upsert: startWrite('upsert'),
  select: (operation, args) => {
    operation.columns = selectedColumns(args[0]);
  },
};
const applyCall = (operation: Operation, prop: string | symbol, args: unknown[]): void => {
  if (typeof prop === 'string' && Object.hasOwn(CALL_HANDLERS, prop)) {
    CALL_HANDLERS[prop]!(operation, args);
  }
};
/** A chainable PostgREST-style builder that resolves from the local database. */
const createQuery = (table: string) => {
  const operation: Operation = {
    kind: 'select',
    payload: undefined,
    columns: SELECT_ALL,
    single: false,
  };
  const query: unknown = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          const result = Promise.resolve(resolveOperation(table, operation));
          return result.then.bind(result);
        }
        return (...args: unknown[]) => {
          applyCall(operation, prop, args);
          return query;
        };
      },
    }
  );
  return query;
};
const applySyncedModes = (db: PreviewTestDb, modes: unknown): void => {
  for (const [mode, progress] of Object.entries(payloadRecord(modes))) {
    if (isGameMode(mode)) db.modeProgress[mode] = progress;
  }
  db.userProgress.updated_at = new Date().toISOString();
};
const applyVisibility = (db: PreviewTestDb, args: Record<string, unknown>): void => {
  const mode = args.p_game_mode;
  if (isGameMode(mode)) db.visibility[mode] = args.p_profile_public === true;
};
const RPC_HANDLERS: Record<string, (db: PreviewTestDb, args: Record<string, unknown>) => void> = {
  set_game_mode_profile_visibility: applyVisibility,
  sync_user_game_mode_progress: (db, args) => {
    applySyncedModes(db, args.p_modes);
    db.userProgress.current_game_mode = isGameMode(args.p_current_game_mode)
      ? args.p_current_game_mode
      : db.userProgress.current_game_mode;
  },
};
const runPreviewRpc = (name: string, args: unknown): { data: null; error: null } => {
  const handler = Object.hasOwn(RPC_HANDLERS, name) ? RPC_HANDLERS[name] : undefined;
  if (handler) {
    const db = readPreviewTestDb();
    handler(db, payloadRecord(args));
    writePreviewTestDb(db);
  }
  return { data: null, error: null };
};
/**
 * Wraps the offline Supabase stub so that, while the preview account is active, the tables the
 * profile, sharing, supporter, and progress features use are served from the local database.
 */
export const buildPreviewStubClient = (
  base: SupabaseClient,
  isActive: () => boolean
): SupabaseClient => {
  const client = Object.create(base) as SupabaseClient;
  const stub = base as unknown as {
    from: (table: string) => unknown;
    rpc: (name: string, args?: unknown) => Promise<unknown>;
  };
  Object.assign(client, {
    from: (table: string) =>
      isActive() && Object.hasOwn(TABLE_HANDLERS, table) ? createQuery(table) : stub.from(table),
    rpc: (name: string, args?: unknown) =>
      isActive() ? Promise.resolve(runPreviewRpc(name, args)) : stub.rpc(name, args),
  });
  return client;
};
/** The shape `/api/profile/...` would return for the preview account's public mode. */
export const buildPreviewSharedProfile = (mode: GameMode | 'default') => {
  const db = readPreviewTestDb();
  const resolved: GameMode = mode === 'default' ? 'pvp' : mode;
  const publicModes = GAME_MODE_VALUES.filter((candidate) => db.visibility[candidate]);
  if (!db.visibility[resolved]) return null;
  return {
    data: db.modeProgress[resolved] ?? {},
    gameEdition: db.userProgress.game_edition,
    mode: resolved,
    publicModes,
    supporterBadge: 'active_subscriber',
    visibility: 'public' as const,
  };
};
