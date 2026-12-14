import { describe, expect, it, vi } from 'vitest';
import { createEftLogLiveTailer } from '@/utils/eftLogLiveTailer';
import type { EftLogDirectoryLike } from '@/utils/eftLogDirectoryReader';
interface MutableFile {
  content: string;
  sliceSpy: ReturnType<typeof vi.fn<(start?: number, end?: number) => void>>;
}
function createMockDir(
  name: string,
  structure: Record<string, MutableFile | EftLogDirectoryLike>
): EftLogDirectoryLike {
  return {
    name,
    values: async function* () {
      for (const [entryName, value] of Object.entries(structure)) {
        if ('values' in value) {
          yield { kind: 'directory', name: entryName, values: value.values } as never;
        } else {
          const handle = {
            kind: 'file',
            name: entryName,
            getFile: async () => {
              const file = new File([value.content], entryName);
              const originalSlice = file.slice.bind(file);
              vi.spyOn(file, 'slice').mockImplementation((start, end) => {
                value.sliceSpy(start, end);
                return originalSlice(start, end);
              });
              return file;
            },
          };
          yield handle as never;
        }
      }
    },
  };
}
const mutable = (content = ''): MutableFile => ({
  content,
  sliceSpy: vi.fn<(start?: number, end?: number) => void>(),
});
const modeLine = (ts: string, mode = 'Regular') =>
  `${ts}|1.2.0.0.47888|Info|application|Session mode: ${mode}`;
const loginLine = (ts: string, accountId: string) =>
  `${ts}|1.2.0.0.47888|Info|application|SelectProfile ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:${accountId}`;
const questEventLine = (
  eventId: string,
  questId: string,
  type: 10 | 11 | 12,
  ts: string,
  occurredAt = ts
) =>
  `${ts}|Info|push-notifications|Got notification | ChatMessageReceived\n` +
  JSON.stringify({
    type: 'new_message',
    eventId,
    message: {
      _id: `msg-${eventId}`,
      type,
      dt: Date.parse(`${occurredAt.replace(' ', 'T')}Z`) / 1000,
      templateId: `${questId} successMessageText`,
    },
  }) +
  '\n';
describe('live raid detection', () => {
  const name = 'log_2026.12.07_10-00-00_1.3.5.1.48982';
  const line = (second: number, message: string, channel = 'application') =>
    `2026-12-07 10:00:${String(second).padStart(2, '0')}.000 +00:00|1.3.5.1.48982|Info|${channel}|${message}\n`;
  const candidate = line(
    10,
    'TRACE-NetworkGameCreate profileStatus: Status: Busy, Location: bigmap, shortId: ABC123'
  );
  const started = line(12, 'GameStarted: real: 12');
  function setup(initial: string, captureServerDetails = false, clock = '2026-12-07T10:00:05Z') {
    const application = mutable(initial);
    const notifications = mutable();
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, {
        'application_000.log': application,
        'push-notifications_000.log': notifications,
      }),
    });
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(clock));
    try {
      const tailer = createEftLogLiveTailer({ captureServerDetails });
      return { application, notifications, root, tailer, tick: () => tailer.tick(root) };
    } finally {
      now.mockRestore();
    }
  }
  const serverCandidate = line(
    10,
    'TRACE-NetworkGameCreate profileStatus: Status: Busy, Ip: 198.51.100.42, Port: 31337, Location: bigmap, RaidMode: Online, shortId: ABC123'
  );
  const server = { ip: '198.51.100.42', port: 31337, recent: false };
  it('keeps server details private and waits for a confirmed start', async () => {
    const disabled = setup(serverCandidate + started);
    await disabled.tick();
    expect(disabled.tailer.getServerDetails()).toBeNull();
    const { application, notifications, tick, tailer } = setup(serverCandidate, true);
    await tick();
    expect(tailer.getServerDetails()).toBeNull();
    application.content += started;
    const result = await tick();
    expect(result.currentRaid?.raidId).toBe('ABC123');
    expect(JSON.stringify(result)).not.toContain('198.51.100.42');
    expect(tailer.getServerDetails()).toEqual(server);
    notifications.content += line(13, 'Got notification | UserMatchOver', 'push-notifications');
    notifications.content += '{"shortId":"ABC123"}\n';
    expect((await tick()).currentRaid).toBeNull();
    expect(tailer.getServerDetails()).toEqual({ ...server, recent: true });
    application.content += serverCandidate
      .replace('10:00:10', '10:00:14')
      .replace('ABC123', 'XYZ456');
    await tick();
    expect(tailer.getServerDetails()).toBeNull();
  });
  it('recovers a recently started raid even if this watcher started late', async () => {
    const { application, tailer, tick } = setup(
      serverCandidate + started,
      true,
      '2026-12-07T10:03:00Z'
    );
    expect((await tick()).currentRaid).toBeNull(); // Do not auto-navigate from pre-watch records.
    expect(tailer.getServerDetails()).toEqual(server);
    application.content += line(24, 'GameStopped');
    await tick();
    expect(tailer.getServerDetails()).toEqual({ ...server, recent: true });
    application.content += line(
      25,
      'SelectProfile ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:123'
    );
    await tick();
    expect(tailer.getServerDetails()).toBeNull();
  });
  it('does not look beyond the existing startup evidence window', async () => {
    const { tailer, tick } = setup(serverCandidate + started, true, '2026-12-07T10:06:00Z');
    await tick();
    expect(tailer.getServerDetails()).toBeNull();
  });
  it.each(['different map', 'profile reset', 'older than the bound'])(
    'does not attach unrelated endpoint evidence on handoff (%s)',
    async (scenario) => {
      const candidates: Record<string, string> = {
        'different map': serverCandidate.replace('Location: bigmap', 'Location: woods'),
        'profile reset': serverCandidate + line(11, 'SelectProfile'),
        'older than the bound': serverCandidate.replace('10:00:10', '09:54:10'),
      };
      const { root } = setup(candidates[scenario]! + started);
      const raid = {
        location: 'bigmap',
        raidId: 'ABC123',
        startedAt: Date.parse('2026-12-07T10:00:12Z'),
      };
      const follower = createEftLogLiveTailer({
        resumeRaid: { sessionName: name, raid },
        captureServerDetails: true,
      });
      expect((await follower.tick(root)).currentRaid).toEqual(raid);
      expect(follower.getServerDetails()).toBeNull();
    }
  );
  it('keeps the endpoint tied to a repeated receipt for the current raid', async () => {
    const { application, tailer, tick } = setup(serverCandidate + started, true);
    const initial = (await tick()).currentRaid;
    const details = tailer.getServerDetails();
    await tick();
    expect(tailer.getServerDetails()).toBe(details);
    application.content += serverCandidate
      .replace('10:00:10', '10:00:15')
      .replace('31337', '31338');
    expect((await tick()).currentRaid).toBe(initial);
    expect(tailer.getServerDetails()).toEqual({ ...server, port: 31338 });
  });
  it('clears immediately and does not restore addresses captured before being disabled', async () => {
    const { tailer, tick } = setup(serverCandidate + started, true);
    await tick();
    expect(tailer.getServerDetails()).not.toBeNull();
    tailer.setServerDetailsEnabled(false);
    expect(tailer.getServerDetails()).toBeNull();
    tailer.setServerDetailsEnabled(true);
    await tick();
    expect(tailer.getServerDetails()).toBeNull();
  });
  it('uses only complete live records and clears only for the matching raid end', async () => {
    const { application, notifications, tick } = setup('');
    expect((await tick()).currentRaid).toBeNull();
    application.content += candidate + line(11, 'GameStarting: real: 11') + started.slice(0, -1);
    expect((await tick()).currentRaid).toBeNull();
    application.content += '\n';
    const current = (await tick()).currentRaid;
    expect(current).toEqual({
      location: 'bigmap',
      raidId: 'ABC123',
      startedAt: Date.parse('2026-12-07T10:00:12Z'),
    });
    notifications.content += line(13, 'Got notification | UserMatchOver', 'push-notifications');
    notifications.content += '{"shortId":"OLD123"}\n';
    expect((await tick()).currentRaid).toBe(current);
    notifications.content += line(14, 'Got notification | UserMatchOver', 'push-notifications');
    notifications.content += '{"shortId":"ABC123"}\n';
    expect((await tick()).currentRaid).toBeNull();
    application.content += started;
    expect((await tick()).currentRaid).toBeNull();
  });
  it('does not publish old baseline raids, cancelled matches, or replayed events', async () => {
    const { application, tick } = setup(
      line(
        1,
        'TRACE-NetworkGameCreate profileStatus: Status: Busy, Location: bigmap, shortId: ABC123'
      ) + line(2, 'GameStarted: real: 2')
    );
    expect((await tick()).currentRaid).toBeNull();
    application.content += candidate + line(11, 'MatchingCancelled') + started;
    expect((await tick()).currentRaid).toBeNull();
    application.content += candidate + started;
    expect((await tick()).currentRaid).toBeNull();
  });
  it('reconciles a late start and matching raid end after newer records from another file', async () => {
    const { application, notifications, tick } = setup(candidate);
    notifications.content += line(14, 'Got notification | UserMatchOver', 'push-notifications');
    notifications.content += '{"shortId":"OLD123"}\n';
    expect((await tick()).currentRaid).toBeNull();
    application.content += started;
    expect((await tick()).currentRaid?.raidId).toBe('ABC123');
    notifications.content += line(13, 'Got notification | UserMatchOver', 'push-notifications');
    notifications.content += '{"shortId":"ABC123"}\n';
    expect((await tick()).currentRaid).toBeNull();
  });
  it('uses recent setup evidence when tracking starts after the candidate but before the raid', async () => {
    const { root, application } = setup(candidate);
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:00:11Z'));
    const tailer = createEftLogLiveTailer();
    now.mockRestore();
    expect((await tailer.tick(root)).currentRaid).toBeNull();
    application.content += started;
    expect((await tailer.tick(root)).currentRaid?.raidId).toBe('ABC123');
  });
  it('reuses the accepted raid only when a new leader reads the same session', async () => {
    const { root, application, tick } = setup(candidate + started);
    const raid = (await tick()).currentRaid!;
    const follower = createEftLogLiveTailer({ resumeRaid: { sessionName: name, raid } });
    expect((await follower.tick(root)).currentRaid).toEqual(raid);
    application.content += line(16, 'GameStopped');
    expect((await follower.tick(root)).currentRaid).toBeNull();
    const unrelated = createEftLogLiveTailer({ resumeRaid: { sessionName: 'other', raid } });
    expect((await unrelated.tick(root)).currentRaid).toBeNull();
  });
  it('clears a previous map on a new raid with no fresh map evidence', async () => {
    const { application, tick } = setup('');
    await tick();
    application.content += candidate + started;
    expect((await tick()).currentRaid?.location).toBe('bigmap');
    application.content += line(13, 'GameStarted: real: 13');
    expect((await tick()).currentRaid).toBeNull();
  });
  it('uses the exact scene path for a local raid and resets on profile selection', async () => {
    const { application, tick } = setup('');
    await tick();
    application.content += line(9, 'scene preset path:maps/customs_preset.bundle') + started;
    expect((await tick()).currentRaid?.location).toBe('maps/customs_preset.bundle');
    application.content += line(13, 'PrepareSelectedProfileLocally ProfileId: dummy');
    expect((await tick()).currentRaid).toBeNull();
  });
});
describe('eftLogLiveTailer', () => {
  const questA = '61604635c725987e815b1a46';
  const questB = '5ac2426c86f774138762edfe';
  it('does not replay active-session events evicted from the saved key cache', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const notifications = mutable(
      questEventLine('first', questA, 10, '2026-03-01 10:05:00.000') +
        questEventLine('second', questB, 12, '2026-03-01 10:06:00.000')
    );
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, {
        'application_000.log': mutable(`${modeLine('2026-03-01 10:00:00.000', 'Regular')}\n`),
        'push-notifications_000.log': notifications,
      }),
    });
    const tailer = createEftLogLiveTailer({ maxSeenKeys: 1 });
    expect((await tailer.tick(root)).newEvents.map((event) => event.eventKey).sort()).toEqual([
      'event:first',
      'event:second',
    ]);
    expect(tailer.getSeenEventKeys()).toHaveLength(1);
    notifications.content += questEventLine('third', questA, 11, '2026-03-01 10:07:00.000');
    expect((await tailer.tick(root)).newEvents.map((event) => event.eventKey)).toEqual([
      'event:third',
    ]);
  });
  it('bounds each unread file slice while reading a large existing session', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const application = mutable(
      '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Game client initialized\n'.repeat(
        5000
      )
    );
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, { 'application_000.log': application }),
    });
    const result = await createEftLogLiveTailer().tick(root);
    expect(result.bytesRead).toBe(application.content.length);
    expect(application.sliceSpy.mock.calls.length).toBeGreaterThan(1);
    for (const [start, end] of application.sliceSpy.mock.calls)
      expect((end ?? application.content.length) - (start ?? 0)).toBeLessThanOrEqual(256 * 1024);
  });
  it('reads nested notification logs within the manual reader depth limit', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const nested = createMockDir('day', {
      'application_000.log': mutable(`${modeLine('2026-03-01 10:00:00.000', 'Regular')}\n`),
      'push-notifications_000.log': mutable(
        questEventLine('nested', questA, 12, '2026-03-01 10:05:00.000')
      ),
    });
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, { archived: createMockDir('archived', { day: nested }) }),
    });
    const result = await createEftLogLiveTailer().tick(root);
    expect(result.newEvents.map((event) => event.eventKey)).toEqual(['event:nested']);
  });
  it('reads only newly appended byte slices and carries partial records across ticks', async () => {
    const appFile = mutable(`${modeLine('2026-03-01 10:00:00.000', 'Regular')}\n`);
    const notifFile = mutable('2026-03-01 10:00:00.000|Info|push-notifications|Connected\n');
    const root = createMockDir('Logs', {
      'log_2026.03.01_10-00-00_1.2.0.0.47888': createMockDir(
        'log_2026.03.01_10-00-00_1.2.0.0.47888',
        {
          'application_000.log': appFile,
          'push-notifications_000.log': notifFile,
          'errors.log': mutable('ignored noise'),
        }
      ),
      log_arena_2026_03_02: createMockDir('log_arena_2026_03_02', {
        'push-notifications_000.log': mutable(
          questEventLine('arena-evt', questA, 12, '2026-03-02 10:00:00.000')
        ),
      }),
    });
    const tailer = createEftLogLiveTailer();
    const first = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(first.sessionName).toBe('log_2026.03.01_10-00-00_1.2.0.0.47888');
    expect(first.newEvents).toEqual([]);
    // Unchanged tick reads 0 bytes.
    const idle = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(idle.bytesRead).toBe(0);
    // Split a notification record in the middle across two writes.
    const fullRecord = questEventLine('evt-1', questA, 12, '2026-03-01 10:05:00.000');
    const splitAt = Math.floor(fullRecord.length / 2);
    const prevSize = notifFile.content.length;
    notifFile.content += fullRecord.slice(0, splitAt);
    const partialTick = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(partialTick.bytesRead).toBe(splitAt);
    expect(partialTick.newEvents).toEqual([]);
    expect(notifFile.sliceSpy).toHaveBeenLastCalledWith(prevSize, prevSize + splitAt);
    notifFile.content += fullRecord.slice(splitAt);
    const completedTick = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(completedTick.newEvents.map((e) => [e.questId, e.status, e.mode])).toEqual([
      [questA, 'completed', 'pvp'],
    ]);
    // Already-emitted events are not re-emitted on subsequent ticks.
    notifFile.content += questEventLine('evt-2', questB, 10, '2026-03-01 10:06:00.000');
    const nextTick = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(nextTick.newEvents.map((e) => [e.questId, e.status, e.mode])).toEqual([
      [questB, 'started', 'pvp'],
    ]);
  });
  it('resets offset on truncation and switches automatically when EFT starts a new session', async () => {
    const notif1 = mutable(questEventLine('evt-old-longer', questA, 12, '2026-03-01 10:05:00.000'));
    const sessions: Record<string, EftLogDirectoryLike> = {
      'log_2026.03.01_10-00-00_1.2.0.0.47888': createMockDir(
        'log_2026.03.01_10-00-00_1.2.0.0.47888',
        {
          'application_000.log': mutable(`${modeLine('2026-03-01 10:00:00.000', 'Pve')}\n`),
          'push-notifications_000.log': notif1,
        }
      ),
    };
    const root = createMockDir('Logs', sessions);
    const tailer = createEftLogLiveTailer();
    const t1 = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(t1.newEvents).toHaveLength(1);
    // Truncate and write a new smaller file.
    notif1.content = questEventLine('rot', questB, 11, '2026-03-01 10:10:00.000');
    const t2 = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(t2.newEvents.map((e) => [e.questId, e.status, e.mode])).toEqual([
      [questB, 'failed', 'pve'],
    ]);
    notif1.content += questEventLine('last-before-restart', questA, 12, '2026-03-01 10:55:00.000');
    // Newer session folder appears (mid-play restart).
    sessions['log_2026.03.01_11-00-00_1.2.0.0.47888'] = createMockDir(
      'log_2026.03.01_11-00-00_1.2.0.0.47888',
      {
        'application_000.log': mutable(`${modeLine('2026-03-01 11:00:00.000', 'Regular')}\n`),
        'push-notifications_000.log': mutable(
          questEventLine('evt-new-session', questA, 10, '2026-03-01 11:01:00.000')
        ),
      }
    );
    const drain = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(drain.sessionName).toBe('log_2026.03.01_10-00-00_1.2.0.0.47888');
    expect(drain.newEvents.map((e) => e.eventKey)).toEqual(['event:last-before-restart']);
    const t3 = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(t3.sessionName).toBe('log_2026.03.01_11-00-00_1.2.0.0.47888');
    expect(t3.newEvents.map((e) => [e.questId, e.status, e.mode])).toEqual([
      [questA, 'started', 'pvp'],
    ]);
  });
  it('waits for a complete routing line before applying live quest evidence', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const application = mutable(modeLine('2026-03-01 10:00:00.000', 'Regular'));
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, {
        'application_000.log': application,
        'push-notifications_000.log': mutable(
          questEventLine('log-flush', questA, 12, '2026-03-01 10:05:00.000')
        ),
      }),
    });
    const tailer = createEftLogLiveTailer();
    const waiting = await tailer.tick(root);
    expect(waiting.newEvents).toEqual([]);
    expect(waiting.hasUnknownModeEvents).toBe(false);
    application.content += '\n';
    expect((await tailer.tick(root)).newEvents.map((event) => event.mode)).toEqual(['pvp']);
  });
  it('does not replay a delayed start after emitting a newer failed state', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const notifications = mutable(questEventLine('failure', questA, 11, '2026-03-01 10:05:00.000'));
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, {
        'application_000.log': mutable(`${modeLine('2026-03-01 10:00:00.000', 'Regular')}\n`),
        'push-notifications_000.log': notifications,
      }),
    });
    const tailer = createEftLogLiveTailer();
    expect((await tailer.tick(root)).newEvents.map((event) => event.status)).toEqual(['failed']);
    notifications.content += questEventLine(
      'delayed-start',
      questA,
      10,
      '2026-03-01 10:06:00.000',
      '2026-03-01 10:04:00.000'
    );
    expect((await tailer.tick(root)).newEvents).toEqual([]);
  });
  it('defers a delayed notification using the time it reached the game log', async () => {
    const name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const application = mutable(
      modeLine('2026-03-01 10:00:00.000', 'Regular') +
        '\n' +
        modeLine('2026-03-01 10:04:00.000', 'Pve')
    );
    const root = createMockDir('Logs', {
      [name]: createMockDir(name, {
        'application_000.log': application,
        'push-notifications_000.log': mutable(
          questEventLine(
            'delayed',
            questA,
            12,
            '2026-03-01 10:05:00.000',
            '2026-03-01 10:02:00.000'
          )
        ),
      }),
    });
    const tailer = createEftLogLiveTailer();
    expect((await tailer.tick(root)).newEvents).toEqual([]);
    application.content += '\n';
    expect((await tailer.tick(root)).newEvents.map((event) => event.mode)).toEqual(['pve']);
  });
  it('advances to a new session when a closed session has unfinished routing evidence', async () => {
    const oldName = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const newName = 'log_2026.03.01_11-00-00_1.2.0.0.47888';
    const sessions = {
      [oldName]: createMockDir(oldName, {
        'application_000.log': mutable(
          modeLine('2026-03-01 10:00:00.000', 'Pve') + '\nContinuing a routing record'
        ),
        'push-notifications_000.log': mutable(
          questEventLine('old-pending', questA, 12, '2026-03-01 10:05:00.000')
        ),
      }),
    } as Record<string, EftLogDirectoryLike>;
    const root = createMockDir('Logs', sessions);
    const tailer = createEftLogLiveTailer();
    expect((await tailer.tick(root)).newEvents).toEqual([]);
    sessions[newName] = createMockDir(newName, {
      'application_000.log': mutable(`${modeLine('2026-03-01 11:00:00.000', 'Regular')}\n`),
      'push-notifications_000.log': mutable(
        questEventLine('new-ready', questB, 12, '2026-03-01 11:05:00.000')
      ),
    });
    const next = await tailer.tick(root);
    expect(next.sessionName).toBe(newName);
    expect(next.newEvents.map((event) => event.eventKey)).toEqual(['event:new-ready']);
  });
  it('skips events before sinceTimestamp and honors initialSeenKeys', async () => {
    const cutoff = Date.parse('2026-03-01T10:05:00.000Z');
    const root = createMockDir('Logs', {
      'log_2026.03.01_10-00-00_1.2.0.0.47888': createMockDir(
        'log_2026.03.01_10-00-00_1.2.0.0.47888',
        {
          'application_000.log': mutable(`${modeLine('2026-03-01 10:00:00.000', 'Regular')}\n`),
          'push-notifications_000.log': mutable(
            questEventLine('evt-before', questA, 12, '2026-03-01 10:01:00.000') +
              questEventLine('evt-seen', questB, 10, '2026-03-01 10:06:00.000') +
              questEventLine('evt-after', questB, 12, '2026-03-01 10:07:00.000')
          ),
        }
      ),
    });
    const tailer = createEftLogLiveTailer({
      sinceTimestamp: cutoff,
      initialSeenKeys: ['event:evt-seen'],
    });
    const result = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(result.newEvents.map((e) => e.eventKey)).toEqual(['event:evt-after']);
  });
  it('continues to a newer matching session when a retired session belongs to another account', async () => {
    const retired = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    const fresh = 'log_2026.03.01_11-00-00_1.2.0.0.47888';
    const session = (name: string, hour: string, account: string, event: string) =>
      createMockDir(name, {
        'application_000.log': mutable(
          [
            modeLine(`2026-03-01 ${hour}:00:00.000`, 'Regular'),
            loginLine(`2026-03-01 ${hour}:00:01.000`, account),
            '',
          ].join('\n')
        ),
        'push-notifications_000.log': mutable(
          questEventLine(event, questA, 12, `2026-03-01 ${hour}:05:00.000`)
        ),
      });
    const sessions: Record<string, EftLogDirectoryLike> = {
      [retired]: session(retired, '10', '2222222', 'other-account'),
    };
    const root = createMockDir('Logs', sessions);
    const tailer = createEftLogLiveTailer();
    const options = { preferredAccountId: '1111111' };
    const first = await tailer.tick(root, options);
    expect(first.detectedAccountIds).toEqual(['2222222']);
    expect(first.newEvents).toEqual([]);
    sessions[fresh] = session(fresh, '11', '1111111', 'pinned-account');
    const next = await tailer.tick(root, options);
    expect(next.sessionName).toBe(fresh);
    expect(next.newEvents.map((event) => event.eventKey)).toEqual(['event:pinned-account']);
  });
  it('holds events when multiple accounts exist without a pinned selection, then emits once pinned', async () => {
    const sessions: Record<string, EftLogDirectoryLike> = {
      'log_2026.03.01_10-00-00_1.2.0.0.47888': createMockDir(
        'log_2026.03.01_10-00-00_1.2.0.0.47888',
        {
          'application_000.log': mutable(
            [
              modeLine('2026-03-01 10:00:00.000', 'Regular'),
              loginLine('2026-03-01 10:00:01.000', '1111111'),
              loginLine('2026-03-01 10:02:00.000', '2222222'),
            ].join('\n') + '\n'
          ),
          'push-notifications_000.log': mutable(
            questEventLine('evt-a', questA, 12, '2026-03-01 10:01:00.000') +
              questEventLine('evt-b', questB, 12, '2026-03-01 10:03:00.000')
          ),
        }
      ),
    };
    const root = createMockDir('Logs', sessions);
    const tailer = createEftLogLiveTailer();
    const unpinned = await tailer.tick(root, { knownTaskIds: [questA, questB] });
    expect(unpinned.hasMultipleAccounts).toBe(true);
    expect(unpinned.detectedAccountIds.sort()).toEqual(['1111111', '2222222']);
    expect(unpinned.newEvents).toEqual([]);
    const newest = 'log_2026.03.01_11-00-00_1.2.0.0.47888';
    sessions[newest] = createMockDir(newest, {});
    const waiting = await tailer.tick(root);
    expect(waiting.sessionName).toBe(unpinned.sessionName);
    expect(waiting.hasMultipleAccounts).toBe(true);
    const resumed = createEftLogLiveTailer({ resumeSessionName: waiting.sessionName });
    const pinned = await resumed.tick(root, {
      preferredAccountId: '1111111',
      knownTaskIds: [questA, questB],
    });
    expect(pinned.newEvents.map((e) => e.questId)).toEqual([questA]);
  });
});
