import { describe, expect, it } from 'vitest';
import { mapAvailableQuestIds } from '@/server/utils/mapQuestAvailability';
import { TASK_ID_REGISTRY } from '@/utils/constants';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
import { normalizeTraderRequirements } from '@/utils/tasks/requirements';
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
  { id: 'disabled', disabled: true },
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
      'wrong-faction': { active: true, complete: false },
      disabled: { active: true, complete: false },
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
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'uses the mode-specific Ref unlock in %s',
    (mode) => {
      const { EASY_MONEY_PART_1_PVP: pvpId, EASY_MONEY_PART_1_PVE: pveId } = TASK_ID_REGISTRY;
      const refCatalog = {
        ...catalog,
        tasks: [{ id: 'ref-quest', trader: { id: 'ref', name: 'Ref', normalizedName: 'ref' } }],
      };
      const saved = progress(10, 1);
      saved.taskCompletions[pveId] = { complete: true };
      expect(mapAvailableQuestIds(saved, refCatalog, mode, 1, true)).toEqual(
        mode === 'pve' ? ['ref-quest'] : []
      );
      saved.taskCompletions = { [pvpId]: { complete: true } };
      expect(mapAvailableQuestIds(saved, refCatalog, mode, 1, true)).toEqual(
        mode === 'pve' ? [] : ['ref-quest']
      );
    }
  );
  it('applies the synced trader-level preference without changing progress', () => {
    const saved = progress(10, 1);
    const original = structuredClone(saved);
    expect(mapAvailableQuestIds(saved, catalog, 'pvp', 1, false)).toContain('loyalty-gated');
    expect(saved).toEqual(original);
  });
});
