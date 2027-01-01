import { describe, expect, it } from 'vitest';
import { mapAvailableQuestIds, prepareAvailability } from '@/server/utils/mapQuestAvailability';
import { TASK_ID_REGISTRY } from '@/utils/constants';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
import { normalizeTraderRequirements } from '@/utils/tasks/requirements';
import type { StoryChapter, Task } from '@/types/tarkov';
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
  it('counts the edition starting reputation toward reputation gates', () => {
    const trader = { id: '54cb50c76803fa8b248b4571', name: 'Prapor', normalizedName: 'prapor' };
    const standard = {
      id: 'standard',
      value: 1,
      title: 'Standard',
      defaultStashLevel: 1,
      defaultCultistCircleLevel: 0,
      traderRepBonus: {},
    };
    const repCatalog = {
      ...catalog,
      traders: [trader],
      tasks: [
        {
          id: 'reputation-gated',
          normalizedTraderRequirements: normalizeTraderRequirements([
            { id: 'rep', requirementType: 'reputation', value: 0.2, compareMethod: '>=', trader },
          ]),
        },
      ] as Task[],
      editions: [standard, { ...standard, id: 'both', value: 6, traderRepBonus: { prapor: 0.2 } }],
    };
    const saved = sanitizeOwnedProgressData({ level: 10, pmcFaction: 'USEC' });
    expect(mapAvailableQuestIds(saved, repCatalog, 'pvp', 1, true)).toEqual([]);
    expect(mapAvailableQuestIds(saved, repCatalog, 'pvp', 6, true)).toEqual(['reputation-gated']);
  });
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
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'matches fresh full-catalog results across saves and editions in %s',
    (mode) => {
      const edition = {
        id: 'standard',
        value: 1,
        title: 'Standard',
        defaultStashLevel: 1,
        defaultCultistCircleLevel: 0,
        traderRepBonus: {},
        excludedTaskIds: ['starter'],
      };
      const full = {
        ...catalog,
        tasks: [
          ...tasks,
          { id: 'prestige', name: 'New Beginning', wikiLink: '/New_Beginning_(Prestige_2)' },
          { id: 'intro', finishRewards: { traderUnlock: { id: 'vendor', name: 'Vendor' } } },
          { id: 'vendor-task', trader: { id: 'vendor', name: 'Vendor' } },
          { id: 'story-task', trader: { id: 'guide', name: 'Guide' } },
          {
            id: 'branch',
            failConditions: [{ id: 'edge', task: { id: 'complete' }, status: ['complete'] }],
          },
        ] as Task[],
        storyChapters: [
          {
            id: 'tour',
            name: 'Tour',
            normalizedName: 'tour',
            wikiLink: '',
            order: 1,
            objectives: {
              meet: {
                id: 'meet',
                order: 1,
                type: 'main',
                description: 'Meet the guide',
                unlocks: [{ type: 'trader', id: 'guide', name: 'Guide' }],
              },
            },
          },
        ] satisfies StoryChapter[],
        editions: [edition, { ...edition, id: 'edge', value: 2, excludedTaskIds: [] }],
      };
      const prepared = prepareAvailability(full);
      const first = progress(10, 1);
      const second = progress(15, 3);
      second.prestigeLevel = 1;
      second.storyChapters.tour = { objectives: { meet: { complete: true } } };
      second.taskCompletions.intro = { complete: true };
      const evaluate = (saved: typeof first, value: number) => {
        const result = mapAvailableQuestIds(saved, full, mode, value, true, prepared);
        expect(result).toEqual(
          mapAvailableQuestIds(saved, structuredClone(full), mode, value, true)
        );
        return result;
      };
      expect(evaluate(first, 1)).toEqual(['accepted', 'intro']);
      expect(evaluate(second, 2)).toEqual([
        'starter',
        'level-gated',
        'loyalty-gated',
        'accepted',
        'prestige',
        'vendor-task',
        'story-task',
      ]);
      expect(evaluate(first, 1)).toEqual(['accepted', 'intro']);
    }
  );
  it('applies the synced trader-level preference without changing progress', () => {
    const saved = progress(10, 1);
    const original = structuredClone(saved);
    expect(mapAvailableQuestIds(saved, catalog, 'pvp', 1, false)).toContain('loyalty-gated');
    expect(saved).toEqual(original);
  });
});
