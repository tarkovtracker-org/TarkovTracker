import { describe, expect, it } from 'vitest';
import { mapAvailableQuestIds } from '@/server/utils/mapQuestAvailability';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
import { normalizeTraderRequirements } from '@/utils/taskRequirements';
import type { Task } from '@/types/tarkov';
const tasks: Task[] = [
  { id: 'starter' },
  { id: 'level-gated', minPlayerLevel: 15 },
  {
    id: 'loyalty-gated',
    normalizedTraderRequirements: normalizeTraderRequirements([
      {
        id: 'loyalty',
        requirementType: 'level',
        value: 3,
        trader: { id: 'prapor', name: 'Prapor' },
      },
    ]),
  },
  { id: 'accepted', minPlayerLevel: 50 },
  { id: 'complete' },
  { id: 'failed' },
  { id: 'wrong-faction', factionName: 'BEAR' },
];
const catalog = { tasks, traders: [], prestige: [], editions: [], storyChapters: [] };
const progress = (level: number, loyalty: number) =>
  sanitizeOwnedProgressData({
    level,
    pmcFaction: 'USEC',
    traders: { prapor: { level: loyalty } },
    taskCompletions: {
      accepted: { active: true, complete: false },
      complete: { complete: true },
      failed: { failed: true },
    },
  });
describe('Tracker map availability', () => {
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'includes eligible unsaved tasks and honors level and loyalty in %s',
    (mode) => {
      expect(mapAvailableQuestIds(progress(10, 1), catalog, mode, 1, true)).toEqual([
        'starter',
        'accepted',
      ]);
      expect(mapAvailableQuestIds(progress(15, 3), catalog, mode, 1, true)).toEqual([
        'starter',
        'level-gated',
        'loyalty-gated',
        'accepted',
      ]);
    }
  );
  it('applies the synced trader-level preference without changing progress', () => {
    const saved = progress(10, 1);
    const original = structuredClone(saved);
    expect(mapAvailableQuestIds(saved, catalog, 'pvp', 1, false)).toContain('loyalty-gated');
    expect(saved).toEqual(original);
  });
});
