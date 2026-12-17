import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describeBlockedHideoutTiers,
  enforceHideoutPrereqs,
  previewBlockedHideoutTiers,
} from '@/stores/tarkov/hideoutPrereqs';
import { useMetadataStore } from '@/stores/useMetadata';
import { logger } from '@/utils/logger';
import { createDefaultOwnedProgressData } from '@/utils/progressSanitizers';
import type { UserProgressData } from '@/stores/progressState';
import type { GameEdition, HideoutLevel, HideoutStation, Task } from '@/types/tarkov';
type PrereqStore = Parameters<typeof previewBlockedHideoutTiers>[0];
const tier = (
  id: string,
  level: number,
  requirements: Partial<HideoutLevel> = {}
): HideoutLevel => ({
  id,
  level,
  constructionTime: 0,
  itemRequirements: [],
  stationLevelRequirements: [],
  skillRequirements: [],
  traderRequirements: [],
  crafts: [],
  ...requirements,
});
const station = (id: string, levels: HideoutLevel[]): HideoutStation => ({
  id,
  name: id,
  normalizedName: id,
  levels,
});
const needsStation = (stationId: string, level: number) => ({
  stationLevelRequirements: [
    { id: `req-${stationId}`, station: { id: stationId, name: stationId }, level },
  ],
});
const needsStrength = (level: number) => ({
  skillRequirements: [{ id: `req-strength-${level}`, name: 'Strength', level }],
});
const needsPrapor = (value: number) =>
  ({
    traderRequirements: [
      { id: 'req-prapor', trader: { id: 'prapor', name: 'Prapor' }, compareMethod: '>=', value },
    ],
  }) as Partial<HideoutLevel>;
const strengthQuest = (id: string, level: number): Task =>
  ({
    id,
    objectives: [],
    finishRewards: {
      skillLevelReward: [{ name: 'Strength', level, skill: { id: 'Strength', name: 'Strength' } }],
    },
  }) as Task;
const progressStore = (data: Partial<UserProgressData> = {}, gameEdition = 1): PrereqStore => {
  const state = {
    currentGameMode: 'pvp' as const,
    gameEdition,
    tarkovUid: null,
    pvp: { ...createDefaultOwnedProgressData(), ...data },
    pve: createDefaultOwnedProgressData(),
    seasonal: createDefaultOwnedProgressData(),
  };
  const $patch = vi.fn((mutator: unknown) => {
    if (typeof mutator === 'function') mutator(state);
  });
  return { ...state, $state: state, $patch };
};
const plan = (moduleIds: string[]) => ({ moduleIds, questIds: [] });
const setMetadata = ({
  stations,
  tasks = [],
  editions = [],
}: {
  stations: HideoutStation[];
  tasks?: Task[];
  editions?: Array<Partial<GameEdition>>;
}) => {
  const metadata = useMetadataStore();
  metadata.hideoutStations = stations;
  metadata.tasks = tasks;
  metadata.editions = editions as GameEdition[];
};
beforeEach(() => {
  setActivePinia(createPinia());
});
describe('hideout prerequisite tier validation', () => {
  it('repeats station checks until tiers that depend on later stations settle', () => {
    setMetadata({
      stations: [
        station('station-a', [tier('a-1', 1, needsStation('station-b', 1))]),
        station('station-b', [tier('b-1', 1)]),
      ],
    });
    const store = progressStore();
    expect(previewBlockedHideoutTiers(store, plan(['a-1', 'b-1']))).toEqual([]);
    expect(previewBlockedHideoutTiers(store, plan(['a-1']))).toEqual(['a-1']);
  });
  it('blocks every completed tier above the first missing or unmet tier', () => {
    setMetadata({
      stations: [
        station('workbench', [tier('w-1', 1), tier('w-2', 2), tier('w-3', 3)]),
        station('gym', [tier('g-1', 1, needsStrength(5)), tier('g-2', 2)]),
      ],
    });
    const store = progressStore();
    expect(previewBlockedHideoutTiers(store, plan(['w-3', 'w-1', 'g-1', 'g-2']))).toEqual([
      'w-3',
      'g-1',
      'g-2',
    ]);
    expect(describeBlockedHideoutTiers(store, plan(['g-2']))).toEqual([
      {
        moduleId: 'g-2',
        stationId: 'gym',
        stationName: 'gym',
        level: 2,
        missingStations: [],
        missingTraders: [],
        missingSkills: [],
      },
    ]);
  });
  it('walks tiers in level order regardless of catalog order', () => {
    setMetadata({
      stations: [station('empty', []), station('workbench', [tier('w-2', 2), tier('w-1', 1)])],
    });
    const store = progressStore();
    expect(previewBlockedHideoutTiers(store, plan(['w-2']))).toEqual(['w-2']);
    expect(previewBlockedHideoutTiers(store, plan(['w-2', 'w-1']))).toEqual([]);
  });
  it('keeps completed tiers within the edition default level regardless of requirements', () => {
    const stash = station('stash', [
      tier('stash-1', 1, needsPrapor(4)),
      tier('stash-2', 2, needsPrapor(4)),
      tier('stash-3', 3),
      tier('stash-4', 4, needsPrapor(4)),
    ]);
    const cultist = station('cultist-circle', [tier('cultist-1', 1, needsPrapor(4))]);
    const lab = station('lab', [tier('lab-1', 1, needsStation('stash', 2))]);
    setMetadata({
      stations: [stash, cultist, lab],
      editions: [
        { value: 1, defaultStashLevel: 2, defaultCultistCircleLevel: 0 },
        { value: 2, defaultStashLevel: 99, defaultCultistCircleLevel: 1 },
      ],
    });
    const allTiers = ['stash-1', 'stash-2', 'stash-3', 'stash-4', 'cultist-1', 'lab-1'];
    expect(previewBlockedHideoutTiers(progressStore({}, 1), plan(allTiers))).toEqual([
      'stash-4',
      'cultist-1',
    ]);
    expect(previewBlockedHideoutTiers(progressStore({}, 2), plan(allTiers))).toEqual([]);
    expect(previewBlockedHideoutTiers(progressStore({}, 3), plan(allTiers))).toEqual([
      'stash-1',
      'stash-2',
      'stash-3',
      'stash-4',
      'cultist-1',
      'lab-1',
    ]);
  });
  it('warns once and keeps tiers when station levels never settle', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    setMetadata({ stations: [station('unstable', [tier('unstable-1', Number.NaN)])] });
    expect(previewBlockedHideoutTiers(progressStore(), plan(['unstable-1']))).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[TarkovStore] Hideout validation hit iteration cap.', {
      iterations: 5,
      maxIterations: 5,
      validModulesCount: 1,
      stationLevels: { unstable: Number.NaN },
    });
  });
});
describe('hideout prerequisite skill totals', () => {
  const gym = station('gym', [
    tier('gym-1', 1, needsStrength(5)),
    tier('gym-2', 2, needsStrength(6)),
  ]);
  it('adds rewards from successful quests and saved offsets', () => {
    setMetadata({
      stations: [gym],
      tasks: [
        strengthQuest('quest-done', 3),
        strengthQuest('quest-failed', 10),
        strengthQuest('quest-open', 10),
        strengthQuest('quest-legacy', 10),
        {
          id: 'quest-unnamed',
          finishRewards: { skillLevelReward: [{ name: ' ', level: 9 }] },
        } as Task,
      ],
    });
    const store = progressStore({
      taskCompletions: {
        'quest-done': { complete: true },
        'quest-failed': { complete: true, failed: true },
        'quest-legacy': true as unknown as { complete: boolean },
        'quest-unnamed': { complete: true },
      },
      skillOffsets: { Strength: 2 },
    });
    expect(describeBlockedHideoutTiers(store, plan(['gym-1', 'gym-2']))).toEqual([
      {
        moduleId: 'gym-2',
        stationId: 'gym',
        stationName: 'gym',
        level: 2,
        missingStations: [],
        missingTraders: [],
        missingSkills: [{ skillName: 'Strength', requiredLevel: 6, currentLevel: 5 }],
      },
    ]);
  });
  it('counts planned quest rewards and offsets without saved completions', () => {
    setMetadata({ stations: [gym], tasks: [strengthQuest('quest-planned', 4)] });
    const store = progressStore({ skillOffsets: { Strength: 2 } });
    expect(
      previewBlockedHideoutTiers(store, {
        moduleIds: ['gym-1', 'gym-2'],
        questIds: ['quest-planned'],
      })
    ).toEqual([]);
    expect(previewBlockedHideoutTiers(progressStore(), plan(['gym-1']))).toEqual(['gym-1']);
  });
  it('treats missing rewards, reward levels, completions, and offsets as zero', () => {
    setMetadata({
      stations: [gym],
      tasks: [
        { id: 'quest-plain', objectives: [] } as unknown as Task,
        {
          id: 'quest-levelless',
          objectives: [],
          finishRewards: { skillLevelReward: [{ name: 'Strength' }] },
        } as unknown as Task,
        strengthQuest('quest-done', 5),
      ],
    });
    const legacy = progressStore({
      hideoutModules: { 'gym-1': { complete: true } },
      taskCompletions: undefined as never,
      skillOffsets: undefined as never,
    });
    expect(enforceHideoutPrereqs(legacy)).toEqual(['gym-1']);
    const store = progressStore({
      taskCompletions: {
        'quest-plain': { complete: true },
        'quest-levelless': { complete: true },
        'quest-done': { complete: true },
      },
    });
    expect(describeBlockedHideoutTiers(store, plan(['gym-1', 'gym-2']))).toEqual([
      expect.objectContaining({
        moduleId: 'gym-2',
        missingSkills: [{ skillName: 'Strength', requiredLevel: 6, currentLevel: 5 }],
      }),
    ]);
  });
});
describe('hideout prerequisite enforcement', () => {
  it('uncompletes blocked tiers and resets their part progress', () => {
    setMetadata({
      stations: [
        station('gym', [
          tier('gym-1', 1, {
            ...needsStrength(5),
            itemRequirements: [{ id: 'part-1' }] as HideoutLevel['itemRequirements'],
          }),
        ]),
      ],
    });
    const store = progressStore({
      hideoutModules: { 'gym-1': { complete: true } },
      hideoutParts: { 'part-1': { complete: true, count: 2 } },
    });
    expect(enforceHideoutPrereqs(store)).toEqual(['gym-1']);
    expect(store.pvp.hideoutModules['gym-1']?.complete).toBe(false);
    expect(store.$patch).toHaveBeenCalledTimes(1);
    expect(store.pvp.hideoutParts).toEqual({ 'part-1': { complete: false, count: 2 } });
  });
  it('leaves progress untouched when every completed tier is valid', () => {
    setMetadata({ stations: [station('gym', [tier('gym-1', 1)])] });
    const store = progressStore({ hideoutModules: { 'gym-1': { complete: true } } });
    expect(enforceHideoutPrereqs(store)).toEqual([]);
    expect(store.pvp.hideoutModules['gym-1']?.complete).toBe(true);
    expect(store.$patch).not.toHaveBeenCalled();
  });
});
