import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, defaultState, type UserState } from '@/stores/progressState';
import { buildPrestigeResetData } from '@/stores/tarkov/prestige';
import { mergeProgressData } from '@/stores/tarkov/progressMerge';
import {
  sanitizeOwnedProgressData,
  sanitizeTaskCompletionMap,
  sanitizeTraderMap,
} from '@/utils/progressSanitizers';
import {
  effectiveTraderStanding,
  eligibleLoyaltyOverrides,
  checkpointLegacyTraderStanding,
  traderCatalogForMode,
} from '@/utils/traderProgress';
import type { UserProgressData } from '@/types/progress';
import type { GameEdition, Task, Trader } from '@/types/tarkov';
const prapor: Trader = {
  id: 'prapor',
  name: 'Prapor',
  normalizedName: 'prapor',
  levels: [
    { id: 'll3', level: 3, requiredPlayerLevel: 20, requiredReputation: 0.3, requiredCommerce: 0 },
    { id: 'll2', level: 2, requiredPlayerLevel: 10, requiredReputation: 0.3, requiredCommerce: 0 },
    { id: 'll4', level: 4, requiredPlayerLevel: 20, requiredReputation: 0.3, requiredCommerce: 10 },
  ],
};
const fence: Trader = { ...prapor, id: 'fence', name: 'Fence', normalizedName: 'fence' };
const catalog = {
  traders: [prapor, fence],
  tasks: [
    {
      id: 'quest-a',
      trader: fence,
      finishRewards: { traderStanding: [{ trader: prapor, standing: 0.1 }] },
    },
    {
      id: 'quest-b',
      finishRewards: {
        traderStanding: [
          { trader: prapor, standing: 0.2 },
          { trader: fence, standing: -0.15 },
        ],
      },
    },
    {
      id: 'quest-c',
      finishRewards: { traderStanding: [{ trader: prapor, standing: -0.05 }] },
    },
  ] satisfies Task[],
};
const questRewards = {
  'quest-a': { prapor: 10, fence: 0 },
  'quest-b': { prapor: 20, fence: -15 },
  'quest-c': { prapor: -5, fence: 0 },
} as const;
type QuestId = keyof typeof questRewards;
const questIds = Object.keys(questRewards) as QuestId[];
const questOrders = questIds.flatMap((first) =>
  questIds
    .filter((second) => second !== first)
    .map((second) => [
      first,
      second,
      ...questIds.filter((third) => third !== first && third !== second),
    ])
);
const modes = ['pvp', 'pve', 'seasonal'] as const;
type Mode = (typeof modes)[number];
const checkpointTime = 1_800_000_000_000;
function stateForMode(currentGameMode: Mode): UserState {
  return { ...structuredClone(defaultState), currentGameMode };
}
function importQuestCompletion(state: UserState, id: QuestId, completedAt?: number) {
  // These are the two progress actions used to apply a dated EFT completion.
  actions.setTaskComplete.call(state, id);
  if (completedAt !== undefined) actions.recordEftQuestCompletionTime.call(state, id, completedAt);
}
function afterSync(local: UserProgressData, remote: UserProgressData) {
  const payload: unknown = JSON.parse(JSON.stringify(remote));
  return mergeProgressData(local, sanitizeOwnedProgressData(payload));
}
function assertStanding(
  progress: UserProgressData,
  praporHundredths: number,
  fenceHundredths: number,
  context: string
) {
  const standing = effectiveTraderStanding(progress, catalog);
  assert.deepEqual(
    [standing.prapor?.reputation, standing.fence?.reputation],
    [praporHundredths / 100, fenceHundredths / 100],
    context
  );
}
function assertDerivedStanding(
  progress: UserProgressData,
  completed: Set<QuestId>,
  context: string
) {
  let praporHundredths = 0;
  let fenceHundredths = 0;
  for (const id of completed) {
    praporHundredths += questRewards[id].prapor;
    fenceHundredths += questRewards[id].fence;
  }
  assertStanding(progress, praporHundredths, fenceHundredths, context);
  assert.deepEqual(progress.traders, {}, context);
}
function assertSyncedStanding(
  left: UserProgressData,
  right: UserProgressData,
  completed: Set<QuestId>,
  context: string
) {
  const merged = afterSync(left, right);
  assertDerivedStanding(merged, completed, `${context}, sync left`);
  assertDerivedStanding(afterSync(right, left), completed, `${context}, sync right`);
  return merged;
}
function assertOtherModesUntouched(device: UserState, mode: Mode, context: string) {
  for (const otherMode of modes.filter((candidate) => candidate !== mode)) {
    assertDerivedStanding(device[otherMode], new Set(), `${context}, ${otherMode}`);
  }
}
describe('trader standing properties', () => {
  let now = checkpointTime;
  beforeEach(() => {
    now = checkpointTime;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());
  function checkCompletionHistory(mode: Mode, order: QuestId[], deviceMask: number) {
    const context = `${mode}, order ${order.join(', ')}, device assignment ${deviceMask}`;
    const devices = [stateForMode(mode), stateForMode(mode)] as const;
    const [left, right] = devices;
    const completed = [new Set<QuestId>(), new Set<QuestId>()] as const;
    const assignments = order.map((quest, index) => {
      const owner = deviceMask & (1 << index) ? 1 : 0;
      return { quest, owner, importer: owner === 0 ? 1 : 0 } as const;
    });
    for (const { quest, owner } of assignments) {
      actions.setTaskComplete.call(devices[owner], quest);
      completed[owner].add(quest);
      assertDerivedStanding(
        devices[owner][mode],
        completed[owner],
        `${context}, complete ${quest}`
      );
      now++;
    }
    const all = new Set(order);
    assertSyncedStanding(left[mode], right[mode], all, `${context}, disjoint completions`);
    for (const { quest, importer } of assignments) {
      const completedAt = now++;
      importQuestCompletion(devices[importer], quest, completedAt);
      completed[importer].add(quest);
      assertDerivedStanding(
        devices[importer][mode],
        completed[importer],
        `${context}, import ${quest}`
      );
      now++;
      importQuestCompletion(devices[importer], quest, completedAt);
      assertDerivedStanding(
        devices[importer][mode],
        completed[importer],
        `${context}, repeat ${quest}`
      );
      now++;
    }
    const synced = assertSyncedStanding(
      left[mode],
      right[mode],
      all,
      `${context}, overlapping imports`
    );
    right[mode] = afterSync(right[mode], left[mode]);
    left[mode] = synced;
    for (const quest of order.toReversed()) {
      actions.setTaskUncompleted.call(left, quest);
      now++;
      all.delete(quest);
      assertDerivedStanding(left[mode], all, `${context}, undo ${quest}`);
      assertSyncedStanding(
        left[mode],
        right[mode],
        all,
        `${context}, stale completion for ${quest}`
      );
    }
    assertOtherModesUntouched(left, mode, `${context}, left device`);
    assertOtherModesUntouched(right, mode, `${context}, right device`);
  }
  it.each(modes)('counts unique signed rewards across two devices in %s', (mode) => {
    for (const order of questOrders) {
      for (let deviceMask = 0; deviceMask < 2 ** questIds.length; deviceMask++) {
        checkCompletionHistory(mode, order, deviceMask);
      }
    }
  });
  function checkCheckpointHistory(mode: Mode, quest: QuestId, offset: number | undefined) {
    const context = `${mode}, ${quest}, log time offset ${offset}`;
    const corrected = stateForMode(mode);
    const importer = stateForMode(mode);
    now = checkpointTime;
    actions.correctTraderReputation.call(corrected, 'prapor', 0.4);
    actions.correctTraderReputation.call(corrected, 'fence', 0.3);
    now++;
    const completedAt = offset === undefined ? undefined : checkpointTime + offset;
    importQuestCompletion(importer, quest, completedAt);
    now++;
    importQuestCompletion(importer, quest, completedAt);
    const reward = questRewards[quest];
    const counted = offset === -1 ? 0 : 1;
    const expectedPrapor = 40 + counted * reward.prapor;
    const expectedFence = 30 + counted * reward.fence;
    const synced = afterSync(corrected[mode], importer[mode]);
    assertStanding(synced, expectedPrapor, expectedFence, `${context}, pull import`);
    assertStanding(
      afterSync(importer[mode], corrected[mode]),
      expectedPrapor,
      expectedFence,
      `${context}, pull correction`
    );
    corrected[mode] = synced;
    now++;
    actions.setTaskUncompleted.call(corrected, quest);
    const undone = afterSync(importer[mode], corrected[mode]);
    assertStanding(
      undone,
      expectedPrapor - reward.prapor,
      expectedFence - reward.fence,
      `${context}, sync undo`
    );
  }
  it.each(modes)('keeps historical imports relative to a synced correction in %s', (mode) => {
    for (const quest of questIds) {
      for (const offset of [-1, 0, 1, undefined]) checkCheckpointHistory(mode, quest, offset);
    }
  });
});
describe('edition starting reputation', () => {
  // Live trader IDs are hashes, while the overlay keys bonuses by normalized name.
  const liveTrader: Trader = { ...prapor, id: '54cb50c76803fa8b248b4571' };
  const unlisted: Trader = { ...prapor, id: 'ref-id', normalizedName: 'ref' };
  const liveCatalog = {
    traders: [liveTrader, unlisted],
    tasks: [
      {
        id: 'quest-a',
        finishRewards: { traderStanding: [{ trader: liveTrader, standing: 0.1 }] },
      },
    ] satisfies Task[],
  };
  const edition: GameEdition = {
    id: 'edge_of_darkness_unheard',
    value: 6,
    title: 'Edge of Darkness + Unheard',
    defaultStashLevel: 5,
    defaultCultistCircleLevel: 1,
    traderRepBonus: { prapor: 0.2 },
  };
  const standingFor = (state: UserState, owned: GameEdition | undefined = edition) =>
    effectiveTraderStanding(state.pvp, liveCatalog, owned);
  it('starts listed traders at the bonus and adds quest rewards toward automatic loyalty', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 10;
    expect(standingFor(state)[liveTrader.id]).toEqual({ level: 1, reputation: 0.2 });
    expect(standingFor(state)[unlisted.id]?.reputation).toBe(0);
    actions.setTaskComplete.call(state, 'quest-a');
    expect(standingFor(state)[liveTrader.id]).toEqual({ level: 2, reputation: 0.3 });
    expect(standingFor(state, { ...edition, traderRepBonus: {} })[liveTrader.id]?.reputation).toBe(
      0.1
    );
    expect(state.pvp.traders).toEqual({});
  });
  it('keeps the bonus when only loyalty was chosen', () => {
    const state = structuredClone(defaultState);
    actions.setTraderLevel.call(state, liveTrader.id, 3);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    expect(standingFor(state)[liveTrader.id]).toEqual({ level: 3, reputation: 0.2 });
  });
  it.each([0, 0.5])('does not add the bonus to an entered reputation of %s', (reputation) => {
    const state = structuredClone(defaultState);
    actions.correctTraderReputation.call(state, liveTrader.id, reputation);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    expect(standingFor(state)[liveTrader.id]?.reputation).toBe(reputation);
  });
  it('does not add the bonus to a saved balance with recorded quest IDs', () => {
    const state = structuredClone(defaultState);
    state.pvp.traders[liveTrader.id] = {
      level: 1,
      reputation: 0.5,
      reputationCheckpoint: { completedTaskIds: ['quest-a'], timestamp: 1 },
    };
    state.pvp.taskCompletions['quest-a'] = { complete: true, failed: false };
    expect(standingFor(state)[liveTrader.id]?.reputation).toBe(0.5);
  });
  it('leaves legacy saved reputation unchanged before and after it is checkpointed', () => {
    const state = structuredClone(defaultState);
    state.pvp.traders[liveTrader.id] = { level: 1, reputation: 0 };
    expect(standingFor(state)[liveTrader.id]?.reputation).toBe(0);
    checkpointLegacyTraderStanding(state.pvp);
    expect(standingFor(state)[liveTrader.id]?.reputation).toBe(0);
  });
});
describe('effective trader standing', () => {
  it('keeps an upward override through sync until the calculated tier catches up', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 10;
    actions.correctTraderReputation.call(state, 'prapor', 0.2);
    const earlier = structuredClone(state.pvp);
    actions.setTraderLevel.call(state, 'prapor', 2, true);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    state.pvp = mergeProgressData(state.pvp, earlier);
    const eligible = () =>
      eligibleLoyaltyOverrides(
        state.pvp,
        catalog.traders,
        (id) => effectiveTraderStanding(state.pvp, catalog)[id]!.reputation
      );
    expect(eligible()).toEqual([]);
    expect(state.pvp.traders.prapor?.resumeOnEligibility).toBe(true);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(2);
    actions.setTaskComplete.call(state, 'quest-a');
    expect(eligible()).toEqual([prapor]);
    state.pvp.level = 20;
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(3);
    actions.setTraderLevel.call(state, 'prapor', 1);
    expect(eligible()).toEqual([]);
    expect(state.pvp.traders.prapor?.resumeOnEligibility).toBeFalsy();
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(1);
  });
  it('keeps an existing manual LL2 even when current standing qualifies for LL3', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 20;
    state.pvp.traders.prapor = { level: 2, reputation: 0.6 };
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 2,
      reputation: 0.6,
    });
  });
  it('switches to Auto and preserves a later lower manual choice across sync and reload', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 20;
    state.pvp.traders.prapor = { level: 2, reputation: 0.6 };
    actions.setTraderLoyaltyAuto.call(state, 'prapor');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(3);
    const earlier = structuredClone(state.pvp);
    actions.setTraderLevel.call(state, 'prapor', 1);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    state.pvp = mergeProgressData(state.pvp, earlier);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 1,
      reputation: 0.6,
    });
  });
  it('defaults a reputation-only correction to Auto and can pause quest changes until re-enabled', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 20;
    actions.correctTraderReputation.call(state, 'prapor', 0.3);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(3);
    actions.setQuestReputationTracking.call(state, 'prapor', 0.3, false);
    const paused = structuredClone(state.pvp);
    actions.setTaskComplete.call(state, 'quest-a');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.3);
    actions.correctTraderReputation.call(state, 'prapor', 0.2);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 1,
      reputation: 0.2,
    });
    actions.setQuestReputationTracking.call(state, 'prapor', 0.2, true);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    state.pvp = mergeProgressData(state.pvp, paused);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.2);
    actions.setTaskUncompleted.call(state, 'quest-a');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.2);
    actions.setTaskComplete.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 3,
      reputation: 0.4,
    });
    actions.setTaskUncompleted.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 1,
      reputation: 0.2,
    });
  });
  it('keeps the resumed tracking policy when correcting the displayed reputation', () => {
    const state = structuredClone(defaultState);
    actions.setQuestReputationTracking.call(state, 'prapor', 0.3, false);
    actions.setTaskComplete.call(state, 'quest-a');
    actions.setQuestReputationTracking.call(state, 'prapor', 0.3, true);
    actions.setTaskComplete.call(state, 'quest-b');
    actions.correctTraderReputation.call(state, 'prapor', 0.6);
    actions.setTaskUncompleted.call(state, 'quest-a');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.6);
    actions.setTaskUncompleted.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.4);
  });
  it('keeps a known undone quest outside the correction even when an older date arrives later', () => {
    const state = structuredClone(defaultState);
    const sync = structuredClone(state);
    actions.setTaskUncompleted.call(state, 'quest-a');
    state.pvp.taskCompletions['quest-a']!.timestamp = Date.now() + 10_000;
    actions.correctTraderReputation.call(state, 'prapor', 0.6);
    actions.setTaskComplete.call(sync, 'quest-a');
    actions.recordEftQuestCompletionTime.call(sync, 'quest-a', Date.now() - 10_000);
    state.pvp = mergeProgressData(state.pvp, sync.pvp);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.6);
  });
  it('does not extend the historical cutoff when a synced correction clock is ahead', () => {
    const state = structuredClone(defaultState);
    const earlier = Date.now();
    state.pvp.traders.prapor = {
      level: 1,
      reputation: 0.4,
      reputationCheckpoint: { completedTaskIds: [], manual: true, timestamp: earlier + 60_000 },
    };
    actions.correctTraderReputation.call(state, 'prapor', 0.6);
    actions.setTaskComplete.call(state, 'quest-a');
    actions.recordEftQuestCompletionTime.call(state, 'quest-a', earlier + 30_000);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.7);
  });
  it('merges a manual loyalty choice independently of a reputation edit on another device', () => {
    const state = structuredClone(defaultState);
    state.pvp.level = 20;
    actions.correctTraderReputation.call(state, 'prapor', 0.4);
    const other = structuredClone(state);
    actions.setTraderLevel.call(state, 'prapor', 2);
    actions.setQuestReputationTracking.call(other, 'prapor', 0.6, false);
    const merged = mergeProgressData(state.pvp, other.pvp);
    expect(merged.traders.prapor?.reputationCheckpoint?.questRewardTracking).toBe('paused');
    expect(effectiveTraderStanding(merged, catalog).prapor).toEqual({ level: 2, reputation: 0.6 });
  });
  it('derives signed rewards from successful quest IDs once across repeats, merges and undo', () => {
    const state = structuredClone(defaultState);
    const importer = structuredClone(defaultState);
    actions.setTaskComplete.call(state, 'quest-a');
    actions.setTaskComplete.call(importer, 'quest-a');
    actions.setTaskComplete.call(importer, 'quest-b');
    state.pvp = mergeProgressData(state.pvp, importer.pvp);
    actions.setTaskComplete.call(state, 'quest-b');
    actions.setTaskFailed.call(state, 'quest-c', { manual: true });
    expect(effectiveTraderStanding(state.pvp, catalog)).toEqual({
      prapor: { level: 1, reputation: 0.3 },
      fence: { level: 1, reputation: -0.15 },
    });
    actions.setTaskUncompleted.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog)).toEqual({
      prapor: { level: 1, reputation: 0.1 },
      fence: { level: 1, reputation: 0 },
    });
  });
  it('uses both live thresholds, preserves recorded loyalty and isolates mode and prestige', () => {
    const state = structuredClone(defaultState);
    actions.setTaskComplete.call(state, 'quest-a');
    actions.setTaskComplete.call(state, 'quest-b');
    state.pvp.level = 10;
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(2);
    state.pvp.level = 20;
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(3);
    actions.setTaskComplete.call(state, 'quest-c');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(1);
    actions.setTraderLevel.call(state, 'prapor', 2);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.level).toBe(2);
    const metadata = { ...catalog, tasksCoreGameMode: 'pvp', tasksRewardsGameMode: 'pvp' } as const;
    expect(traderCatalogForMode(metadata, 'pvp')).toBe(metadata);
    expect(traderCatalogForMode(metadata, 'pve')).toBeUndefined();
    expect(traderCatalogForMode({ ...metadata, tasksCoreGameMode: 'pve' }, 'pvp')).toBeUndefined();
    expect(effectiveTraderStanding(state.pve, catalog).prapor?.reputation).toBe(0);
    expect(effectiveTraderStanding(buildPrestigeResetData(state.pvp, 1), catalog).prapor).toEqual({
      level: 1,
      reputation: 0,
    });
  });
  it('keeps a lower manual correction through sync, repeat import and later signed updates', () => {
    const state = structuredClone(defaultState);
    actions.setTaskComplete.call(state, 'quest-a');
    actions.correctTraderReputation.call(state, 'prapor', 0.9);
    const earlier = structuredClone(state.pvp);
    actions.correctTraderReputation.call(state, 'prapor', 0.25);
    state.pvp.traders = sanitizeTraderMap(state.pvp.traders);
    state.pvp = mergeProgressData(state.pvp, earlier);
    actions.setTaskComplete.call(state, 'quest-a');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.25);
    actions.setTaskComplete.call(state, 'quest-c');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.2);
    actions.setTaskUncompleted.call(state, 'quest-c');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.25);
  });
  it('preserves a legacy balance and starts counting from the next quest change', () => {
    const state = structuredClone(defaultState);
    state.pvp.traders.prapor = { level: 2, reputation: 0.6 };
    state.pvp.taskCompletions['quest-a'] = { complete: true, failed: false };
    expect(effectiveTraderStanding(state.pvp, catalog).prapor).toEqual({
      level: 2,
      reputation: 0.6,
    });
    actions.setTaskComplete.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.8);
    actions.setTaskUncompleted.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.6);
  });
  it.each([0.5, -0.5])(
    'keeps legacy reputation %s when another device only edits loyalty',
    (reputation) => {
      const levelEdit = structuredClone(defaultState);
      const saved = structuredClone(defaultState);
      actions.setTraderLevel.call(levelEdit, 'prapor', 2);
      saved.pvp.traders.prapor = { level: 1, reputation };
      expect(mergeProgressData(levelEdit.pvp, saved.pvp).traders.prapor).toMatchObject({
        level: 2,
        reputation,
      });
      expect(mergeProgressData(saved.pvp, levelEdit.pvp).traders.prapor).toMatchObject({
        level: 2,
        reputation,
      });
      actions.correctTraderReputation.call(levelEdit, 'prapor', 0);
      expect(mergeProgressData(levelEdit.pvp, saved.pvp).traders.prapor?.reputation).toBe(0);
    }
  );
  it('preserves a correction when another device imports an older completion before either syncs', () => {
    const state = structuredClone(defaultState);
    const sync = structuredClone(state);
    actions.correctTraderReputation.call(state, 'prapor', 0.6);
    const checkpoint = state.pvp.traders.prapor!.reputationCheckpoint!.observedAt!;
    actions.setTaskComplete.call(sync, 'quest-b');
    actions.recordEftQuestCompletionTime.call(sync, 'quest-b', checkpoint - 1);
    sync.pvp.taskCompletions = sanitizeTaskCompletionMap(sync.pvp.taskCompletions);
    expect(
      effectiveTraderStanding(mergeProgressData(sync.pvp, state.pvp), catalog).prapor?.reputation
    ).toBe(0.6);
    state.pvp = mergeProgressData(state.pvp, sync.pvp);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.6);
    actions.setTaskComplete.call(state, 'quest-c');
    actions.recordEftQuestCompletionTime.call(state, 'quest-c', checkpoint + 1);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.55);
    actions.setTaskUncompleted.call(state, 'quest-b');
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.35);
    actions.correctTraderReputation.call(state, 'prapor', 0.4);
    expect(effectiveTraderStanding(state.pvp, catalog).prapor?.reputation).toBe(0.4);
  });
  it('keeps the included history of both devices when migrating the same saved standing', () => {
    const state = structuredClone(defaultState);
    state.pvp.traders.prapor = { level: 2, reputation: 0.6 };
    const other = structuredClone(state);
    state.pvp.taskCompletions['quest-a'] = { complete: true };
    other.pvp.taskCompletions['quest-b'] = { complete: true };
    checkpointLegacyTraderStanding(state.pvp);
    checkpointLegacyTraderStanding(other.pvp);
    expect(
      effectiveTraderStanding(mergeProgressData(state.pvp, other.pvp), catalog).prapor?.reputation
    ).toBe(0.6);
  });
});
