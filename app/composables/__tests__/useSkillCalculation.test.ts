/**
 * Test file for useSkillCalculation composable
 */
import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useSkillCalculation } from '@/composables/useSkillCalculation';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import { MAX_SKILL_LEVEL, sortSkillsByGameOrder } from '@/utils/constants';
import { logger } from '@/utils/logger';
import type { Task } from '@/types/tarkov';
// Mock logger
vi.mock('@/utils/logger', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));
describe('useSkillCalculation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [];
    vi.clearAllMocks();
  });
  it('sets total skill level correctly', () => {
    const { setTotalSkillLevel, totalSkills } = useSkillCalculation();
    const skillName = 'Strength';
    expect(setTotalSkillLevel(skillName, 10)).toBe(true);
    expect(totalSkills.value[skillName]).toBe(10);
  });
  it('validates and clamps totalLevel input', () => {
    const { setTotalSkillLevel, totalSkills } = useSkillCalculation();
    const skillName = 'Strength';
    expect(setTotalSkillLevel(skillName, -5)).toBe(true);
    expect(totalSkills.value[skillName] || 0).toBe(0);
    expect(setTotalSkillLevel(skillName, 100)).toBe(true);
    expect(totalSkills.value[skillName]).toBe(MAX_SKILL_LEVEL);
    expect(setTotalSkillLevel(skillName, NaN)).toBe(false);
    expect(totalSkills.value[skillName]).toBe(MAX_SKILL_LEVEL);
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Invalid totalLevel "NaN" for skill "Strength"')
    );
    const previousValue = totalSkills.value[skillName];
    expect(setTotalSkillLevel(skillName, Infinity)).toBe(false);
    expect(totalSkills.value[skillName]).toBe(previousValue);
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Invalid totalLevel "Infinity" for skill "Strength"')
    );
  });
  it('preserves decimal totalLevel', () => {
    const { setTotalSkillLevel, totalSkills } = useSkillCalculation();
    const skillName = 'Strength';
    expect(setTotalSkillLevel(skillName, 10.7)).toBe(true);
    expect(totalSkills.value[skillName]).toBe(10.7);
  });
  it('limits totalLevel precision to two decimals', () => {
    const { setTotalSkillLevel, totalSkills } = useSkillCalculation();
    const skillName = 'Strength';
    expect(setTotalSkillLevel(skillName, 10.789)).toBe(true);
    expect(totalSkills.value[skillName]).toBe(10.79);
  });
  it('supports fractional quest rewards when setting target skill level', () => {
    const metadataStore = useMetadataStore();
    const tarkovStore = useTarkovStore();
    metadataStore.tasks = [
      {
        id: 'task-perception-bonus',
        name: 'Task Perception Bonus',
        objectives: [],
        finishRewards: {
          skillLevelReward: [{ name: 'Perception', level: 1.5 }],
        },
      },
    ] as Task[];
    tarkovStore.setTaskComplete('task-perception-bonus');
    const { getSkillOffset, setTotalSkillLevel, totalSkills } = useSkillCalculation();
    expect(setTotalSkillLevel('Perception', 16)).toBe(true);
    expect(totalSkills.value.Perception).toBe(16);
    expect(getSkillOffset('Perception')).toBe(14.5);
  });
  it('collects skills required by task objectives', () => {
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [
      {
        id: 'task-vitality',
        name: 'Shootout Picnic',
        objectives: [
          {
            id: 'objective-vitality',
            type: 'skill',
            skillLevel: {
              id: 'req-vitality',
              name: 'Vitality',
              level: 5,
              skill: {
                id: 'Vitality',
                name: 'Vitality',
                imageLink: 'https://example.com/vitality.webp',
              },
            },
          },
          { id: 'objective-item', type: 'giveItem', items: [{ id: 'item-1', name: 'Salewa' }] },
        ],
      },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    const vitality = allGameSkills.value.find((skill) => skill.key === 'Vitality');
    expect(vitality).toMatchObject({
      id: 'Vitality',
      imageLink: 'https://example.com/vitality.webp',
      name: 'Vitality',
      requiredByTasks: ['Shootout Picnic'],
      requiredLevels: [5],
    });
    expect(allGameSkills.value.some((skill) => skill.key === 'Salewa')).toBe(false);
  });
  it('merges required levels for a skill demanded by several tasks', () => {
    const metadataStore = useMetadataStore();
    const objective = (id: string, level: number) => ({
      id,
      type: 'skill',
      skillLevel: {
        id: `req-${id}`,
        name: 'Endurance',
        level,
        skill: { id: 'Endurance', name: 'Endurance' },
      },
    });
    metadataStore.tasks = [
      { id: 'task-a', name: 'Task A', objectives: [objective('a', 6)] },
      { id: 'task-b', name: 'Task B', objectives: [objective('b', 2)] },
      { id: 'task-c', name: 'Task C', objectives: [objective('c', 6)] },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    const endurance = allGameSkills.value.find((skill) => skill.key === 'Endurance');
    expect(endurance?.requiredByTasks).toEqual(['Task A', 'Task B', 'Task C']);
    expect(endurance?.requiredLevels).toEqual([2, 6]);
  });
  it('ignores tasks with no name when collecting objective skills', () => {
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [
      {
        id: 'task-unnamed',
        objectives: [
          {
            id: 'objective-vitality',
            type: 'skill',
            skillLevel: { id: 'req', name: 'Vitality', level: 5 },
          },
        ],
      },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value).toEqual([]);
  });
  it('backfills missing skill id and image link from later objectives', () => {
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [
      {
        id: 'task-vitality',
        name: 'Vitality Task',
        objectives: [
          {
            id: 'objective-vitality-no-meta',
            type: 'skill',
            skillLevel: {
              id: 'req-1',
              name: 'Vitality',
              level: 3,
            },
          },
          {
            id: 'objective-vitality-with-meta',
            type: 'skill',
            skillLevel: {
              id: 'req-2',
              name: 'Vitality',
              level: 5,
              skill: {
                id: 'Vitality',
                name: 'Vitality',
                imageLink: 'https://example.com/vitality.webp',
              },
            },
          },
        ],
      },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    const vitality = allGameSkills.value.find((skill) => skill.key === 'Vitality');
    expect(vitality).toMatchObject({
      id: 'Vitality',
      imageLink: 'https://example.com/vitality.webp',
      name: 'Vitality',
      requiredByTasks: ['Vitality Task', 'Vitality Task'],
      requiredLevels: [3, 5],
    });
  });
  it('deduplicates repeated required levels for the same skill', () => {
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [
      {
        id: 'task-a',
        name: 'Task A',
        objectives: [
          {
            id: 'objective-1',
            type: 'skill',
            skillLevel: { id: 'req-1', name: 'Strength', level: 5, skill: { id: 'Strength' } },
          },
        ],
      },
      {
        id: 'task-b',
        name: 'Task B',
        objectives: [
          {
            id: 'objective-2',
            type: 'skill',
            skillLevel: { id: 'req-2', name: 'Strength', level: 5, skill: { id: 'Strength' } },
          },
        ],
      },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    const strength = allGameSkills.value.find((skill) => skill.key === 'Strength');
    expect(strength?.requiredLevels).toEqual([5]);
  });
});
describe('useSkillCalculation characterization', () => {
  const skillObjective = (
    id: string,
    name: string,
    level: number,
    skill?: { id?: string; imageLink?: string }
  ) => ({
    id,
    type: 'skill',
    skillLevel: { id: `req-${id}`, name, level, ...(skill ? { skill: { name, ...skill } } : {}) },
  });
  const rewardTask = (id: string, name: string | undefined, rewards: unknown[]) => ({
    id,
    name,
    objectives: [],
    finishRewards: { skillLevelReward: rewards },
  });
  beforeEach(() => {
    setActivePinia(createPinia());
    useMetadataStore().tasks = [];
    vi.clearAllMocks();
  });
  it('collects reward-only skills and skips unnamed rewards and unnamed tasks', () => {
    useMetadataStore().tasks = [
      rewardTask('task-a', 'Task A', [
        { name: 'Charisma', level: 1, skill: { id: 'Charisma', name: 'Charisma', imageLink: 'c' } },
        { name: '', level: 1, skill: { id: 'Ghost', name: 'Ghost' } },
        { name: 'Attention', level: 0.5 },
      ]),
      rewardTask('task-b', 'Task B', [{ name: 'Charisma', level: 2 }]),
      rewardTask('task-c', undefined, [{ name: 'Immunity', level: 2 }]),
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value).toStrictEqual([
      {
        key: 'Attention',
        id: undefined,
        name: 'Attention',
        requiredByTasks: [],
        requiredLevels: [],
        rewardedByTasks: ['Task A'],
        imageLink: undefined,
      },
      {
        key: 'Charisma',
        id: 'Charisma',
        name: 'Charisma',
        requiredByTasks: [],
        requiredLevels: [],
        rewardedByTasks: ['Task A', 'Task B'],
        imageLink: 'c',
      },
    ]);
  });
  it('merges rewards into objective skills and only backfills missing metadata', () => {
    useMetadataStore().tasks = [
      {
        ...rewardTask('task-a', 'Task A', [
          {
            name: 'Vitality',
            level: 1,
            skill: { id: 'Vitality', name: 'Vitality', imageLink: 'a' },
          },
        ]),
        objectives: [skillObjective('a', 'Vitality', 3)],
      },
      {
        ...rewardTask('task-b', 'Task B', [
          { name: 'Sila', level: 1, skill: { id: 'Vitality', name: 'Sila', imageLink: 'b' } },
          { name: 'Vitality', level: 1, skill: { id: 'Vitality', name: 'Vitality' } },
        ]),
        objectives: [skillObjective('b', 'Vitality', 4, { id: 'Vitality', imageLink: 'b' })],
      },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value).toStrictEqual([
      {
        key: 'Vitality',
        id: 'Vitality',
        name: 'Vitality',
        requiredByTasks: ['Task A', 'Task B'],
        requiredLevels: [3, 4],
        rewardedByTasks: ['Task A', 'Task B', 'Task B'],
        imageLink: 'a',
      },
    ]);
  });
  it('keeps the first reward name and image when a later reward shares the key', () => {
    useMetadataStore().tasks = [
      rewardTask('task-a', 'Task A', [
        { name: 'Sila', level: 1, skill: { id: 'Strength', name: 'Sila', imageLink: 'a' } },
        { name: 'Strength', level: 1, skill: { id: 'Strength', name: 'Strength', imageLink: 'b' } },
      ]),
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value).toStrictEqual([
      {
        key: 'Strength',
        id: 'Strength',
        name: 'Sila',
        requiredByTasks: [],
        requiredLevels: [],
        rewardedByTasks: ['Task A', 'Task A'],
        imageLink: 'a',
      },
    ]);
  });
  it('tolerates tasks without objectives or skill rewards', () => {
    useMetadataStore().tasks = [
      { id: 'task-a', name: 'Task A' },
      { id: 'task-b', name: 'Task B', finishRewards: {} },
      { id: 'task-c', name: 'Task C', finishRewards: { skillLevelReward: [{ name: 'Search' }] } },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value.map((skill) => skill.key)).toEqual(['Search']);
  });
  it('sorts quest-required skills first, then by name, in priority mode', () => {
    useMetadataStore().tasks = [
      rewardTask('task-a', 'Task A', [{ name: 'Alpha', level: 1 }]),
      { id: 'task-b', name: 'Task B', objectives: [skillObjective('z', 'Zeta', 1)] },
      { id: 'task-c', name: 'Task C', objectives: [skillObjective('b', 'Beta', 0)] },
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    expect(allGameSkills.value.map((skill) => skill.key)).toEqual(['Beta', 'Zeta', 'Alpha']);
    expect(allGameSkills.value.find((skill) => skill.key === 'Beta')?.requiredLevels).toEqual([]);
  });
  it('uses the in-game skill order in in-game sort mode', () => {
    usePreferencesStore().setSkillSortMode('ingame');
    useMetadataStore().tasks = [
      rewardTask('task-a', 'Task A', [{ name: 'Charisma', level: 1 }]),
      { id: 'task-b', name: 'Task B', objectives: [skillObjective('s', 'Strength', 1)] },
      rewardTask('task-c', 'Task C', [{ name: 'Endurance', level: 1 }]),
    ] as Task[];
    const { allGameSkills } = useSkillCalculation();
    const keys = allGameSkills.value.map((skill) => skill.key);
    expect(keys).toEqual(sortSkillsByGameOrder([...allGameSkills.value]).map((s) => s.key));
    expect(keys).toEqual(['Endurance', 'Strength', 'Charisma']);
  });
  describe('migrateLegacySkillOffsets', () => {
    const aliasTasks = () =>
      [
        {
          id: 'task-a',
          name: 'Task A',
          objectives: [skillObjective('a', 'Sila', 1, { id: 'Strength' })],
        },
      ] as Task[];
    const setOffsets = (offsets: Record<string, number>) => {
      const tarkovStore = useTarkovStore();
      Object.entries(offsets).forEach(([key, value]) => tarkovStore.setSkillOffset(key, value));
      return tarkovStore;
    };
    const recordStoreWrites = (tarkovStore: ReturnType<typeof useTarkovStore>) => {
      const writes: string[] = [];
      const reset = tarkovStore.resetSkillOffset.bind(tarkovStore);
      const set = tarkovStore.setSkillOffset.bind(tarkovStore);
      vi.spyOn(tarkovStore, 'resetSkillOffset').mockImplementation((key) => {
        writes.push(`reset:${key}`);
        reset(key);
      });
      vi.spyOn(tarkovStore, 'setSkillOffset').mockImplementation((key, value) => {
        writes.push(`set:${key}=${value}`);
        set(key, value);
      });
      return writes;
    };
    beforeEach(() => {
      useMetadataStore().tasks = aliasTasks();
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });
    it('does nothing without stored offsets', () => {
      const writes = recordStoreWrites(useTarkovStore());
      expect(useSkillCalculation().migrateLegacySkillOffsets()).toBe(false);
      expect(writes).toEqual([]);
    });
    it('does nothing when every stored offset already uses its canonical key', () => {
      const tarkovStore = setOffsets({ Strength: 2, Endurance: 1 });
      const writes = recordStoreWrites(tarkovStore);
      expect(useSkillCalculation().migrateLegacySkillOffsets()).toBe(false);
      expect(writes).toEqual([]);
      expect(tarkovStore.getAllSkillOffsets()).toEqual({ Strength: 2, Endurance: 1 });
    });
    it('clears every stored key, then writes the collapsed offsets', () => {
      const tarkovStore = setOffsets({ Sila: 5, Endurance: 1 });
      const writes = recordStoreWrites(tarkovStore);
      expect(useSkillCalculation().migrateLegacySkillOffsets()).toBe(true);
      expect(writes).toEqual([
        'reset:Sila',
        'reset:Endurance',
        'set:Strength=5',
        'set:Endurance=1',
      ]);
      expect(Object.entries(tarkovStore.getAllSkillOffsets())).toEqual([
        ['Strength', 5],
        ['Endurance', 1],
      ]);
    });
    it('keeps a canonical offset and drops its legacy alias', () => {
      const tarkovStore = setOffsets({ Sila: 9, Strength: 2 });
      expect(useSkillCalculation().migrateLegacySkillOffsets()).toBe(true);
      expect(tarkovStore.getAllSkillOffsets()).toEqual({ Strength: 2 });
    });
    it('restores the original offsets when a write fails, then allows a later retry', () => {
      const tarkovStore = setOffsets({ Sila: 5, Endurance: 1 });
      const writes = recordStoreWrites(tarkovStore);
      const failure = new Error('write failed');
      vi.mocked(tarkovStore.setSkillOffset).mockImplementationOnce(() => {
        throw failure;
      });
      const { migrateLegacySkillOffsets } = useSkillCalculation();
      expect(migrateLegacySkillOffsets()).toBe(false);
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        '[useSkillCalculation] Skill offset migration failed, restoring:',
        failure
      );
      expect(writes).toEqual(['reset:Sila', 'reset:Endurance', 'set:Sila=5', 'set:Endurance=1']);
      expect(tarkovStore.getAllSkillOffsets()).toEqual({ Sila: 5, Endurance: 1 });
      expect(migrateLegacySkillOffsets()).toBe(true);
      expect(tarkovStore.getAllSkillOffsets()).toEqual({ Strength: 5, Endurance: 1 });
    });
    it('logs a failed rollback and reports no migration', () => {
      const tarkovStore = setOffsets({ Sila: 5 });
      const failure = new Error('write failed');
      vi.spyOn(tarkovStore, 'setSkillOffset').mockImplementation(() => {
        throw failure;
      });
      expect(useSkillCalculation().migrateLegacySkillOffsets()).toBe(false);
      expect(vi.mocked(logger.error).mock.calls).toEqual([
        ['[useSkillCalculation] Skill offset migration failed, restoring:', failure],
        ['[useSkillCalculation] Rollback also failed:', failure],
      ]);
    });
    it('ignores a nested migration started by its own store writes', () => {
      const tarkovStore = setOffsets({ Sila: 5 });
      const { migrateLegacySkillOffsets } = useSkillCalculation();
      const nested: boolean[] = [];
      const set = tarkovStore.setSkillOffset.bind(tarkovStore);
      vi.spyOn(tarkovStore, 'setSkillOffset').mockImplementation((key, value) => {
        nested.push(migrateLegacySkillOffsets());
        set(key, value);
      });
      expect(migrateLegacySkillOffsets()).toBe(true);
      expect(nested).toEqual([false]);
      expect(tarkovStore.getAllSkillOffsets()).toEqual({ Strength: 5 });
    });
  });
});
