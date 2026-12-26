import { describe, expect, it } from 'vitest';
import { createEftLogLiveTailer } from '@/utils/eft-logs/liveTailer';
import { hasOutsideSeasonEvents, parseEftLogsForQuestImport } from '@/utils/eft-logs/questParser';
import type { EftLogDirectoryLike } from '@/utils/eft-logs/sources';
// Uses the real ACTIVE_SEASON. Other parser tests mock it, so they cannot catch a missing start.
const quest = '61604635c725987e815b1a46';
const session = 'log_2026.12.26_10-38-21_1.4.0.0.49581';
const filePrefix = '2026.12.26_10-38-21_1.4.0.0.49581';
const header = (time: string, channel: string) =>
  `2026-12-26 ${time}|1.4.0.0.49581|Info|${channel}|`;
const applicationLog = [
  `${header('10:38:31.520', 'application')}Session mode: Regular`,
  `${header('10:43:07.420', 'application')}Session mode: PvpSeason`,
  '',
].join('\n');
const backendLog = `${header('10:43:07.900', 'backend')}---> Request HTTPS, id [1]: URL: https://gw-pvp-season.escapefromtarkov.com/client/quest/list. \n`;
const notification = (id: string, occurredAt: string) =>
  `${header('10:45:00.000', 'push-notifications')}Got notification | ChatMessageReceived\n${JSON.stringify(
    {
      eventId: id,
      message: {
        _id: id,
        dt: Date.parse(occurredAt) / 1000,
        type: 12,
        templateId: `${quest} successMessageText`,
      },
    }
  )}\n`;
const logs = (notifications: string): Record<string, string> => ({
  [`${filePrefix} application_000.log`]: applicationLog,
  [`${filePrefix} backend_000.log`]: backendLog,
  [`${filePrefix} push-notifications_000.log`]: notifications,
});
const importFiles = (notifications: string) =>
  Object.entries(logs(notifications)).map(([name, text]) => ({ name: `${session}/${name}`, text }));
async function* entries(values: unknown[]) {
  yield* values;
}
const logsFolder = (notifications: string) => {
  const files = Object.entries(logs(notifications)).map(([name, text]) => ({
    kind: 'file',
    name,
    getFile: async () => new File([text], name),
  }));
  const folder = { kind: 'directory', name: session, values: () => entries(files) };
  return {
    kind: 'directory',
    name: 'Logs',
    values: () => entries([folder]),
  } as unknown as EftLogDirectoryLike;
};
const currentTimes = ['2026-12-26T07:00:00Z', '2026-12-26T15:45:00Z'];
const previousTimes = [
  '2026-10-05T12:00:00Z',
  '2026-12-07T11:59:59Z',
  '2026-12-20T12:00:00Z',
  '2026-12-26T06:59:59Z',
];
describe('Season 2 logs from game version 1.4', () => {
  it.each(currentTimes)('imports a Seasonal completion sent at %s', (time) => {
    const result = parseEftLogsForQuestImport(importFiles(notification('new', time)), [quest]);
    expect(result.includedVersions).toEqual(['1.4.0.0.49581']);
    expect(result.matchedTaskIdsByMode.seasonal).toEqual([quest]);
    expect(result.skippedSeasonalEventCount).toBe(0);
    expect(hasOutsideSeasonEvents(result.events, 'seasonal')).toBe(false);
  });
  it.each(previousTimes)('skips a completion sent at %s and replayed in Season 2', (time) => {
    const result = parseEftLogsForQuestImport(importFiles(notification('old', time)), [quest]);
    expect(result.events).toEqual([]);
    expect(result.skippedSeasonalEventCount).toBe(1);
  });
  it('live sync returns Season 2 events and ignores replayed Season 1 events', async () => {
    const current = await createEftLogLiveTailer().tick(
      logsFolder(notification('new', currentTimes[1]!))
    );
    expect(current.newEvents).toEqual([
      expect.objectContaining({ mode: 'seasonal', questId: quest, status: 'completed' }),
    ]);
    const replayed = await createEftLogLiveTailer().tick(
      logsFolder(notification('old', previousTimes[1]!))
    );
    expect(replayed.sessionName).toBe(session);
    expect(replayed.newEvents).toEqual([]);
  });
});
