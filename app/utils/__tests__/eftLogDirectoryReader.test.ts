import { describe, expect, it, vi } from 'vitest';
import {
  EFT_LOG_INCREMENTAL_OVERLAP_MS,
  parseEftSessionFolderTimestamp,
  readEftLogDirectory,
  type EftLogDirectoryLike,
} from '@/utils/eftLogDirectoryReader';
type Tree = { [name: string]: Tree | string };
const getFileSpies: Array<ReturnType<typeof vi.fn>> = [];
function build(name: string, tree: Tree): EftLogDirectoryLike & { kind: 'directory' } {
  const entries = Object.entries(tree).map(([entryName, value]) => {
    if (typeof value === 'string') {
      const getFile = vi.fn(async () => new File([value], entryName));
      getFileSpies.push(getFile);
      return { kind: 'file', name: entryName, getFile };
    }
    return build(entryName, value);
  });
  return {
    kind: 'directory',
    name,
    values: async function* () {
      for (const entry of entries) yield entry as never;
    },
  };
}
const opts = (extra: { since?: number; signal?: AbortSignal } = {}) => ({
  signal: extra.signal ?? new AbortController().signal,
  since: extra.since,
  onProgress: vi.fn(),
});
const notificationName = (session: string) => `${session.slice(4)} push-notifications_000.log`;
const SESSION_A = 'log_2026.02.20_10-00-00_1.2.0.0.47888';
const SESSION_B = 'log_2026.02.25_10-00-00_1.2.0.0.47888';
const SESSION_C = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
const logs = () =>
  build('Logs', {
    [SESSION_A]: {
      [notificationName(SESSION_A)]: '',
      'errors.log': 'noise',
      'nvidia.log': 'noise',
    },
    [SESSION_B]: { [notificationName(SESSION_B)]: '' },
    [SESSION_C]: { [notificationName(SESSION_C)]: '' },
    log_arena_2026_02_26: { 'arena push-notifications_000.log': '' },
    'log_Arena_2026.02.27_10-00-00_1.2.0.0.1': { [notificationName('log_x')]: '' },
    traces: { 'trace.log': 'noise' },
  });
describe('parseEftSessionFolderTimestamp', () => {
  it('reads the local session start and rejects other names', () => {
    expect(parseEftSessionFolderTimestamp(SESSION_A)).toBe(
      new Date(2026, 1, 20, 10, 0, 0).getTime()
    );
    expect(parseEftSessionFolderTimestamp('traces')).toBeNull();
    expect(parseEftSessionFolderTimestamp('log_2026.13.40_10-00-00_1.0.0.0.1')).toBeNull();
  });
});
describe('readEftLogDirectory', () => {
  it('checks the candidate budget before opening directory files', async () => {
    getFileSpies.length = 0;
    await expect(
      readEftLogDirectory(logs(), { ...opts(), limits: { entries: 2 } })
    ).rejects.toMatchObject({ limit: 'entries' });
    expect(getFileSpies.length).toBeGreaterThan(2);
    for (const open of getFileSpies) expect(open).not.toHaveBeenCalled();
  });
  it('opens only quest-relevant files and skips Arena sessions', async () => {
    getFileSpies.length = 0;
    const result = await readEftLogDirectory(logs(), opts());
    expect(result.sources.map((source) => source.name).sort()).toEqual(
      [SESSION_A, SESSION_B, SESSION_C].map((s) => `Logs/${s}/${notificationName(s)}`).sort()
    );
    // errors.log, nvidia.log, traces and both Arena folders never reach getFile.
    expect(getFileSpies.filter((spy) => spy.mock.calls.length > 0)).toHaveLength(3);
    expect(result.skippedOlderSessions).toBe(0);
    expect(result.totalSessionFolders).toBe(3);
  });
  it('skips older sessions on an incremental read but keeps the newest and the overlap window', async () => {
    const since = new Date(2026, 1, 26, 10, 0, 0).getTime();
    const result = await readEftLogDirectory(logs(), opts({ since }));
    const names = result.sources.map((source) => source.name);
    expect(names.some((name) => name.includes(SESSION_A))).toBe(false);
    expect(names.some((name) => name.includes(SESSION_B))).toBe(true);
    expect(names.some((name) => name.includes(SESSION_C))).toBe(true);
    expect(result.skippedOlderSessions).toBe(1);
  });
  it('keeps sessions inside the 24 hour overlap and always the newest one', async () => {
    const newest = new Date(2026, 2, 1, 10, 0, 0).getTime();
    const farFuture = newest + 30 * EFT_LOG_INCREMENTAL_OVERLAP_MS;
    const result = await readEftLogDirectory(logs(), opts({ since: farFuture }));
    const names = result.sources.map((source) => source.name);
    expect(names).toHaveLength(1);
    expect(names[0]).toContain(SESSION_C);
    expect(result.skippedOlderSessions).toBe(2);
  });
  it('keeps session folders whose names carry no timestamp', async () => {
    const root = build('Logs', {
      log_unparseable: { 'unknown push-notifications_000.log': '' },
      [SESSION_C]: { [notificationName(SESSION_C)]: '' },
    });
    const result = await readEftLogDirectory(root, opts({ since: Date.now() }));
    expect(result.sources).toHaveLength(2);
    expect(result.skippedOlderSessions).toBe(0);
  });
  it('stops during directory enumeration without opening a file', async () => {
    getFileSpies.length = 0;
    const controller = new AbortController();
    const folder = logs();
    const values = folder.values;
    folder.values = async function* () {
      for await (const entry of values()) {
        yield entry;
        controller.abort();
      }
    };
    await expect(
      readEftLogDirectory(folder, opts({ signal: controller.signal }))
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(getFileSpies.length).toBeGreaterThan(0);
    for (const getFile of getFileSpies) expect(getFile).not.toHaveBeenCalled();
  });
});
