import { describe, expect, it, vi } from 'vitest';
import { ACTIVE_SEASON } from '@/utils/constants';
import {
  isEftBackendLogFileName,
  isEftNotificationLogFileName,
  parseEftLogsForQuestImport,
  parseEftNotificationLogText,
} from '@/utils/eft-logs/questParser';
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    ACTIVE_SEASON: {
      ...constants.ACTIVE_SEASON,
      startsAt: '2026-08-03T00:00:00.000Z',
      endsAt: '2026-12-07T12:00:00.000Z',
    },
  };
});
const seasonStart = Date.parse(ACTIVE_SEASON.startsAt!);
const seasonDate = (millis: number) =>
  new Date(millis).toISOString().replace('T', ' ').replace('Z', '');
const seasonDay = new Date(seasonStart + 86400000).toISOString().slice(0, 10);
const completionPayload = (
  eventId: string,
  templateId: string,
  timestamp = '2026-02-21 10:00:00.000'
) => `
${timestamp}|Info|push-notifications|Got notification | ChatMessageReceived
{
  "type": "new_message",
  "eventId": "${eventId}",
  "dialogId": "54cb57776803fa99248b456e",
  "message": {
    "_id": "msg-${eventId}",
    "uid": "54cb57776803fa99248b456e",
    "type": 12,
    "dt": ${Date.parse(timestamp.replace(' ', 'T').replace(/ ([+-])/, '$1') + (/[+-]\d{2}:\d{2}$/.test(timestamp) ? '' : 'Z')) / 1000},
    "text": "quest started",
    "templateId": "${templateId}"
  }
}
`;
const startedPayload = (
  questId = '5ac2426c86f774138762edfe',
  eventId = 'started-event',
  timestamp = '2026-02-21 10:00:00.000'
) => `
${timestamp}|Info|push-notifications|Got notification | ChatMessageReceived
{
  "type": "new_message",
  "eventId": "${eventId}",
  "dialogId": "54cb57776803fa99248b456e",
  "message": {
    "_id": "msg-started",
    "uid": "54cb57776803fa99248b456e",
    "type": 10,
    "dt": ${Date.parse(timestamp.replace(' ', 'T').replace(/ ([+-])/, '$1') + (/[+-]\d{2}:\d{2}$/.test(timestamp) ? '' : 'Z')) / 1000},
    "text": "quest started",
    "templateId": "${questId} description"
  }
}
`;
const backendPayload = (host: string, path: string, timestamp = '2026-02-21 10:00:00.000') =>
  `${timestamp}|Info|backend|---> Request HTTPS, id [1]: URL: https://${host}${path}, crc: .`;
describe('parseEftNotificationLogText', () => {
  it.each(['notifications', 'push-notifications'])(
    'recovers source-prefixed output mirrors for %s',
    (channel) => {
      const quest = '5ac2426c86f774138762edfe';
      const original = completionPayload('mirror', `${quest} successMessageText`);
      const mirrored = original.replace('|push-notifications|', `|output|${channel}|`);
      const context = '2026-02-21 09:00:00.000|Info|output|application|Session mode: Pve\n';
      const result = parseEftLogsForQuestImport(
        [{ name: 'output_000.log', text: context + mirrored }],
        [quest]
      );
      expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
      const duplicates = parseEftLogsForQuestImport(
        [
          { name: 'output_000.log', text: context + mirrored },
          { name: 'push-notifications_000.log', text: original },
        ],
        [quest]
      );
      expect(duplicates.dedupedCompletionEventCount).toBe(1);
      expect(duplicates.events).toHaveLength(1);
    }
  );
  it('rejects unprefixed output chatter and notification text on unrelated channels', () => {
    const original = completionPayload('not-notification', '5ac2426c86f774138762edfe');
    for (const channel of ['output', 'errors', 'backend']) {
      expect(
        parseEftNotificationLogText(original.replace('|push-notifications|', `|${channel}|`))
          .completionEventCount
      ).toBe(0);
    }
  });
  it('does not treat prestige catalogue requests or another member snapshot as quest progress', () => {
    const text =
      backendPayload('gw-pvp-01.escapefromtarkov.com', '/client/prestige/list') +
      '\n2026-02-21 10:00:00.000|Info|push-notifications|Got notification | GroupMatchRaidReady\n' +
      JSON.stringify({ members: [{ Info: { Level: 50, PrestigeLevel: 3 } }] });
    expect(parseEftLogsForQuestImport([{ name: 'output.log', text }], []).events).toEqual([]);
  });
  it('extracts quest completion events from chat notifications', () => {
    const text =
      completionPayload('event-1', '5ac2426c86f774138762edfe successMessageText') +
      startedPayload();
    const result = parseEftNotificationLogText(text);
    expect(result.chatMessageCount).toBe(2);
    expect(result.completionEventCount).toBe(1);
    expect(result.startedEventCount).toBe(1);
    expect(result.completionEvents).toEqual([
      {
        eventKey: 'event:event-1',
        questId: '5ac2426c86f774138762edfe',
        timestamp: '2026-02-21 10:00:00.000',
        occurredAt: Date.parse('2026-02-21T10:00:00.000Z'),
      },
    ]);
    expect(result.startedEvents).toEqual([
      {
        eventKey: 'event:started-event',
        questId: '5ac2426c86f774138762edfe',
        timestamp: '2026-02-21 10:00:00.000',
        occurredAt: Date.parse('2026-02-21T10:00:00.000Z'),
      },
    ]);
  });
  it('accepts completion template IDs that contain additional suffix tokens', () => {
    const text = completionPayload(
      'event-2',
      '61604635c725987e815b1a46 successMessageText 54cb57776803fa99248b456e 0'
    );
    const result = parseEftNotificationLogText(text);
    expect(result.completionEventCount).toBe(1);
    expect(result.completionEvents[0]?.questId).toBe('61604635c725987e815b1a46');
  });
});
describe('parseEftLogsForQuestImport', () => {
  it('deduplicates by eventId and maps matched/unmatched quest IDs', () => {
    const duplicateEvent = completionPayload(
      'event-1',
      '5ac2426c86f774138762edfe successMessageText'
    );
    const distinctEvent = completionPayload(
      'event-2',
      '61604635c725987e815b1a46 successMessageText'
    );
    const result = parseEftLogsForQuestImport(
      [
        { name: 'a notifications.log', text: duplicateEvent + distinctEvent },
        { name: 'b notifications.log', text: duplicateEvent },
        { name: 'c notifications.log', text: startedPayload() },
      ],
      ['61604635c725987e815b1a46']
    );
    expect(result.chatMessageCount).toBe(4);
    expect(result.completionEventCount).toBe(3);
    expect(result.startedEventCount).toBe(1);
    expect(result.dedupedCompletionEventCount).toBe(2);
    expect(result.dedupedStartedEventCount).toBe(1);
    expect(result.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
    expect(result.matchedStartedTaskIds).toEqual([]);
    expect(result.matchedTaskIdsByMode.pvp).toEqual([]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([]);
    expect(result.matchedTaskIdsByMode.unknown).toEqual(['61604635c725987e815b1a46']);
    expect(result.unmatchedQuestIds).toEqual(['5ac2426c86f774138762edfe']);
    expect(result.unmatchedStartedQuestIds).toEqual([]);
  });
  it('routes matched tasks into detected PvP and PvE mode buckets by session', () => {
    const pvpQuestId = '61604635c725987e815b1a46';
    const pveQuestId = '5ac2426c86f774138762edfe';
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'Logs/log_2026.02.21_A/2026.02.21 notifications.log',
          text: completionPayload('pvp-event', `${pvpQuestId} successMessageText`),
        },
        {
          name: 'Logs/log_2026.02.21_A/2026.02.21_backend.log',
          text: backendPayload('prod-01.escapefromtarkov.com', '/client/quest/list'),
        },
        {
          name: 'Logs/log_2026.02.21_B/push-notifications_000.log',
          text: completionPayload('pve-event', `${pveQuestId} successMessageText`),
        },
        {
          name: 'Logs/log_2026.02.21_B/backend_000.log',
          text: backendPayload('gw-pve-03.escapefromtarkov.com', '/client/quest/list'),
        },
      ],
      [pvpQuestId, pveQuestId]
    );
    expect(result.matchedTaskIdsByMode.pvp).toEqual([pvpQuestId]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([pveQuestId]);
    expect(result.matchedTaskIdsByMode.unknown).toEqual([]);
  });
  it('resolves mixed sessions by assigning mode from the latest prior backend signal timestamp', () => {
    const firstInLineQuestId = '657315ddab5a49b71f098853';
    const shortageQuestId = '5967733e86f774602332fc84';
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'Logs/log_2025.11.15_8-46-08_1.0.0.0.41760/push-notifications_000.log',
          text:
            startedPayload(firstInLineQuestId, 'evt-1', '2025-11-15 10:09:23.692') +
            completionPayload(
              'evt-2',
              `${firstInLineQuestId} successMessageText`,
              '2025-11-15 11:26:39.311'
            ) +
            startedPayload(shortageQuestId, 'evt-3', '2025-11-15 11:26:42.189'),
        },
        {
          name: 'Logs/log_2025.11.15_8-46-08_1.0.0.0.41760/backend_000.log',
          text: [
            backendPayload(
              'gw-pve-01.escapefromtarkov.com',
              '/client/game/start',
              '2025-11-15 08:46:17.329'
            ),
            backendPayload(
              'gw-pve-03.escapefromtarkov.com',
              '/client/checkVersion',
              '2025-11-15 08:46:53.093'
            ),
            backendPayload(
              'prod-01.escapefromtarkov.com',
              '/client/quest/list',
              '2025-11-15 08:47:02.385'
            ),
            backendPayload(
              'prod-01.escapefromtarkov.com',
              '/client/game/profile/items/moving',
              '2025-11-15 11:26:39.149'
            ),
          ].join('\n'),
        },
      ],
      [firstInLineQuestId, shortageQuestId]
    );
    expect(result.matchedTaskIdsByMode.pvp).toEqual([firstInLineQuestId]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([]);
    expect(result.matchedTaskIdsByMode.unknown).toEqual([]);
    expect(result.matchedStartedTaskIdsByMode.pvp).toEqual([shortageQuestId]);
    expect(result.matchedStartedTaskIdsByMode.pve).toEqual([]);
    expect(result.matchedStartedTaskIdsByMode.unknown).toEqual([]);
  });
  it('supports filtering by included log versions', () => {
    const oldQuestId = '61604635c725987e815b1a46';
    const newQuestId = '5ac2426c86f774138762edfe';
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'Logs/log_2025.07.17_20-43-24_0.16.8.1.38114/2025.07.17 notifications.log',
          text: completionPayload('old-event', `${oldQuestId} successMessageText`),
        },
        {
          name: 'Logs/log_2026.01.12_20-00-15_1.0.1.0.42625/2026.01.12 push-notifications_000.log',
          text: completionPayload('new-event', `${newQuestId} successMessageText`),
        },
      ],
      [oldQuestId, newQuestId],
      {
        includedVersions: ['0.16.8.1.38114'],
      }
    );
    expect(result.availableVersions).toEqual(['1.0.1.0.42625', '0.16.8.1.38114']);
    expect(result.includedVersions).toEqual(['0.16.8.1.38114']);
    expect(result.matchedTaskIds).toEqual([oldQuestId]);
  });
});
describe('isEftNotificationLogFileName', () => {
  it('matches legacy and modern notification log file names', () => {
    expect(isEftNotificationLogFileName('2025.07.09 notifications.log')).toBe(true);
    expect(isEftNotificationLogFileName('push-notifications_000.log')).toBe(true);
    expect(
      isEftNotificationLogFileName('2026.01.12_20-00-15_1.0.1.0.42625 push-notifications_000.log')
    ).toBe(true);
    expect(isEftNotificationLogFileName('backend_000.log')).toBe(false);
  });
});
describe('isEftBackendLogFileName', () => {
  it('matches legacy and modern backend log file names', () => {
    expect(isEftBackendLogFileName('2025.07.09_22-40-53_backend.log')).toBe(true);
    expect(isEftBackendLogFileName('backend_000.log')).toBe(true);
    expect(isEftBackendLogFileName('2025.11.24_11-09-15_1.0.0.1.41967 backend_000.log')).toBe(true);
    expect(isEftBackendLogFileName('backend_queue.log')).toBe(false);
    expect(isEftBackendLogFileName('push-notifications_000.log')).toBe(false);
  });
});
describe('documented log formats and state history', () => {
  const quest = '61604635c725987e815b1a46';
  const day = seasonDay;
  const event = (id: string, type: number, time = `${day} 10:00:00.000`) =>
    completionPayload(id, `${quest} successMessageText`, time).replace(
      '"type": 12',
      `"type": ${type}`
    );
  it.each([
    '0.16.8.0.37972',
    '0.16.8.1.38114',
    '0.16.9.5.40743',
    '1.0.0.0.41760',
    '1.0.0.1.41837',
    '1.0.0.1.41967',
    '1.0.0.2.42157',
    '1.0.0.5.42334',
    '1.0.1.0.42625',
    '1.0.1.1.42751',
    '1.0.2.0.43037',
    '1.0.2.5.43579',
    '1.0.4.0.44005',
    '1.0.4.1.44236',
    '1.0.4.6.44802',
    '1.0.4.9.45133',
    '1.0.5.0.45272',
    '1.0.5.0.45383',
    '1.0.5.0.45436',
    '1.0.5.0.45464',
    '1.0.5.0.45581',
    '1.0.6.0.46010',
    '1.0.6.5.46189',
    '1.0.6.5.46221',
    '1.1.0.0.46608',
    '1.1.0.0.46624',
    '1.1.0.0.46657',
    '1.1.0.1.46777',
    '1.1.0.1.46911',
  ])('reads a versioned notification envelope for %s', (version) => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'push-notifications.log',
          text: event('event', 12).replace('|Info|', `|${version}|Info|`),
        },
      ],
      [quest]
    );
    expect(result.availableVersions).toEqual([version]);
    expect(result.matchedTaskIds).toEqual([quest]);
  });
  it.each([
    'gw-pvp-season-01',
    'gw-pvp_season',
    'wsn-pvp_season',
    'wsn-pvp-season-01',
    'gw-pvp-01',
    'wsn-pvp-01',
    'gw-pve-01',
    'wsn-pve-01',
  ])('routes %s using explicit gateways', (host) => {
    const notification = host.startsWith('wsn');
    const signal = notification
      ? `${day} 09:59:00.000|Info|push-notifications|Opening wss://${host}.escapefromtarkov.com/connection`
      : backendPayload(`${host}.escapefromtarkov.com`, '/client/quest/list', `${day} 09:59:00.000`);
    const result = parseEftLogsForQuestImport(
      [
        { name: 'backend.log', text: notification ? '' : signal },
        { name: 'push-notifications.log', text: (notification ? signal : '') + event('event', 12) },
      ],
      [quest]
    );
    const mode = host.includes('season') ? 'seasonal' : host.includes('pve') ? 'pve' : 'pvp';
    expect(result.matchedTaskIdsByMode[mode]).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.unknown).toEqual([]);
  });
  it('routes mode switches from application and output, excluding delayed backend responses', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'application.log',
          text: `${day} 09:00:00.000|Info|application|Session mode: Regular\n${day} 11:00:00.000|Info|application|Session mode: PvpSeason`,
        },
        { name: 'output_000.log', text: `${day} 13:00:00.000|Info|output|Session mode: Pve` },
        {
          name: 'backend.log',
          text: `${day} 11:30:00.000|Info|backend|<--- Response HTTPS, id [1]: URL: https://gw-pve-01.escapefromtarkov.com/client/quest/list`,
        },
        {
          name: 'notifications.log',
          text:
            event('regular', 12) +
            event('season', 10, `${day} 12:00:00.000`) +
            event('pve', 11, `${day} 14:00:00.000`),
        },
      ],
      [quest]
    );
    expect(result.matchedTaskIdsByMode.pvp).toEqual([quest]);
    expect(result.matchedStartedTaskIdsByMode.seasonal).toEqual([quest]);
    expect(result.matchedFailedTaskIdsByMode.pve).toEqual([quest]);
  });
  it('ignores malformed mode timestamps while retaining valid earlier signals', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'application.log',
          text: `2024-13-01 00:00:00.000|Info|application|Session mode: PvpSeason\n${day} 09:00:00.000|Info|application|Session mode: Pve`,
        },
        { name: 'notifications.log', text: event('event', 12) },
      ],
      [quest]
    );
    expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.unknown).toEqual([]);
  });
  it('does not treat URLs in inline chat payloads as mode switches', () => {
    const chat = `${day} 09:30:00.000|Info|notifications|Got notification | ChatMessageReceived ${JSON.stringify({ message: { type: 1, text: 'https://gw-pve-01.escapefromtarkov.com/client/quest/list' } })}\n`;
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'application.log',
          text: `${day} 09:00:00.000|Info|application|Session mode: Regular`,
        },
        { name: 'notifications.log', text: chat + event('quest', 12) },
      ],
      [quest]
    );
    expect(result.matchedTaskIdsByMode.pvp).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([]);
  });
  it('does not apply future mode signals to preceding events', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'backend.log',
          text: backendPayload(
            'gw-pve-01.escapefromtarkov.com',
            '/client/quest/list',
            `${day} 11:00:00.000`
          ),
        },
        { name: 'notifications.log', text: event('event', 12) },
      ],
      [quest]
    );
    expect(result.matchedTaskIdsByMode.unknown).toEqual([quest]);
  });
  it('orders offset timestamps by instant, including mixed record envelopes', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'backend.log',
          text: backendPayload(
            'gw-pve-01.escapefromtarkov.com',
            '/client/quest/list',
            `${day} 10:00:00.000 +03:00`
          ),
        },
        { name: 'notifications.log', text: event('event', 12, `${day} 08:00:00.000 +00:00`) },
      ],
      [quest]
    );
    expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
  });
  it('keeps individually selected timestamped files in separate sessions', () => {
    const prefixA = `${day.replaceAll('-', '.')}_09-00-00_1.1.0.1.46911`;
    const prefixB = `${day.replaceAll('-', '.')}_09-30-00_1.1.0.1.46911`;
    const result = parseEftLogsForQuestImport(
      [
        {
          name: `${prefixA} backend.log`,
          text: backendPayload(
            'gw-pvp-season-01.escapefromtarkov.com',
            '/client/quest/list',
            `${day} 09:00:00.000`
          ),
        },
        {
          name: `${prefixB} backend.log`,
          text: backendPayload(
            'gw-pve-01.escapefromtarkov.com',
            '/client/quest/list',
            `${day} 09:30:00.000`
          ),
        },
        { name: `${prefixA} notifications.log`, text: event('seasonal-event', 12) },
        { name: `${prefixB} notifications.log`, text: event('pve-event', 12) },
      ],
      [quest]
    );
    expect(result.versionSessionCounts['1.1.0.1.46911']).toBe(2);
    expect(result.matchedTaskIdsByMode.seasonal).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
    expect(result.dedupedCompletionEventCount).toBe(2);
  });
  it('ignores Arena filenames and folders', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'Logs/log_arena_2026.08.29_09-00-00_0.4.2.5.42886/notifications.log',
          text: event('arena', 12),
        },
        { name: 'arena_2026.08.29 notifications.log', text: event('arena-flat', 12) },
      ],
      [quest]
    );
    expect(result.filesParsed).toBe(0);
  });
  it('recovers after truncated JSON without consuming the next record', () => {
    const broken = `${day} 09:00:00.000|Info|notifications|Got notification | ChatMessageReceived\n{"message": {\n`;
    const result = parseEftNotificationLogText(broken + event('valid', 12));
    expect(result.parseErrorCount).toBe(1);
    expect(result.completionEventCount).toBe(1);
  });
  it('does not borrow a different notification body or parse quest-shaped user text', () => {
    const text = `${day} 09:00:00.000|Info|notifications|Got notification | ChatMessageReceived\n${day} 09:01:00.000|Info|notifications|Got notification | UserConfirmed\n{"message":{"type":12,"templateId":"${quest} successMessageText"}}\n`;
    expect(parseEftNotificationLogText(text).completionEventCount).toBe(0);
    expect(parseEftNotificationLogText(event('chat', 1)).completionEventCount).toBe(0);
  });
  it('uses the latest quest state independent of file order, including failure and restart', () => {
    const files = [
      { name: 'a notifications.log', text: event('restart', 10, `${day} 12:00:00.000`) },
      {
        name: 'b notifications.log',
        text: event('fail', 11, `${day} 11:00:00.000`) + event('start', 10),
      },
    ];
    for (const input of [files, [...files].reverse()]) {
      const result = parseEftLogsForQuestImport(input, [quest]);
      expect(result.dedupedFailedEventCount).toBe(1);
      expect(result.matchedStartedTaskIds).toEqual([quest]);
      expect(result.matchedFailedTaskIds).toEqual([]);
    }
  });
  it('excludes Seasonal history before the active season and at its end boundary', () => {
    const seasonEnd = Date.parse('2026-12-07T12:00:00.000Z');
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'backend.log',
          text: backendPayload(
            'gw-pvp-season-01.escapefromtarkov.com',
            '/client/quest/list',
            seasonDate(seasonStart - 86400000)
          ),
        },
        {
          name: 'notifications.log',
          text:
            event('old', 12, seasonDate(seasonStart - 1)) +
            event('start-boundary', 10, seasonDate(seasonStart)) +
            event('before-end', 10, seasonDate(seasonEnd - 1)) +
            event('end', 12, seasonDate(seasonEnd)) +
            event('current', 10),
        },
      ],
      [quest]
    );
    expect(result.skippedSeasonalEventCount).toBe(2);
    expect(result.dedupedStartedEventCount).toBe(3);
    expect(result.matchedTaskIds).toEqual([]);
    expect(result.matchedStartedTaskIdsByMode.seasonal).toEqual([quest]);
  });
});
describe('notification replays', () => {
  const quest = '61604635c725987e815b1a46';
  const notification = (id: string, type: number, original: string, received: string) =>
    `${received}|Info|notifications|Got notification | ChatMessageReceived\n${JSON.stringify({ eventId: id, message: { type, templateId: quest, dt: Date.parse(original) / 1000 } })}\n`;
  it('applies the Seasonal cutoff to the original event time during a later import', () => {
    const beforeEnd = '2026-12-07T11:59:59.999Z';
    const end = '2026-12-07T12:00:00.000Z';
    const received = '2026-12-07 12:05:00.000';
    const files = [
      {
        name: 'log_seasonal/application.log',
        text: '2026-12-07 08:00:00.000|Info|application|Session mode: PvpSeason',
      },
      {
        name: 'log_seasonal/notifications.log',
        text:
          notification('seasonal-before-end', 12, beforeEnd, received) +
          notification('seasonal-at-end', 12, end, received),
      },
      {
        name: 'log_pve/application.log',
        text: '2026-12-07 08:00:00.000|Info|application|Session mode: Pve',
      },
      {
        name: 'log_pve/notifications.log',
        text: notification('pve-at-end', 12, end, received),
      },
    ];
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-08T12:00:00.000Z'));
      const result = parseEftLogsForQuestImport(files, [quest]);
      expect(result.skippedSeasonalEventCount).toBe(1);
      expect(result.events).toHaveLength(2);
      expect(result.events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ mode: 'seasonal', occurredAt: Date.parse(beforeEnd) }),
          expect.objectContaining({ mode: 'pve', occurredAt: Date.parse(end) }),
        ])
      );
      expect(result.matchedTaskIdsByMode.seasonal).toEqual([quest]);
      expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('does not let a replayed completion override a later restart', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'notifications.log',
          text:
            notification('old', 12, '2026-08-29T09:00:00Z', '2026-08-29 12:00:00.000') +
            notification('restart', 10, '2026-08-29T11:00:00Z', '2026-08-29 11:00:00.000'),
        },
      ],
      [quest]
    );
    expect(result.matchedTaskIds).toEqual([]);
    expect(result.matchedStartedTaskIds).toEqual([quest]);
  });
  it.each(['Pve', 'PvpSeason'])(
    'keeps the earliest routing when an event is replayed in %s',
    (mode) => {
      const files = [
        {
          name: 'log_original/application.log',
          text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular`,
        },
        {
          name: 'log_original/notifications.log',
          text: notification(
            'stable-event',
            12,
            `${seasonDay}T10:00:00Z`,
            `${seasonDay} 10:00:01.000`
          ),
        },
        {
          name: 'log_replay/application.log',
          text: `${seasonDay} 11:00:00.000|Info|application|Session mode: ${mode}`,
        },
        {
          name: 'log_replay/notifications.log',
          text: notification(
            'stable-event',
            12,
            `${seasonDay}T10:00:00Z`,
            `${seasonDay} 12:00:00.000`
          ),
        },
      ];
      for (const input of [files, [...files].reverse()]) {
        const result = parseEftLogsForQuestImport(input, [quest]);
        expect(result.dedupedCompletionEventCount).toBe(1);
        expect(result.matchedTaskIdsByMode.pvp).toEqual([quest]);
        expect(result.matchedTaskIdsByMode.pve).toEqual([]);
        expect(result.matchedTaskIdsByMode.seasonal).toEqual([]);
      }
    }
  );
  it('does not erase conflicting mode evidence with a partial same-time copy', () => {
    const text = notification(
      'same-event',
      12,
      `${seasonDay}T10:00:00Z`,
      `${seasonDay} 10:00:00.000`
    );
    const files = [
      {
        name: 'log_conflict/application.log',
        text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular\n${seasonDay} 09:00:00.000|Info|application|Session mode: Pve`,
      },
      { name: 'log_conflict/notifications.log', text },
      {
        name: 'log_partial/application.log',
        text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular`,
      },
      { name: 'log_partial/notifications.log', text },
    ];
    for (const input of [files, [...files].reverse()]) {
      const result = parseEftLogsForQuestImport(input, [quest]);
      expect(result.dedupedCompletionEventCount).toBe(1);
      expect(result.matchedTaskIdsByMode.unknown).toEqual([quest]);
      expect(result.matchedTaskIdsByMode.pvp).toEqual([]);
      expect(result.matchedTaskIdsByMode.pve).toEqual([]);
    }
  });
  it('deduplicates legacy message IDs across modes without a server event ID', () => {
    const message = {
      _id: 'stable-message',
      type: 12,
      templateId: quest,
      dt: Date.parse(`${seasonDay}T10:00:00Z`) / 1000,
    };
    const line = (hour: string) =>
      `${seasonDay} ${hour}:00:00.000|Info|notifications|Got notification | ChatMessageReceived\n${JSON.stringify({ message })}\n`;
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'application.log',
          text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular\n${seasonDay} 11:00:00.000|Info|application|Session mode: Pve`,
        },
        { name: 'notifications.log', text: line('12') + line('10') },
      ],
      [quest]
    );
    expect(result.dedupedCompletionEventCount).toBe(1);
    expect(result.matchedTaskIdsByMode.pvp).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([]);
  });
  it('preserves independent mode events when only a quest and original time are available', () => {
    const message = {
      type: 12,
      templateId: quest,
      dt: Date.parse(`${seasonDay}T10:00:00Z`) / 1000,
    };
    const text = `${seasonDay} 10:00:00.000|Info|notifications|Got notification | ChatMessageReceived\n${JSON.stringify({ message })}\n`;
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'log_pvp/application.log',
          text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular`,
        },
        { name: 'log_pvp/notifications.log', text },
        {
          name: 'log_pve/application.log',
          text: `${seasonDay} 09:00:00.000|Info|application|Session mode: Pve`,
        },
        { name: 'log_pve/notifications.log', text },
      ],
      [quest]
    );
    expect(result.dedupedCompletionEventCount).toBe(2);
    expect(result.matchedTaskIdsByMode.pvp).toEqual([quest]);
    expect(result.matchedTaskIdsByMode.pve).toEqual([quest]);
  });
  it('keeps distinct deliveries when sparse logs have neither identity nor original time', () => {
    const line = (hour: string, type: number) =>
      `${seasonDay} ${hour}:00:00.000|Info|notifications|Got notification | ChatMessageReceived\n${JSON.stringify({ message: { type, templateId: quest } })}\n`;
    const result = parseEftLogsForQuestImport(
      [{ name: 'notifications.log', text: line('10', 12) + line('11', 10) + line('12', 12) }],
      [quest]
    );
    expect(result.dedupedCompletionEventCount).toBe(2);
    expect(result.matchedTaskIds).toEqual([quest]);
    expect(result.matchedStartedTaskIds).toEqual([]);
  });
  it('rejects a prior-season message replayed during the active season', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: 'application.log',
          text: `${seasonDay} 08:00:00.000|Info|application|Session mode: PvpSeason`,
        },
        {
          name: 'notifications.log',
          text: notification(
            'old',
            12,
            new Date(seasonStart - 86400000).toISOString(),
            `${seasonDay} 12:00:00.000`
          ),
        },
      ],
      [quest]
    );
    expect(result.skippedSeasonalEventCount).toBe(1);
    expect(result.matchedTaskIds).toEqual([]);
  });
});
describe('multi-account log separation', () => {
  const questA = '61604635c725987e815b1a46';
  const questB = '5ac2426c86f774138762edfe';
  const questC = '657315ddab5a49b71f098853';
  const accountA = '1111111';
  const accountB = '2222222';
  const login = (account: string, timestamp: string, message = 'PrepareSelectedProfileLocally') =>
    `${timestamp}|1.2.0.0.47888|Info|application|${message} ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:${account}`;
  const sessionA = 'Logs/log_2026.02.20_10-00-00_1.2.0.0.47888';
  const sessionB = 'Logs/log_2026.02.21_10-00-00_1.2.0.0.47888';
  const twoAccountLogs = [
    { name: `${sessionA}/application_000.log`, text: login(accountA, '2026-02-20 10:00:01.000') },
    {
      name: `${sessionA}/push-notifications_000.log`,
      text: completionPayload('evt-a', `${questA} successMessageText`, '2026-02-20 11:00:00.000'),
    },
    { name: `${sessionB}/application_000.log`, text: login(accountB, '2026-02-21 10:00:01.000') },
    {
      name: `${sessionB}/push-notifications_000.log`,
      text: completionPayload('evt-b', `${questB} successMessageText`, '2026-02-21 11:00:00.000'),
    },
  ];
  const ids = [questA, questB, questC];
  it('lists each account with its session count, most recent first', () => {
    const result = parseEftLogsForQuestImport(twoAccountLogs, ids);
    expect(result.availableAccounts.map((account) => account.id)).toEqual([accountB, accountA]);
    expect(result.availableAccounts.map((account) => account.sessionCount)).toEqual([1, 1]);
    expect(result.hasMultipleAccounts).toBe(true);
  });
  it('reports the known game modes seen for each account', () => {
    const modeLine = (timestamp: string, mode: string) =>
      `${timestamp}|1.2.0.0.47888|Info|application|Session mode: ${mode}`;
    const files = [
      {
        name: `${sessionA}/application_000.log`,
        text: [
          login(accountA, '2026-02-20 10:00:01.000'),
          modeLine('2026-02-20 10:00:02.000', 'Pve'),
        ].join('\n'),
      },
      twoAccountLogs[1]!,
      {
        name: `${sessionB}/application_000.log`,
        text: [
          modeLine('2026-02-21 09:59:59.000', 'Regular'),
          login(accountB, '2026-02-21 10:00:01.000'),
        ].join('\n'),
      },
      twoAccountLogs[3]!,
    ];
    const result = parseEftLogsForQuestImport(files, ids);
    const modes = Object.fromEntries(result.availableAccounts.map((a) => [a.id, a.modes]));
    expect(modes).toEqual({ [accountA]: ['pve'], [accountB]: ['pvp'] });
    const unknown = parseEftLogsForQuestImport(twoAccountLogs, ids);
    expect(unknown.availableAccounts.map((account) => account.modes)).toEqual([[], []]);
  });
  it('includes the backend mode at a repeated login when another account logs in at the same time', () => {
    const transition = '2026-02-20 10:00:03.000';
    const header = '|1.2.0.0.47888|Info|application|Session mode: ';
    const files = [
      {
        name: `${sessionA}/application_000.log`,
        text: [
          '2026-02-20 10:00:00.000' + header + 'Regular',
          login(accountA, '2026-02-20 10:00:01.000'),
          login(accountA, transition),
          transition + header + 'Pve',
          login(accountB, transition),
        ].join('\n'),
      },
      twoAccountLogs[1]!,
    ];
    const result = parseEftLogsForQuestImport(files, ids);
    const modes = Object.fromEntries(
      result.availableAccounts.map((account) => [account.id, account.modes])
    );
    expect(modes).toEqual({ [accountA]: ['pvp', 'pve'], [accountB]: ['pve'] });
  });
  it('defaults to the most recently played account and excludes the other', () => {
    const result = parseEftLogsForQuestImport(twoAccountLogs, ids);
    expect(result.selectedAccount).toBe(accountB);
    expect(result.matchedTaskIds).toEqual([questB]);
  });
  it('imports only the requested account', () => {
    const result = parseEftLogsForQuestImport(twoAccountLogs, ids, { account: accountA });
    expect(result.selectedAccount).toBe(accountA);
    expect(result.matchedTaskIds).toEqual([questA]);
  });
  it('falls back to the default account when the request is unknown', () => {
    const result = parseEftLogsForQuestImport(twoAccountLogs, ids, { account: '9999999' });
    expect(result.selectedAccount).toBe(accountB);
  });
  it('includes every account only when explicitly requested with null', () => {
    const result = parseEftLogsForQuestImport(twoAccountLogs, ids, { account: null });
    expect(result.selectedAccount).toBeNull();
    expect([...result.matchedTaskIds].sort()).toEqual([questA, questB].sort());
  });
  it('accepts legacy SelectProfile lines and output-channel mirrors', () => {
    const result = parseEftLogsForQuestImport(
      [
        {
          name: `${sessionA}/output_000.log`,
          text: `2026-02-20 10:00:01.000|1.0.0.0.1|Info|output|application|SelectProfile ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:${accountA}`,
        },
        twoAccountLogs[1]!,
      ],
      ids
    );
    expect(result.selectedAccount).toBe(accountA);
  });
  it('bounds account matching work for repeated profile markers without an account', () => {
    const started = performance.now();
    const result = parseEftLogsForQuestImport(
      [
        {
          name: `${sessionA}/application_000.log`,
          text: login('', '2026-02-20 10:00:01.000').replace(
            'AccountId:',
            'SelectProfile '.repeat(100_000)
          ),
        },
      ],
      ids
    );
    expect(result.availableAccounts).toEqual([]);
    expect(performance.now() - started).toBeLessThan(10_000);
  });
  it('attributes events by the latest preceding login when accounts switch in one session', () => {
    const files = [
      {
        name: `${sessionA}/application_000.log`,
        text: [
          login(accountA, '2026-02-20 10:00:01.000'),
          login(accountB, '2026-02-20 12:00:00.000'),
        ].join('\n'),
      },
      {
        name: `${sessionA}/push-notifications_000.log`,
        text:
          completionPayload('evt-a', `${questA} successMessageText`, '2026-02-20 11:00:00.000') +
          completionPayload('evt-b', `${questB} successMessageText`, '2026-02-20 13:00:00.000'),
      },
    ];
    expect(parseEftLogsForQuestImport(files, ids, { account: accountA }).matchedTaskIds).toEqual([
      questA,
    ]);
    expect(parseEftLogsForQuestImport(files, ids, { account: accountB }).matchedTaskIds).toEqual([
      questB,
    ]);
  });
  it('counts only the selected account events and leaves same-millisecond ties unidentified', () => {
    const files = [
      {
        name: `${sessionA}/application_000.log`,
        text: [
          login(accountA, '2026-02-20 10:00:01.000'),
          login(accountB, '2026-02-20 12:00:00.000'),
        ].join('\n'),
      },
      {
        name: `${sessionA}/push-notifications_000.log`,
        text:
          completionPayload('evt-a', `${questA} successMessageText`, '2026-02-20 11:00:00.000') +
          completionPayload('evt-b', `${questB} successMessageText`, '2026-02-20 13:00:00.000') +
          completionPayload('evt-t', `${questC} successMessageText`, '2026-02-20 12:00:00.000'),
      },
    ];
    const a = parseEftLogsForQuestImport(files, ids, { account: accountA });
    expect(a.completionEventCount).toBe(1);
    expect(a.matchedTaskIds).toEqual([questA]);
    const b = parseEftLogsForQuestImport(files, ids, { account: accountB });
    expect(b.completionEventCount).toBe(1);
    expect(b.matchedTaskIds).toEqual([questB]);
  });
  it('keeps sessions without a recorded login separate when several accounts exist', () => {
    const files = [
      ...twoAccountLogs,
      {
        name: 'Logs/log_2026.02.22_10-00-00_1.2.0.0.47888/push-notifications_000.log',
        text: completionPayload('evt-c', `${questC} successMessageText`, '2026-02-22 11:00:00.000'),
      },
    ];
    const result = parseEftLogsForQuestImport(files, ids);
    expect(result.availableAccounts.map((account) => account.id)).toEqual([
      accountB,
      accountA,
      'unidentified',
    ]);
    expect(result.matchedTaskIds).toEqual([questB]);
    expect(
      parseEftLogsForQuestImport(files, ids, { account: 'unidentified' }).matchedTaskIds
    ).toEqual([questC]);
  });
  it.each([
    [12, 'matchedTaskIds'],
    [10, 'matchedStartedTaskIds'],
    [11, 'matchedFailedTaskIds'],
  ] as const)('retains pre-login events of type %s in the unidentified preview', (type, field) => {
    const files = [
      ...twoAccountLogs.slice(0, 2),
      {
        name: `${sessionB}/application_001.log`,
        text: login(accountB, '2026-02-21 12:00:00.000'),
      },
      {
        name: `${sessionB}/push-notifications_000.log`,
        text: completionPayload('evt-before-login', `${questC} successMessageText`).replace(
          '"type": 12',
          `"type": ${type}`
        ),
      },
      {
        name: `${sessionB}/push-notifications_001.log`,
        text: completionPayload(
          'evt-after-login',
          `${questB} successMessageText`,
          '2026-02-21 13:00:00.000'
        ),
      },
    ];
    const unidentified = parseEftLogsForQuestImport(files, ids, { account: 'unidentified' });
    expect(unidentified.selectedAccount).toBe('unidentified');
    expect(unidentified.availableAccounts).toContainEqual({
      id: 'unidentified',
      sessionCount: 1,
      lastSeen: null,
      modes: [],
    });
    expect(unidentified.availableVersions).toEqual(['1.2.0.0.47888']);
    expect(unidentified.versionSessionCounts).toEqual({ '1.2.0.0.47888': 1 });
    expect(unidentified[field]).toEqual([questC]);
    expect(unidentified.events).toHaveLength(1);
    for (const [account, quest] of [
      [accountA, questA],
      [accountB, questB],
    ]) {
      const preview = parseEftLogsForQuestImport(files, ids, { account });
      expect(preview.matchedTaskIds).toEqual([quest]);
      expect(preview.events).toHaveLength(1);
    }
  });
  it('folds sessions without a recorded login into the only identified account', () => {
    const result = parseEftLogsForQuestImport(
      [
        twoAccountLogs[0]!,
        twoAccountLogs[1]!,
        {
          name: 'Logs/log_2026.02.22_10-00-00_1.2.0.0.47888/push-notifications_000.log',
          text: completionPayload(
            'evt-c',
            `${questC} successMessageText`,
            '2026-02-22 11:00:00.000'
          ),
        },
      ],
      ids
    );
    expect(result.hasMultipleAccounts).toBe(false);
    expect([...result.matchedTaskIds].sort()).toEqual([questA, questC].sort());
  });
  it('does not filter when no log records an account', () => {
    const result = parseEftLogsForQuestImport([twoAccountLogs[1]!], ids);
    expect(result.selectedAccount).toBeNull();
    expect(result.hasMultipleAccounts).toBe(false);
    expect(result.matchedTaskIds).toEqual([questA]);
  });
  it('limits available versions to the selected account', () => {
    const files = [
      {
        name: 'Logs/log_2025.07.17_10-00-00_0.16.8.1.38114/application_000.log',
        text: login(accountA, '2025-07-17 10:00:01.000'),
      },
      {
        name: 'Logs/log_2025.07.17_10-00-00_0.16.8.1.38114/push-notifications_000.log',
        text: completionPayload('evt-a', `${questA} successMessageText`, '2025-07-17 11:00:00.000'),
      },
      twoAccountLogs[2]!,
      twoAccountLogs[3]!,
    ];
    expect(parseEftLogsForQuestImport(files, ids, { account: accountA }).availableVersions).toEqual(
      ['0.16.8.1.38114']
    );
    expect(parseEftLogsForQuestImport(files, ids, { account: accountB }).availableVersions).toEqual(
      ['1.2.0.0.47888']
    );
  });
});
