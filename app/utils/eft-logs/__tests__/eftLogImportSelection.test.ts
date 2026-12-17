import { describe, expect, it } from 'vitest';
import {
  createEftLogImportSelection,
  eftEventDestination,
  eftEventsSkippedByCutoff,
  hasInvalidEftLogCutoff,
  selectEftImportEvents,
} from '@/utils/eft-logs/importPreview';
import type { EftQuestImportEvent } from '@/utils/eft-logs/questParser';
const questId = '61604635c725987e815b1a46';
const event = (
  mode: EftQuestImportEvent['mode'],
  status: EftQuestImportEvent['status'],
  occurredAt = 1000
): EftQuestImportEvent => ({
  mode,
  status,
  questId,
  eventKey: `${mode}:${status}:${occurredAt}`,
  occurredAt,
  timestamp: '2026-10-01 10:00:00.000',
});
describe('EFT import selection', () => {
  it('seeds per-mode cutoffs without sharing the caller object', () => {
    const since = { pvp: 5000 };
    const selection = createEftLogImportSelection([event('pvp', 'completed')], since);
    expect(selection.since).toEqual({ pvp: 5000 });
    expect(selection.since).not.toBe(since);
  });
  it('lists the latest quest states a cutoff leaves out, routed to their destination', () => {
    const otherQuest = '5967530a86f77462ba22226b';
    const old = event('pvp', 'completed', 1000);
    const restarted = { ...event('pvp', 'started', 9000), questId: otherQuest };
    const restartedEarlier = { ...event('pvp', 'completed', 2000), questId: otherQuest };
    const unknownOld = { ...event('unknown', 'completed', 1500), questId: 'unknown-quest' };
    const events = [old, restartedEarlier, restarted, unknownOld];
    const selection = {
      ...createEftLogImportSelection(events, { pvp: 5000 }),
      modes: ['pvp', 'unknown'] as const,
    };
    const skipped = eftEventsSkippedByCutoff(events, selection, 'pvp');
    expect(skipped.map((entry) => [entry.questId, entry.mode, entry.status])).toEqual(
      expect.arrayContaining([
        [questId, 'pvp', 'completed'],
        ['unknown-quest', 'pvp', 'completed'],
      ])
    );
    expect(skipped).toHaveLength(2);
    expect(selectEftImportEvents(events, selection, 'pvp').map((entry) => entry.questId)).toEqual([
      otherQuest,
    ]);
  });
  it('skips nothing when no cutoff is set', () => {
    const events = [event('pvp', 'completed')];
    expect(eftEventsSkippedByCutoff(events, createEftLogImportSelection(events), 'pvp')).toEqual(
      []
    );
  });
  it('does not report quests that match no destination task as skipped', () => {
    const unmatched = { ...event('pvp', 'completed', 1000), matchedModes: [] };
    const selection = createEftLogImportSelection([unmatched], { pvp: 5000 });
    expect(eftEventsSkippedByCutoff([unmatched], selection, 'pvp')).toEqual([]);
  });
  it('defaults to known modes and requires opting in to unidentified evidence in mixed logs', () => {
    expect(
      createEftLogImportSelection([event('pve', 'completed'), event('unknown', 'started')]).modes
    ).not.toContain('unknown');
    expect(createEftLogImportSelection([event('unknown', 'completed')]).modes).toContain('unknown');
  });
  it('validates cutoffs only for selected sources and the unidentified destination', () => {
    const selection = {
      ...createEftLogImportSelection(),
      modes: ['pve'] as const,
      since: { pvp: NaN },
    };
    expect(hasInvalidEftLogCutoff(selection, 'pvp')).toBe(false);
    const unidentified = { ...selection, modes: ['unknown'] as const };
    expect(hasInvalidEftLogCutoff(unidentified, 'pve')).toBe(false);
    expect(hasInvalidEftLogCutoff(unidentified, 'pvp')).toBe(false);
    expect(hasInvalidEftLogCutoff({ ...unidentified, modes: ['pvp', 'unknown'] }, 'pvp')).toBe(
      true
    );
    expect(hasInvalidEftLogCutoff({ ...selection, modes: ['pvp'] }, 'pve')).toBe(true);
  });
  it('routes unidentified events only to an explicitly included destination', () => {
    const selection = { ...createEftLogImportSelection(), modes: ['pve', 'unknown'] as const };
    expect(eftEventDestination('unknown', selection)).toBeUndefined();
    expect(eftEventDestination('unknown', selection, 'pvp')).toBeUndefined();
    expect(eftEventDestination('unknown', selection, 'pve')).toBe('pve');
    expect(eftEventDestination('pve', selection, 'pvp')).toBe('pve');
  });
  it('imports only the selected source mode without routing excluded unknown events', () => {
    const events = ['pvp', 'pve', 'seasonal', 'unknown'].map((mode) =>
      event(mode as EftQuestImportEvent['mode'], 'completed')
    );
    const selection = { ...createEftLogImportSelection(events), modes: ['pve'] as const };
    expect(selectEftImportEvents(events, selection, 'pvp')).toEqual([events[1]]);
  });
  it('does not route unidentified evidence without an explicit included destination', () => {
    const events = [event('unknown', 'completed')];
    const selection = {
      ...createEftLogImportSelection(events),
      modes: ['pve', 'unknown'] as const,
    };
    expect(selectEftImportEvents(events, selection, 'pvp')).toEqual([]);
    expect(selectEftImportEvents(events, selection)).toEqual([]);
    expect(selectEftImportEvents(events, selection, 'pve')[0]?.mode).toBe('pve');
  });
  it('filters states after reconciliation instead of resurrecting an older completion', () => {
    const events = [event('pve', 'completed'), event('pve', 'failed', 2000)];
    const selection = { ...createEftLogImportSelection(events), statuses: ['completed'] as const };
    expect(selectEftImportEvents(events, selection, 'pve')).toEqual([]);
  });
  it('excludes replayed pre-reset events using original time, with independent inclusive mode cutoffs', () => {
    const events = [event('pvp', 'completed'), event('pve', 'started', 2000)];
    const selection = { ...createEftLogImportSelection(events), since: { pvp: 2000, pve: 2000 } };
    expect(selectEftImportEvents(events, selection, 'pve')).toEqual([events[1]]);
  });
  it('uses receipt time only when original time is absent and excludes undated events with a cutoff', () => {
    const undated = {
      ...event('pve', 'completed'),
      occurredAt: undefined,
      timestamp: null,
      questId: '5ac2426c86f774138762edfe',
    };
    const dated = { ...event('pve', 'started'), occurredAt: undefined };
    const selection = {
      ...createEftLogImportSelection([dated]),
      since: { pve: Date.parse('2026-10-01T10:00:00Z') },
    };
    expect(selectEftImportEvents([undated, dated], selection, 'pve')).toEqual([dated]);
  });
  it('applies the destination cutoff to unidentified evidence after explicit routing', () => {
    const events = [event('unknown', 'completed')];
    const selection = { ...createEftLogImportSelection(events), since: { pve: 2000 } };
    expect(selectEftImportEvents(events, selection, 'pve')).toEqual([]);
    expect(selectEftImportEvents(events, selection, 'pvp')[0]?.mode).toBe('pvp');
  });
  it('allows empty mode or state selections without falling back to all data', () => {
    const events = [event('pve', 'completed')];
    expect(
      selectEftImportEvents(events, { ...createEftLogImportSelection(events), modes: [] }, 'pve')
    ).toEqual([]);
    expect(
      selectEftImportEvents(events, { ...createEftLogImportSelection(events), statuses: [] }, 'pve')
    ).toEqual([]);
  });
});
