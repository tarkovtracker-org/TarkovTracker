import { stripLegacyXpOffset } from '@/utils/progressSanitizers';
import type { UserState } from '@/stores/progressState';
import type { UserProgressData, ManualActivityAction, ManualActivityType } from '@/types/progress';
import type { GameMode } from '@/utils/constants';
import type { ApiTaskUpdateState } from '@tarkovtracker/progress-contracts/apiTaskUpdates';
// Inactive transaction substrate. No application caller uses this database yet.
const modes: readonly GameMode[] = ['pvp', 'pve', 'seasonal'];
const storeName = 'records';
const sessionKey = 'session';
type Owner = string | null;
type Epochs = Record<GameMode, number>;
export type ProgressOwnerToken = { owner: Owner; generation: number };
export type ProgressRepositorySnapshot = {
  version: 1;
  owner: Owner;
  revision: number;
  epochs: Epochs;
  deleted: boolean;
  state: UserState | null;
  /** Exact first-import bytes; kept independently of subsequent authoritative edits. */
  legacyRaw: string | null;
};
export type ProgressRepositoryCommit = {
  token: ProgressOwnerToken;
  expectedRevision: number;
  state: UserState;
} & (
  | { kind: 'edit' }
  | { kind: 'import'; legacyRaw: string }
  | { kind: 'reset'; resetModes: readonly GameMode[] }
);
export class ProgressRepositoryConflict extends Error {
  constructor(public readonly reason: 'session' | 'revision' | 'epoch' | 'deleted' | 'import') {
    super(`Progress transaction rejected: ${reason}`);
    this.name = 'ProgressRepositoryConflict';
  }
}
type RecordKind = 'session' | 'owner';
export class ProgressRepositoryDataError extends Error {
  constructor(
    public readonly recordKind: RecordKind,
    public readonly reason: 'shape' | 'version' | 'owner' | 'epoch'
  ) {
    super(`Progress ${recordKind} record rejected: ${reason}`);
    this.name = 'ProgressRepositoryDataError';
  }
}
type RecordEntry = { exists: false } | { exists: true; value: unknown };
const requireShape = (valid: boolean, kind: RecordKind): void => {
  if (!valid) throw new ProgressRepositoryDataError(kind, 'shape');
};
const isPlainRecord = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const requireRecord = (value: unknown, kind: RecordKind): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new ProgressRepositoryDataError(kind, 'shape');
  requireShape(isPlainRecord(value), kind);
  return value as Record<string, unknown>;
};
const requireVersion = (value: Record<string, unknown>, kind: RecordKind): void => {
  if (value.version !== 1) throw new ProgressRepositoryDataError(kind, 'version');
};
const requireOwner = (value: unknown, kind: RecordKind): void => {
  if (value === null) return;
  requireShape(typeof value === 'string' && value.length > 0, kind);
};
const isOwnerArgument = (value: unknown): value is Owner =>
  value === null || (typeof value === 'string' && value.length > 0);
const requireCounter = (value: unknown, kind: RecordKind): void => {
  requireShape(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0, kind);
};
const requireNullableText = (value: unknown, kind: RecordKind): void =>
  requireShape(value === null || typeof value === 'string', kind);
const decodeSession = (entry: RecordEntry): ProgressOwnerToken | undefined => {
  if (!entry.exists) return undefined;
  const value = requireRecord(entry.value, 'session');
  requireVersion(value, 'session');
  requireOwner(value.owner, 'session');
  requireCounter(value.generation, 'session');
  return { owner: value.owner as Owner, generation: value.generation as number };
};
const nextOwnerToken = (
  previous: ProgressOwnerToken | undefined,
  owner: Owner,
  renew: boolean
): ProgressOwnerToken => {
  if (!previous) return { owner, generation: 1 };
  return { owner, generation: previous.generation + Number(previous.owner !== owner || renew) };
};
const decodeEpochs = (value: unknown): Epochs => {
  const record = requireRecord(value, 'owner');
  modes.forEach((mode) => requireCounter(record[mode], 'owner'));
  return record as Epochs;
};
type ValidationWork = () => void;
type ValueCheck = (value: unknown, work?: ValidationWork) => void;
const finite: ValueCheck = (value) =>
  requireShape(typeof value === 'number' && Number.isFinite(value), 'owner');
const text: ValueCheck = (value) => requireShape(typeof value === 'string', 'owner');
const boolean: ValueCheck = (value) => requireShape(typeof value === 'boolean', 'owner');
const counter: ValueCheck = (value) => requireCounter(value, 'owner');
const positiveCounter: ValueCheck = (value) =>
  requireShape(typeof value === 'number' && Number.isSafeInteger(value) && value > 0, 'owner');
const optional =
  (check: ValueCheck): ValueCheck =>
  (value, work) => {
    if (value !== undefined) check(value, work);
  };
const fields = (
  value: unknown,
  checks: Record<string, ValueCheck>,
  work?: ValidationWork
): void => {
  const record = requireRecord(value, 'owner');
  Object.entries(checks).forEach(([key, check]) => {
    work?.();
    check(record[key], work);
  });
};
const map =
  (check: ValueCheck): ValueCheck =>
  (value, work) => {
    Object.values(requireRecord(value, 'owner')).forEach((entry) => {
      work?.();
      check(entry, work);
    });
  };
const list =
  (check: ValueCheck): ValueCheck =>
  (value, work) => {
    requireShape(Array.isArray(value), 'owner');
    for (const entry of value as unknown[]) {
      work?.();
      check(entry, work);
    }
  };
const choice =
  (choices: Record<string, true>): ValueCheck =>
  (value) => {
    text(value);
    requireShape(Object.hasOwn(choices, value as string), 'owner');
  };
const completion: ValueCheck = (value, work) =>
  fields(value, { complete: optional(boolean), timestamp: optional(finite) }, work);
const objective: ValueCheck = (value, work) =>
  fields(
    value,
    {
      complete: optional(boolean),
      timestamp: optional(finite),
      count: optional(finite),
    },
    work
  );
const task: ValueCheck = (value, work) =>
  fields(
    value,
    {
      complete: optional(boolean),
      failed: optional(boolean),
      active: optional(boolean),
      timestamp: optional(finite),
      manual: optional(boolean),
    },
    work
  );
const chapter: ValueCheck = (value, work) => {
  completion(value, work);
  fields(value, { objectives: optional(map(completion)) }, work);
};
const apiStates = {
  active: true,
  completed: true,
  failed: true,
  uncompleted: true,
} satisfies Record<ApiTaskUpdateState, true>;
const activityTypes = { task: true, hideout: true, item: true, system: true } satisfies Record<
  ManualActivityType,
  true
>;
const activityActions = {
  active: true,
  complete: true,
  uncomplete: true,
  fail: true,
  reset_failed: true,
  upgrade: true,
  needed: true,
  sync: true,
  available: true,
} satisfies Record<ManualActivityAction, true>;
const apiTask: ValueCheck = (value, work) =>
  fields(value, { id: text, state: choice(apiStates) }, work);
const apiUpdate: ValueCheck = (value, work) =>
  fields(
    value,
    {
      id: text,
      at: finite,
      source: choice({ api: true }),
      tasks: optional(list(apiTask)),
      taskCount: optional(counter),
    },
    work
  );
const manualActivity: ValueCheck = (value, work) =>
  fields(
    value,
    {
      id: text,
      timestamp: finite,
      type: choice(activityTypes),
      action: choice(activityActions),
      title: text,
      details: optional(text),
    },
    work
  );
// Compile-time completeness: additions to the known persisted contract require an explicit check.
// Missing optional fields and opaque extensions are retained; no sanitizer/defaulting runs here.
const modeChecks = {
  level: finite,
  pmcFaction: choice({ USEC: true, BEAR: true }),
  displayName: (value: unknown) => requireNullableText(value, 'owner'),
  taskObjectives: map(objective),
  taskCompletions: map(task),
  taskAvailability: optional(
    map((value, work) => fields(value, { requirements: text, timestamp: finite }, work))
  ),
  hideoutParts: map(objective),
  hideoutModules: map(completion),
  traders: map((value, work) => fields(value, { level: finite, reputation: finite }, work)),
  skills: map(finite),
  prestigeLevel: finite,
  prestigeStartedAt: optional(counter),
  progressEpoch: optional(counter),
  skillOffsets: map(finite),
  achievements: optional(
    map((value, work) => fields(value, { complete: boolean, timestamp: positiveCounter }, work))
  ),
  storyChapters: map(chapter),
  lastApiUpdate: optional(apiUpdate),
  apiUpdateHistory: optional(list(apiUpdate)),
  manualActivityHistory: optional(list(manualActivity)),
  manualActivityEpoch: optional(counter),
} satisfies Record<keyof Required<UserProgressData>, ValueCheck>;
const validateModeState = (value: unknown, expectedEpoch: number, work?: ValidationWork): void => {
  const mode = requireRecord(value, 'owner');
  fields(mode, modeChecks, work);
  const epoch = mode.progressEpoch === undefined ? 0 : mode.progressEpoch;
  requireCounter(epoch, 'owner');
  if (epoch !== expectedEpoch) throw new ProgressRepositoryDataError('owner', 'epoch');
};
const validateStateMetadata = (state: Record<string, unknown>): void => {
  requireShape(modes.includes(state.currentGameMode as GameMode), 'owner');
  requireCounter(state.gameEdition, 'owner');
  if (state.tarkovUid !== null) requireCounter(state.tarkovUid, 'owner');
  if (state.seasonalSeasonNumber === undefined) return;
  requireCounter(state.seasonalSeasonNumber, 'owner');
  requireShape((state.seasonalSeasonNumber as number) > 0, 'owner');
};
const validateEmptySnapshot = (snapshot: ProgressRepositorySnapshot): void => {
  requireShape(snapshot.state === null && snapshot.legacyRaw === null, 'owner');
  if (snapshot.deleted) {
    requireShape(snapshot.revision > 0, 'owner');
    return;
  }
  requireShape(
    snapshot.revision === 0 && modes.every((mode) => snapshot.epochs[mode] === 0),
    'owner'
  );
};
const validateSnapshotState = (
  snapshot: ProgressRepositorySnapshot,
  work?: ValidationWork
): void => {
  if (snapshot.deleted || snapshot.state === null) {
    validateEmptySnapshot(snapshot);
    return;
  }
  const state = requireRecord(snapshot.state, 'owner');
  requireShape(snapshot.revision > 0, 'owner');
  validateStateMetadata(state);
  modes.forEach((mode) => validateModeState(state[mode], snapshot.epochs[mode], work));
};
const stripLegacyStateOffsets = (state: UserState): UserState => ({
  ...state,
  pvp: stripLegacyXpOffset(state.pvp),
  pve: stripLegacyXpOffset(state.pve),
  seasonal: stripLegacyXpOffset(state.seasonal),
});
/** Validate before retiring the legacy XP offset; rejected originals remain untouched. */
const decodeSnapshot = (
  entry: RecordEntry,
  owner: Owner,
  work?: ValidationWork
): ProgressRepositorySnapshot => {
  if (!entry.exists) return emptySnapshot(owner);
  const value = requireRecord(entry.value, 'owner');
  requireVersion(value, 'owner');
  requireOwner(value.owner, 'owner');
  if (value.owner !== owner) throw new ProgressRepositoryDataError('owner', 'owner');
  requireCounter(value.revision, 'owner');
  decodeEpochs(value.epochs);
  requireShape(typeof value.deleted === 'boolean', 'owner');
  requireNullableText(value.legacyRaw, 'owner');
  const snapshot = value as ProgressRepositorySnapshot;
  validateSnapshotState(snapshot, work);
  return snapshot.state
    ? { ...snapshot, state: stripLegacyStateOffsets(snapshot.state) }
    : snapshot;
};
const ownerKey = (owner: Owner): string => `owner:${JSON.stringify(owner)}`;
const emptySnapshot = (owner: Owner): ProgressRepositorySnapshot => ({
  version: 1,
  owner,
  revision: 0,
  epochs: { pvp: 0, pve: 0, seasonal: 0 },
  deleted: false,
  state: null,
  legacyRaw: null,
});
const assertSession = (
  current: ProgressOwnerToken | undefined,
  token: ProgressOwnerToken
): void => {
  if (current?.owner !== token.owner || current.generation !== token.generation)
    throw new ProgressRepositoryConflict('session');
};
const assertRevision = (current: ProgressRepositorySnapshot, revision: number): void => {
  if (current.revision !== revision) throw new ProgressRepositoryConflict('revision');
};
const epochOf = (state: UserState, mode: GameMode): number => state[mode].progressEpoch ?? 0;
const epochsOf = (state: UserState): Epochs =>
  Object.fromEntries(modes.map((mode) => [mode, epochOf(state, mode)])) as Epochs;
const assertFiniteEpochs = (epochs: Epochs): void => {
  if (modes.some((mode) => !Number.isSafeInteger(epochs[mode]) || epochs[mode] < 0))
    throw new ProgressRepositoryConflict('epoch');
};
const assertImport = (
  current: ProgressRepositorySnapshot,
  input: ProgressRepositoryCommit
): void => {
  if (input.kind === 'import' && current.revision !== 0)
    throw new ProgressRepositoryConflict('import');
};
const incrementRevision = (revision: number): number => {
  const next = revision + 1;
  if (!Number.isSafeInteger(next)) throw new ProgressRepositoryConflict('revision');
  return next;
};
const resetMetadata = (
  input: Extract<ProgressRepositoryCommit, { kind: 'reset' }>,
  previous: UserState
): UserState => (modes.every((mode) => input.resetModes.includes(mode)) ? input.state : previous);
const stateForCommit = (
  current: ProgressRepositorySnapshot,
  input: ProgressRepositoryCommit
): UserState => {
  if (input.kind !== 'reset') return input.state;
  const previous = current.state ?? input.state;
  const metadata = resetMetadata(input, previous);
  return {
    ...metadata,
    ...Object.fromEntries(
      modes.map((mode) => [
        mode,
        input.resetModes.includes(mode) ? input.state[mode] : previous[mode],
      ])
    ),
    seasonalSeasonNumber: input.resetModes.includes('seasonal')
      ? input.state.seasonalSeasonNumber
      : previous.seasonalSeasonNumber,
  } as UserState;
};
const expectedEpoch = (
  current: ProgressRepositorySnapshot,
  input: ProgressRepositoryCommit,
  mode: GameMode
): number => {
  if (input.kind === 'import') return epochOf(input.state, mode);
  const reset = input.kind === 'reset' && input.resetModes.includes(mode);
  return current.epochs[mode] + Number(reset);
};
const nextSnapshot = (
  current: ProgressRepositorySnapshot,
  input: ProgressRepositoryCommit
): ProgressRepositorySnapshot => {
  assertRevision(current, input.expectedRevision);
  if (current.deleted) throw new ProgressRepositoryConflict('deleted');
  assertImport(current, input);
  const state = stripLegacyStateOffsets(stateForCommit(current, input));
  const epochs = epochsOf(state);
  assertFiniteEpochs(epochs);
  if (modes.some((mode) => epochs[mode] !== expectedEpoch(current, input, mode)))
    throw new ProgressRepositoryConflict('epoch');
  return {
    ...current,
    revision: incrementRevision(current.revision),
    epochs,
    state,
    legacyRaw: input.kind === 'import' ? input.legacyRaw : current.legacyRaw,
  };
};
/** Connections the browser closed, released for an upgrade, or lost; owners reopen instead. */
const closedDatabases = new WeakSet<IDBDatabase>();
/** The connection refused to start a transaction, so no callback ran and a retry is safe. */
export class ProgressDatabaseClosed extends Error {
  constructor(cause: unknown) {
    super('Progress database connection is closed', { cause });
    this.name = 'ProgressDatabaseClosed';
  }
}
const isClosedConnectionError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'InvalidStateError';
const startTransaction = (db: IDBDatabase, mode: IDBTransactionMode): IDBTransaction => {
  try {
    return db.transaction(storeName, mode, { durability: 'strict' });
  } catch (error) {
    if (!isClosedConnectionError(error)) throw error;
    closedDatabases.add(db);
    throw new ProgressDatabaseClosed(error);
  }
};
/** WebKit reports a lost IDB server as UnknownError; later transactions on that handle also fail. */
const markLostConnection = (db: IDBDatabase, error: DOMException | null): void => {
  if (error?.name === 'UnknownError') closedDatabases.add(db);
};
const DATABASE_OPEN_TIMEOUT_MS = 5000;
type DatabaseOpenSettlement = { settled: boolean; timer: ReturnType<typeof setTimeout> };
const rejectDatabaseOpen = (
  state: DatabaseOpenSettlement,
  reject: (error: unknown) => void,
  error: unknown
): void => {
  if (state.settled) return;
  state.settled = true;
  clearTimeout(state.timer);
  reject(error);
};
const finishDatabaseOpen = (
  request: IDBOpenDBRequest,
  state: DatabaseOpenSettlement,
  resolve: (db: IDBDatabase) => void
): void => {
  if (state.settled) {
    request.result.close();
    return;
  }
  state.settled = true;
  clearTimeout(state.timer);
  const db = request.result;
  db.onversionchange = () => {
    closedDatabases.add(db);
    db.close();
  };
  db.onclose = () => closedDatabases.add(db);
  resolve(db);
};
const openDatabase = (factory: IDBFactory, name: string): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    const state: DatabaseOpenSettlement = {
      settled: false,
      timer: setTimeout(
        () =>
          rejectDatabaseOpen(
            state,
            reject,
            new DOMException('Progress database open timed out', 'TimeoutError')
          ),
        DATABASE_OPEN_TIMEOUT_MS
      ),
    };
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => rejectDatabaseOpen(state, reject, request.error);
    request.onblocked = () =>
      rejectDatabaseOpen(
        state,
        reject,
        new DOMException('Progress database upgrade blocked', 'InvalidStateError')
      );
    request.onsuccess = () => finishDatabaseOpen(request, state, resolve);
  });
/** No async callback is accepted: every read/check/write stays in native IDB request callbacks. */
const transaction = <T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (
    store: IDBObjectStore,
    finish: (result: T) => void,
    fail: (error: unknown) => void
  ) => void
): Promise<T> =>
  new Promise((resolve, reject) => {
    const tx = startTransaction(db, mode);
    let result: T;
    let failure: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => {
      markLostConnection(db, tx.error);
      reject(failure ?? tx.error ?? new DOMException('Progress transaction aborted', 'AbortError'));
    };
    const fail = (error: unknown) => {
      failure = error;
      tx.abort();
    };
    try {
      operation(
        tx.objectStore(storeName),
        (value) => {
          result = value;
        },
        fail
      );
    } catch (error) {
      fail(error);
    }
  });
/** A cursor distinguishes a missing key from a corrupt key storing null or undefined. */
const readEntry = (
  store: IDBObjectStore,
  key: string,
  receive: (entry: RecordEntry) => void,
  fail: (error: unknown) => void
): void => {
  const request = store.openCursor(key);
  request.onsuccess = () => {
    try {
      const cursor = request.result;
      receive(cursor === null ? { exists: false } : { exists: true, value: cursor.value });
    } catch (error) {
      fail(error);
    }
  };
};
const withOwner = <T>(
  store: IDBObjectStore,
  token: ProgressOwnerToken,
  finish: (result: T) => void,
  fail: (error: unknown) => void,
  operation: (current: ProgressRepositorySnapshot) => T
): void => {
  readEntry(
    store,
    sessionKey,
    (entry) => {
      assertSession(decodeSession(entry), token);
      readEntry(
        store,
        ownerKey(token.owner),
        (ownerEntry) => {
          finish(operation(decodeSnapshot(ownerEntry, token.owner)));
        },
        fail
      );
    },
    fail
  );
};
/** Explicit construction keeps the experimental schema outside runtime hydration and save paths. */
export const openProgressRepository = async (factory: IDBFactory, name: string) => {
  const db = await openDatabase(factory, name);
  const read = (request: ProgressOwnerToken) => {
    const token = structuredClone(request);
    return transaction<ProgressRepositorySnapshot>(db, 'readonly', (store, finish, fail) =>
      withOwner(store, token, finish, fail, (current) => current)
    );
  };
  // CAS retry must reread and reapply the original intent, never relabel the stale envelope's revision.
  const commit = (request: ProgressRepositoryCommit) => {
    const input = structuredClone(request);
    return transaction<ProgressRepositorySnapshot>(db, 'readwrite', (store, finish, fail) =>
      withOwner(store, input.token, finish, fail, (current) => {
        const next = decodeSnapshot(
          { exists: true, value: nextSnapshot(current, input) },
          input.token.owner
        );
        store.put(next, ownerKey(input.token.owner));
        return next;
      })
    );
  };
  const remove = (request: ProgressOwnerToken, expectedRevision: number) => {
    const token = structuredClone(request);
    return transaction<ProgressRepositorySnapshot>(db, 'readwrite', (store, finish, fail) =>
      withOwner(store, token, finish, fail, (current) => {
        assertRevision(current, expectedRevision);
        const epochs = Object.fromEntries(
          modes.map((mode) => [mode, current.epochs[mode] + 1])
        ) as Epochs;
        assertFiniteEpochs(epochs);
        const next = {
          ...current,
          epochs,
          deleted: true,
          state: null,
          legacyRaw: null,
          revision: incrementRevision(current.revision),
        };
        decodeSnapshot({ exists: true, value: next }, token.owner);
        store.put(next, ownerKey(token.owner));
        return next;
      })
    );
  };
  const activateOwner = (owner: Owner, renew = false) => {
    if (!isOwnerArgument(owner)) return Promise.reject(new TypeError('Invalid progress owner'));
    return transaction<ProgressOwnerToken>(db, 'readwrite', (store, finish, fail) => {
      readEntry(
        store,
        sessionKey,
        (entry) => {
          const token = nextOwnerToken(decodeSession(entry), owner, renew);
          if (!Number.isSafeInteger(token.generation))
            throw new ProgressRepositoryConflict('session');
          readEntry(
            store,
            ownerKey(owner),
            (ownerEntry) => {
              decodeSnapshot(ownerEntry, owner);
              store.put({ version: 1, ...token }, sessionKey);
              finish(token);
            },
            fail
          );
        },
        fail
      );
    });
  };
  return { activateOwner, read, commit, remove, close: () => db.close() };
};
/** Exact runtime envelope, including ownership, mode clocks and opaque recovery bytes. */
export type ActiveProgressRecord = {
  version: 1;
  revision: number;
  raw: string | null;
  legacyRaw: string | null;
  legacyUpdates?: Array<string | null>;
  lastLegacyRaw?: string | null;
  legacyRecoveryOverflow?: boolean;
};
const activeKey = 'active-envelope';
const initialActiveRecord = (legacyRaw: string | null): ActiveProgressRecord => {
  requireNullableText(legacyRaw, 'owner');
  return { version: 1, revision: 0, raw: legacyRaw, legacyRaw };
};
const decodeActiveRecord = (entry: RecordEntry, legacyRaw: string | null): ActiveProgressRecord => {
  if (!entry.exists) return initialActiveRecord(legacyRaw);
  const value = requireRecord(entry.value, 'owner');
  requireVersion(value, 'owner');
  requireCounter(value.revision, 'owner');
  requireNullableText(value.raw, 'owner');
  requireNullableText(value.legacyRaw, 'owner');
  if (value.lastLegacyRaw !== undefined) requireNullableText(value.lastLegacyRaw, 'owner');
  validateLegacyOverflow(value.legacyRecoveryOverflow);
  validateLegacyUpdates(value.legacyUpdates);
  return value as ActiveProgressRecord;
};
const validateLegacyOverflow = (value: unknown): void => {
  if (value !== undefined) requireShape(typeof value === 'boolean', 'owner');
};
const MAX_LEGACY_SNAPSHOTS = 20;
const MAX_LEGACY_CHARACTERS = 5 * 1024 * 1024;
export const exceedsLegacyRecoveryLimits = (updates: Array<string | null>, raw: string): boolean =>
  updates.length >= MAX_LEGACY_SNAPSHOTS ||
  updates.reduce((total, copy) => total + (copy?.length ?? 0), raw.length) > MAX_LEGACY_CHARACTERS;
const appendLegacySnapshot = (current: ActiveProgressRecord, raw: string): ActiveProgressRecord => {
  const updates = current.legacyUpdates ?? [];
  if (exceedsLegacyRecoveryLimits(updates, raw)) {
    return current.legacyRecoveryOverflow ? current : { ...current, legacyRecoveryOverflow: true };
  }
  return { ...current, lastLegacyRaw: raw, legacyUpdates: [...updates, raw] };
};
const validateLegacyUpdates = (values: unknown): void => {
  if (values === undefined) return;
  requireShape(Array.isArray(values), 'owner');
  (values as unknown[]).forEach((value) => requireNullableText(value, 'owner'));
};
const isKnownLegacySnapshot = (current: ActiveProgressRecord, raw: string | null): boolean =>
  raw === current.legacyRaw || (current.legacyUpdates ?? []).includes(raw);
const observeLegacyRecord = (
  current: ActiveProgressRecord,
  source: string | null | (() => string | null)
): ActiveProgressRecord => {
  try {
    return captureLegacyRecord(current, resolveLegacyRaw(source));
  } catch {
    return current;
  }
};
const captureLegacyRecord = (
  current: ActiveProgressRecord,
  raw: string | null
): ActiveProgressRecord => {
  const last = current.lastLegacyRaw === undefined ? current.legacyRaw : current.lastLegacyRaw;
  if (raw === last) return current;
  return captureChangedLegacyRecord(current, raw);
};
const captureChangedLegacyRecord = (
  current: ActiveProgressRecord,
  raw: string | null
): ActiveProgressRecord => {
  if (isKnownLegacySnapshot(current, raw)) return { ...current, lastLegacyRaw: raw };
  if (raw === null) return { ...current, lastLegacyRaw: raw };
  return appendLegacySnapshot(current, raw);
};
const resolveLegacyRaw = (source: string | null | (() => string | null)): string | null =>
  typeof source === 'function' ? source() : source;
const withActiveRecord = <T>(
  store: IDBObjectStore,
  token: ProgressOwnerToken,
  legacyRaw: string | null | (() => string | null),
  finish: (value: T) => void,
  fail: (error: unknown) => void,
  operation: (current: ActiveProgressRecord, exists: boolean) => T,
  initialized = false
): void => {
  readEntry(
    store,
    sessionKey,
    (session) => {
      assertSession(decodeSession(session), token);
      readEntry(
        store,
        activeKey,
        (entry) => {
          if (initialized && !entry.exists) throw new ProgressRepositoryConflict('import');
          finish(
            operation(
              decodeActiveRecord(entry, entry.exists ? null : resolveLegacyRaw(legacyRaw)),
              entry.exists
            )
          );
        },
        fail
      );
    },
    fail
  );
};
/** Runtime bytes are opaque here: application retention/quarantine decides how to interpret them. */
export const openActiveProgressRepository = async (factory: IDBFactory, name: string) => {
  const db = await openDatabase(factory, name);
  const activateOwner = (
    owner: Owner,
    renew = false,
    canContinue = () => true
  ): Promise<ProgressOwnerToken> => {
    if (!isOwnerArgument(owner)) return Promise.reject(new TypeError('Invalid progress owner'));
    return transaction(db, 'readwrite', (store, finish, fail) => {
      readEntry(
        store,
        sessionKey,
        (entry) => {
          if (!canContinue()) throw new ProgressRepositoryConflict('session');
          const previous = decodeSession(entry);
          const token = nextOwnerToken(previous, owner, renew);
          requireCounter(token.generation, 'session');
          // Reopening the same session must remain readable even when every put hits quota.
          if (previous?.generation !== token.generation)
            store.put({ version: 1, ...token }, sessionKey);
          finish(token);
        },
        fail
      );
    });
  };
  const read = (
    request: ProgressOwnerToken,
    legacyRaw: string | null | (() => string | null),
    observeLegacy = true
  ): Promise<ActiveProgressRecord> => {
    const token = structuredClone(request);
    return transaction(db, 'readwrite', (store, finish, fail) => {
      withActiveRecord(store, token, legacyRaw, finish, fail, (current, exists) => {
        const observed =
          observeLegacy && typeof legacyRaw === 'function'
            ? observeLegacyRecord(current, legacyRaw)
            : current;
        if (!exists || observed !== current) store.put(observed, activeKey);
        return observed;
      });
    });
  };
  const mutate = <T>(
    request: ProgressOwnerToken,
    operation: (current: ActiveProgressRecord) => {
      raw: string | null;
      result: T;
      recovery?: Pick<
        ActiveProgressRecord,
        'legacyRaw' | 'legacyUpdates' | 'lastLegacyRaw' | 'legacyRecoveryOverflow'
      >;
    }
  ): Promise<{ committed: ActiveProgressRecord; result: T }> => {
    const token = structuredClone(request);
    return transaction(db, 'readwrite', (store, finish, fail) => {
      withActiveRecord(
        store,
        token,
        null,
        finish,
        fail,
        (current) => {
          const next = operation(structuredClone(current));
          const committed = decodeActiveRecord(
            {
              exists: true,
              value: {
                ...current,
                ...next.recovery,
                revision: incrementRevision(current.revision),
                raw: next.raw,
              },
            },
            null
          );
          store.put(committed, activeKey);
          return { committed, result: next.result };
        },
        true
      );
    });
  };
  const close = () => {
    closedDatabases.add(db);
    db.close();
  };
  return { activateOwner, read, mutate, close, isClosed: () => closedDatabases.has(db) };
};
