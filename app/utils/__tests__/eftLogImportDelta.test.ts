import { describe, expect, it } from 'vitest';
import { computeEftLogsImportDelta } from '@/utils/eftLogImportDelta';
import { createEftLogImportSelection } from '@/utils/eftLogImportSelection';
import type { Task } from '@/types/tarkov';
import type { EftQuestImportEvent } from '@/utils/eftLogQuestParser';
const task = (id: string, name: string): Task => ({ id, name }) as Task;
const event = (
  questId: string,
  status: EftQuestImportEvent['status'],
  mode: EftQuestImportEvent['mode'] = 'pvp',
  timestamp = '2026-03-01 12:00:00.000'
): EftQuestImportEvent => ({
  eventKey: `${mode}-${questId}-${status}-${timestamp}`,
  questId,
  status,
  mode,
  timestamp,
  matchedModes: mode === 'unknown' ? ['pvp', 'pve'] : undefined,
});
describe('computeEftLogsImportDelta', () => {
  const catalogsByMode = {
    pvp: [
      task('q1', 'Debut'),
      task('q2', 'Checking'),
      task('q3', 'Delivery'),
      task('q4', 'Stirrup'),
      task('q5', 'Legacy task'),
      task('q6', 'Inactive task'),
    ],
    pve: [task('q1', 'Debut (PvE)')],
    seasonal: [],
  };
  it('separates new completed, started, failed, and already-synced tasks', () => {
    const events: EftQuestImportEvent[] = [
      event('q1', 'completed'), // already completed
      event('q2', 'completed'), // new completed
      event('q3', 'started'), // already active
      event('q4', 'started'), // new started
      event('q5', 'started'), // legacy acceptance is unknown
      event('q6', 'started'), // explicitly inactive
    ];
    const delta = computeEftLogsImportDelta({
      events,
      selection: createEftLogImportSelection(events),
      targetMode: 'pvp',
      catalogsByMode,
      progressByMode: {
        pvp: {
          taskCompletions: {
            q1: { complete: true },
            q3: { complete: false, active: true },
            q5: { complete: false },
            q6: { complete: false, active: false },
          },
        },
      },
    });
    expect(delta).toEqual({
      newCompleted: [{ id: 'q2', name: 'Checking', mode: 'pvp' }],
      newStarted: [
        { id: 'q4', name: 'Stirrup', mode: 'pvp' },
        { id: 'q5', name: 'Legacy task', mode: 'pvp' },
        { id: 'q6', name: 'Inactive task', mode: 'pvp' },
      ],
      newFailed: [],
      alreadySyncedCount: 2,
      totalNewChanges: 4,
    });
  });
  it('ignores failed events on already completed or failed tasks, and allows restarting failed tasks', () => {
    const events: EftQuestImportEvent[] = [
      event('q1', 'failed'), // completed -> ignored (already synced)
      event('q2', 'failed'), // already failed -> ignored
      event('q3', 'failed'), // incomplete -> newFailed
      event('q4', 'started'), // previously failed -> newStarted (restart)
    ];
    const delta = computeEftLogsImportDelta({
      events,
      selection: createEftLogImportSelection(events),
      targetMode: 'pvp',
      catalogsByMode,
      progressByMode: {
        pvp: {
          taskCompletions: {
            q1: { complete: true },
            q2: { complete: false, failed: true },
            q4: { complete: false, failed: true },
          },
        },
      },
    });
    expect(delta.newFailed).toEqual([{ id: 'q3', name: 'Delivery', mode: 'pvp' }]);
    expect(delta.newStarted).toEqual([{ id: 'q4', name: 'Stirrup', mode: 'pvp' }]);
    expect(delta.alreadySyncedCount).toBe(2);
    expect(delta.totalNewChanges).toBe(2);
  });
  it('routes unknown-mode events to targetMode when selected and resolves across modes', () => {
    const events: EftQuestImportEvent[] = [
      event('q1', 'completed', 'unknown'),
      event('q2', 'completed', 'pvp'),
    ];
    const selection = {
      ...createEftLogImportSelection(events),
      modes: ['pvp', 'pve', 'unknown'] as const,
    };
    const delta = computeEftLogsImportDelta({
      events,
      selection,
      targetMode: 'pve',
      catalogsByMode,
      progressByMode: {
        pvp: {},
        pve: {},
      },
    });
    expect(delta.newCompleted).toEqual([
      { id: 'q1', name: 'Debut (PvE)', mode: 'pve' },
      { id: 'q2', name: 'Checking', mode: 'pvp' },
    ]);
    expect(delta.totalNewChanges).toBe(2);
  });
  it('skips tasks missing from the mode catalog', () => {
    const events: EftQuestImportEvent[] = [event('missing-task', 'completed', 'pvp')];
    const delta = computeEftLogsImportDelta({
      events,
      selection: createEftLogImportSelection(events),
      targetMode: 'pvp',
      catalogsByMode,
      progressByMode: { pvp: {} },
    });
    expect(delta.totalNewChanges).toBe(0);
    expect(delta.alreadySyncedCount).toBe(0);
  });
});
