import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  describeBlockedHideoutTiers,
  previewBlockedHideoutTiers,
} from '@/stores/tarkov/hideoutPrereqs';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import type { GameEdition, HideoutStation, Task, Trader } from '@/types/tarkov';
describe('useTarkovStore hideout skill prerequisites', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const metadataStore = useMetadataStore();
    metadataStore.tasks = [
      {
        id: 'task-strength-alias',
        objectives: [],
        finishRewards: {
          skillLevelReward: [
            {
              name: 'Starke',
              level: 0,
              skill: { id: 'Strength', name: 'Starke' },
            },
          ],
        },
      },
    ] as Task[];
    metadataStore.hideoutStations = [
      {
        id: 'station-gym',
        name: 'Gym',
        normalizedName: 'gym',
        levels: [
          {
            id: 'module-gym-1',
            level: 1,
            constructionTime: 0,
            itemRequirements: [],
            stationLevelRequirements: [],
            skillRequirements: [{ id: 'req-strength-10', name: 'Strength', level: 10 }],
            traderRequirements: [],
            crafts: [],
          },
        ],
      },
    ] as HideoutStation[];
    metadataStore.editions = [
      {
        id: 'edition-standard',
        value: 1,
        title: 'Standard',
        defaultStashLevel: 0,
        defaultCultistCircleLevel: 0,
        traderRepBonus: {},
      },
    ] as GameEdition[];
  });
  describe('edition starting reputation', () => {
    const setupReputationGate = () => {
      const metadata = useMetadataStore();
      const level = metadata.hideoutStations[0]!.levels[0]!;
      level.skillRequirements = [];
      level.traderRequirements = [
        {
          id: 'rep-req',
          trader: { id: 'prapor-id' },
          requirementType: 'reputation',
          compareMethod: '>=',
          value: 0.2,
        },
      ] as typeof level.traderRequirements;
      metadata.traders = [
        { id: 'prapor-id', name: 'Prapor', normalizedName: 'prapor' },
      ] as Trader[];
      metadata.tasksCoreGameMode = 'pvp';
      metadata.tasksRewardsGameMode = 'pvp';
      metadata.editions = [
        ...metadata.editions,
        { ...metadata.editions[0]!, id: 'both', value: 6, traderRepBonus: { prapor: 0.2 } },
      ];
      return { level, metadata, store: useTarkovStore() };
    };
    it('applies to displayed standing and hideout requirements for the owned edition', () => {
      const { level, store } = setupReputationGate();
      const draft = { moduleIds: [level.id], questIds: [] };
      store.setGameEdition(1);
      expect(store.getTraderReputation('prapor-id')).toBe(0);
      expect(previewBlockedHideoutTiers(store, draft)).toEqual([level.id]);
      store.setGameEdition(6);
      expect(store.getTraderReputation('prapor-id')).toBe(0.2);
      expect(previewBlockedHideoutTiers(store, draft)).toEqual([]);
    });
    it('reports the bonus only while it is counted in the displayed reputation', () => {
      const { metadata, store } = setupReputationGate();
      store.setGameEdition(1);
      expect(store.getTraderEditionBonus('prapor-id')).toBe(0);
      store.setGameEdition(6);
      expect(store.getTraderEditionBonus('prapor-id')).toBe(0.2);
      metadata.tasksRewardsGameMode = null;
      expect(store.getTraderEditionBonus('prapor-id')).toBe(0);
      metadata.tasksRewardsGameMode = 'pvp';
      store.correctTraderReputation('prapor-id', 0.9);
      expect(store.getTraderEditionBonus('prapor-id')).toBe(0);
      expect(store.getTraderReputation('prapor-id')).toBe(0.9);
    });
    const requireLoyalty = ({ level, metadata }: ReturnType<typeof setupReputationGate>) => {
      level.traderRequirements = [
        { id: 'll-req', trader: { id: 'prapor-id' }, compareMethod: '>=', value: 2 },
      ] as typeof level.traderRequirements;
      metadata.traders[0]!.levels = [
        { id: 'll1', level: 1, requiredPlayerLevel: 1, requiredReputation: 0, requiredCommerce: 0 },
        {
          id: 'll2',
          level: 2,
          requiredPlayerLevel: 1,
          requiredReputation: 0.2,
          requiredCommerce: 0,
        },
      ];
    };
    it.each([
      ['reputation', 'empty'],
      ['reputation', 'missing the owned edition'],
      ['automatic loyalty', 'empty'],
      ['automatic loyalty', 'missing the owned edition'],
    ])('keeps an upgrade gated by %s while the edition catalog is %s', (gate, catalogState) => {
      const setup = setupReputationGate();
      const { level, metadata, store } = setup;
      if (gate === 'automatic loyalty') requireLoyalty(setup);
      store.setGameEdition(6);
      store.setHideoutModuleComplete(level.id);
      expect(store.enforceHideoutPrereqsNow()).toBe(0);
      const loaded = metadata.editions;
      metadata.editions = catalogState === 'empty' ? [] : loaded.filter(({ value }) => value !== 6);
      expect(store.enforceHideoutPrereqsNow()).toBe(0);
      expect(store.isHideoutModuleComplete(level.id)).toBe(true);
      metadata.editions = loaded;
      store.setGameEdition(1);
      store.enforceHideoutPrereqsNow();
      expect(store.isHideoutModuleComplete(level.id)).toBe(false);
    });
    it('still revokes an unmet manual loyalty choice while the edition catalog is empty', () => {
      const setup = setupReputationGate();
      const { level, metadata, store } = setup;
      requireLoyalty(setup);
      store.setGameEdition(6);
      store.setHideoutModuleComplete(level.id);
      metadata.editions = [];
      store.setTraderLevel('prapor-id', 1);
      store.enforceHideoutPrereqsNow();
      expect(store.isHideoutModuleComplete(level.id)).toBe(false);
    });
  });
  it('previews blocked tiers and planned quest rewards without changing saved progress', () => {
    const metadata = useMetadataStore();
    const quest = metadata.tasks[0]!;
    const level = metadata.hideoutStations[0]!.levels[0]!;
    quest.finishRewards!.skillLevelReward![0]!.level = 10;
    const store = useTarkovStore();
    const draft = { moduleIds: [level.id], questIds: [] };
    expect(previewBlockedHideoutTiers(store, draft)).toEqual([level.id]);
    expect(previewBlockedHideoutTiers(store, { ...draft, questIds: [quest.id] })).toEqual([]);
    expect(store.isTaskComplete(quest.id)).toBe(false);
    expect(store.isHideoutModuleComplete(level.id)).toBe(false);
    store.setTaskComplete(quest.id);
    store.setHideoutModuleComplete(level.id);
    expect(store.enforceHideoutPrereqsNow()).toBe(0);
    expect(store.isHideoutModuleComplete(level.id)).toBe(true);
  });
  it.each([
    ['<', 3, true],
    ['<', 2, true],
    ['>', 2, false],
    ['>', 1, true],
    ['<=', 2, true],
    ['>=', 3, false],
    ['=', 2, true],
    ['==', 3, false],
    ['!=', 2, true],
  ] as const)(
    'retains completed loyalty %s %s when a reached level satisfies it',
    (compareMethod, value, met) => {
      const metadata = useMetadataStore();
      const level = metadata.hideoutStations[0]!.levels[0]!;
      level.skillRequirements = [];
      level.traderRequirements = [
        { id: 'trader-req', trader: { id: 'prapor' }, compareMethod, value },
      ] as typeof level.traderRequirements;
      const store = useTarkovStore();
      store.setTraderLevel('prapor', 2);
      store.setHideoutModuleComplete(level.id);
      expect(store.enforceHideoutPrereqsNow()).toBe(met ? 0 : 1);
      expect(store.isHideoutModuleComplete(level.id)).toBe(met);
    }
  );
  it.each(['<', '<=', '=', '==', '!='] as const)(
    'preserves built modules and parts when loyalty increases past %s',
    (compareMethod) => {
      const level = useMetadataStore().hideoutStations[0]!.levels[0]!;
      level.skillRequirements = [];
      level.itemRequirements = [{ id: 'part-1' }] as typeof level.itemRequirements;
      level.traderRequirements = [
        {
          id: 'trader-req',
          trader: { id: 'prapor' },
          compareMethod,
          value: compareMethod === '!=' || compareMethod === '<' ? 3 : 2,
        },
      ] as typeof level.traderRequirements;
      const store = useTarkovStore();
      store.setTraderLevel('prapor', 2);
      store.setHideoutModuleComplete(level.id);
      store.setHideoutPartComplete('part-1');
      store.setTraderLevel('prapor', 3);
      expect(store.isHideoutModuleComplete(level.id)).toBe(true);
      expect(store.isHideoutPartComplete('part-1')).toBe(true);
    }
  );
  it('still revokes modules and parts after a lower-bound loyalty downgrade', () => {
    const level = useMetadataStore().hideoutStations[0]!.levels[0]!;
    level.skillRequirements = [];
    level.itemRequirements = [{ id: 'part-1' }] as typeof level.itemRequirements;
    level.traderRequirements = [
      { id: 'trader-req', trader: { id: 'prapor' }, compareMethod: '>=', value: 3 },
    ] as typeof level.traderRequirements;
    const store = useTarkovStore();
    store.setTraderLevel('prapor', 3);
    store.setHideoutModuleComplete(level.id);
    store.setHideoutPartComplete('part-1');
    expect(store.previewTraderLevel('prapor', 3)).toBe(0);
    expect(store.previewTraderLevel('prapor', 2)).toBe(1);
    expect(store.isHideoutModuleComplete(level.id)).toBe(true);
    expect(store.isHideoutPartComplete('part-1')).toBe(true);
    store.setTraderLevel('prapor', 2);
    expect(store.isHideoutModuleComplete(level.id)).toBe(false);
    expect(store.isHideoutPartComplete('part-1')).toBe(false);
  });
  it('preserves existing out-of-range loyalty values that satisfy the requirement', () => {
    const level = useMetadataStore().hideoutStations[0]!.levels[0]!;
    level.skillRequirements = [];
    level.traderRequirements = [
      { id: 'trader-req', trader: { id: 'prapor' }, compareMethod: '>=', value: 5 },
    ] as typeof level.traderRequirements;
    const store = useTarkovStore();
    store.setTraderLevel('prapor', 5);
    store.setHideoutModuleComplete(level.id);
    expect(store.enforceHideoutPrereqsNow()).toBe(0);
    expect(store.isHideoutModuleComplete(level.id)).toBe(true);
  });
  it('preserves completed modules when trader gating is disabled', () => {
    const level = useMetadataStore().hideoutStations[0]!.levels[0]!;
    level.skillRequirements = [];
    level.traderRequirements = [
      { id: 'trader-req', trader: { id: 'prapor' }, compareMethod: '>', value: 4 },
    ] as typeof level.traderRequirements;
    usePreferencesStore().setHideoutRequireTraderLoyalty(false);
    const store = useTarkovStore();
    store.setHideoutModuleComplete(level.id);
    expect(store.enforceHideoutPrereqsNow()).toBe(0);
    expect(store.isHideoutModuleComplete(level.id)).toBe(true);
  });
  describe('effective Mechanic standing for Weapon Rack', () => {
    const mechanic = {
      id: 'mechanic',
      name: 'Mechanic',
      normalizedName: 'mechanic',
      levels: [
        { level: 2, requiredPlayerLevel: 20, requiredReputation: 0.15, requiredCommerce: 0 },
      ],
    } as Trader;
    const weaponRackId = 'weapon-rack-1';
    const questId = 'mechanic-quest';
    beforeEach(() => {
      const metadata = useMetadataStore();
      metadata.traders = [mechanic];
      metadata.tasksCoreGameMode = 'pvp';
      metadata.tasksRewardsGameMode = 'pvp';
      metadata.tasks = [
        { id: questId, finishRewards: { traderStanding: [{ trader: mechanic, standing: 0.2 }] } },
      ] as Task[];
      const station = metadata.hideoutStations[0]!;
      station.name = 'Weapon Rack';
      Object.assign(station.levels[0]!, {
        id: weaponRackId,
        skillRequirements: [],
        traderRequirements: [{ id: 'll2', trader: mechanic, value: 2 }],
      });
      useTarkovStore().pvp.level = 20;
    });
    it('counts earned LL2 without requiring a saved loyalty override', () => {
      const store = useTarkovStore();
      const plan = { moduleIds: [weaponRackId], questIds: [] };
      expect(store.getTraderLevel('mechanic')).toBe(1);
      expect(previewBlockedHideoutTiers(store, plan)).toEqual([weaponRackId]);
      expect(previewBlockedHideoutTiers(store, { ...plan, questIds: [questId] })).toEqual([]);
      store.setTaskComplete(questId);
      expect(store.getTraderLevel('mechanic')).toBe(2);
      expect(store.pvp.traders.mechanic).toBeUndefined();
      store.setHideoutModuleComplete(weaponRackId);
      expect(store.enforceHideoutPrereqsNow()).toBe(0);
      expect(store.isHideoutModuleComplete(weaponRackId)).toBe(true);
      expect(store.previewTraderLevel('mechanic', 1)).toBe(1);
    });
    it('never removes an upgrade using fallback standing while rewards are unloaded or from another mode', () => {
      const metadata = useMetadataStore();
      const store = useTarkovStore();
      store.setTaskComplete(questId);
      store.setHideoutModuleComplete(weaponRackId);
      for (const mode of [null, 'pve'] as const) {
        metadata.tasksRewardsGameMode = mode;
        expect(store.getTraderLevel('mechanic')).toBe(1);
        expect(store.enforceHideoutPrereqsNow()).toBe(0);
        expect(store.isHideoutModuleComplete(weaponRackId)).toBe(true);
      }
      metadata.tasksRewardsGameMode = 'pvp';
      expect(store.getTraderLevel('mechanic')).toBe(2);
      expect(store.enforceHideoutPrereqsNow()).toBe(0);
    });
    it('uses effective reputation, not the numeric loyalty tier, for reputation gates', () => {
      const store = useTarkovStore();
      const level = useMetadataStore().hideoutStations[0]!.levels[0]!;
      level.traderRequirements = [
        { id: 'rep', trader: mechanic, value: 0.15, requirementType: 'reputation' },
      ];
      const plan = { moduleIds: [weaponRackId], questIds: [] };
      expect(describeBlockedHideoutTiers(store, plan)[0]?.missingTraders).toEqual([
        expect.objectContaining({ requirementType: 'reputation', currentLevel: 0 }),
      ]);
      expect(previewBlockedHideoutTiers(store, { ...plan, questIds: [questId] })).toEqual([]);
    });
  });
  it('deduplicates localized and canonical offsets during hideout skill checks', () => {
    const tarkovStore = useTarkovStore();
    tarkovStore.setHideoutModuleComplete('module-gym-1');
    tarkovStore.setSkillOffset('Strength', 6);
    tarkovStore.setSkillOffset('Starke', 12);
    const removedCount = tarkovStore.enforceHideoutPrereqsNow();
    expect(removedCount).toBe(1);
    expect(tarkovStore.isHideoutModuleComplete('module-gym-1')).toBe(false);
  });
  it('describes exact unmet station, trader, and skill blockers and honors planned trader levels', () => {
    const metadata = useMetadataStore();
    metadata.traders = [{ id: 'mechanic', name: 'Mechanic' } as (typeof metadata.traders)[number]];
    metadata.hideoutStations.push({
      id: 'station-security',
      name: 'Security',
      normalizedName: 'security',
      levels: [
        {
          id: 'module-security-1',
          level: 1,
          constructionTime: 0,
          itemRequirements: [],
          stationLevelRequirements: [],
          skillRequirements: [],
          traderRequirements: [],
          crafts: [],
        },
      ],
    } as HideoutStation);
    const gymLevel = metadata.hideoutStations[0]!.levels[0]!;
    gymLevel.stationLevelRequirements = [
      { id: 'req-sec', station: { id: 'station-security', name: 'Security' }, level: 1 },
    ];
    gymLevel.traderRequirements = [
      {
        id: 'req-mech',
        trader: { id: 'mechanic', name: 'Mechanic' },
        compareMethod: '>=',
        value: 2,
      },
    ] as typeof gymLevel.traderRequirements;
    const store = useTarkovStore();
    const details = describeBlockedHideoutTiers(store, {
      moduleIds: [gymLevel.id],
      questIds: [],
    });
    expect(details).toEqual([
      {
        moduleId: 'module-gym-1',
        stationId: 'station-gym',
        stationName: 'Gym',
        level: 1,
        missingStations: [
          {
            stationId: 'station-security',
            stationName: 'Security',
            requiredLevel: 1,
            currentLevel: 0,
          },
        ],
        missingTraders: [
          {
            traderId: 'mechanic',
            traderName: 'Mechanic',
            requiredLevel: 2,
            currentLevel: 1,
          },
        ],
        missingSkills: [
          {
            skillName: 'Strength',
            requiredLevel: 10,
            currentLevel: 0,
          },
        ],
      },
    ]);
    const afterTraders = describeBlockedHideoutTiers(store, {
      moduleIds: ['module-security-1', gymLevel.id],
      questIds: [],
      traderLevels: { mechanic: 2 },
    });
    expect(afterTraders[0]?.missingStations).toEqual([]);
    expect(afterTraders[0]?.missingTraders).toEqual([]);
    expect(afterTraders[0]?.missingSkills).toHaveLength(1);
  });
});
