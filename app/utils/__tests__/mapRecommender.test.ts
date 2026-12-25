import { describe, expect, it } from 'vitest';
import {
  MAP_RECOMMENDER_WEIGHTS,
  recommendBestMaps,
  type RecommenderMap,
  type RecommenderMember,
} from '@/utils/mapRecommender';
import type { Task, TaskObjective } from '@/types/tarkov';
const createMap = (id: string, name: string, mergedIds: string[] = [id]): RecommenderMap => ({
  id,
  name,
  normalizedName: name.toLowerCase().replaceAll(/\s+/g, '-'),
  mergedIds,
});
const createObjective = (
  id: string,
  mapIds: string[],
  type = 'mark',
  taskId = 'task'
): TaskObjective => ({
  id,
  taskId,
  type,
  maps: mapIds.map((mapId) => ({ id: mapId, name: mapId })),
});
const createTask = (
  id: string,
  objectives: TaskObjective[],
  overrides: Partial<Task> = {}
): Task => ({
  id,
  name: id,
  objectives: objectives.map((objective) => ({ ...objective, taskId: id })),
  ...overrides,
});
const createMember = (
  id: string,
  availableTaskIds: string[],
  overrides: Partial<RecommenderMember> = {}
): RecommenderMember => {
  const available = new Set(availableTaskIds);
  return {
    id,
    displayName: id,
    faction: 'USEC',
    isTaskAvailable: (taskId) => available.has(taskId),
    isTaskInvalid: () => false,
    isObjectiveComplete: () => false,
    ...overrides,
  };
};
const CUSTOMS = createMap('customs', 'Customs');
const WOODS = createMap('woods', 'Woods');
const SHORELINE = createMap('shoreline', 'Shoreline');
const RESERVE = createMap('reserve', 'Reserve');
const INTERCHANGE = createMap('interchange', 'Interchange');
const FACTORY = createMap('factory-day', 'Factory', ['factory-day', 'factory-night']);
describe('recommendBestMaps', () => {
  it('returns an empty list when maps, tasks, members, or limit are empty', () => {
    const member = createMember('self', ['t1']);
    const task = createTask('t1', [createObjective('o1', ['customs'])]);
    expect(recommendBestMaps([], [task], [member], { mode: 'solo' })).toEqual([]);
    expect(recommendBestMaps([CUSTOMS], [], [member], { mode: 'solo' })).toEqual([]);
    expect(recommendBestMaps([CUSTOMS], [task], [], { mode: 'solo' })).toEqual([]);
    expect(recommendBestMaps([CUSTOMS], [task], [member], { mode: 'solo', limit: 0 })).toEqual([]);
  });
  it('excludes unavailable, invalid, hidden, completed-objective, faction-mismatched, and non-map objectives', () => {
    const tasks = [
      createTask('locked', [createObjective('o-locked', ['customs'])]),
      createTask('invalid', [createObjective('o-invalid', ['customs'])]),
      createTask('hidden', [createObjective('o-hidden', ['customs'])]),
      createTask('bear-only', [createObjective('o-bear', ['customs'])], { factionName: 'BEAR' }),
      createTask('non-map', [createObjective('o-give', ['customs'], 'giveItem')]),
      createTask('done-obj', [createObjective('o-done', ['customs'])]),
      createTask('valid', [createObjective('o-valid', ['woods'])]),
    ];
    const member = createMember(
      'self',
      ['invalid', 'hidden', 'bear-only', 'non-map', 'done-obj', 'valid'],
      {
        faction: 'USEC',
        isTaskInvalid: (taskId) => taskId === 'invalid',
        isObjectiveComplete: (objectiveId) => objectiveId === 'o-done',
        hiddenTaskIds: new Set(['hidden']),
      }
    );
    const results = recommendBestMaps([CUSTOMS, WOODS], tasks, [member], { mode: 'solo' });
    expect(results).toHaveLength(1);
    expect(results[0]?.mapId).toBe('woods');
    expect(results[0]?.breakdown.taskCount).toBe(1);
    expect(results[0]?.breakdown.objectiveCount).toBe(1);
  });
  it('caps extra objective density per task so one 6-objective side task does not beat 3 separate tasks', () => {
    const shorelineTask = createTask('shore-big', [
      createObjective('s1', ['shoreline']),
      createObjective('s2', ['shoreline']),
      createObjective('s3', ['shoreline']),
      createObjective('s4', ['shoreline']),
      createObjective('s5', ['shoreline']),
      createObjective('s6', ['shoreline']),
    ]);
    const customsTasks = [
      createTask('c1', [createObjective('co1', ['customs'])]),
      createTask('c2', [createObjective('co2', ['customs'])]),
      createTask('c3', [createObjective('co3', ['customs'])]),
    ];
    const member = createMember('self', ['shore-big', 'c1', 'c2', 'c3']);
    const results = recommendBestMaps(
      [SHORELINE, CUSTOMS],
      [shorelineTask, ...customsTasks],
      [member],
      {
        mode: 'solo',
      }
    );
    expect(results.map((item) => item.mapId)).toEqual(['customs', 'shoreline']);
    expect(results[0]?.breakdown.totalScore).toBe(30);
    expect(results[1]?.breakdown.totalScore).toBe(
      MAP_RECOMMENDER_WEIGHTS.taskBase +
        MAP_RECOMMENDER_WEIGHTS.maxExtraObjectives * MAP_RECOMMENDER_WEIGHTS.extraObjective
    );
  });
  it('applies trader-unlock, pinned, lightkeeper, and kappa weights in solo mode', () => {
    const tasks = [
      createTask('jaeger-intro', [createObjective('w1', ['woods'])]),
      createTask('pinned-task', [createObjective('r1', ['reserve'])]),
      createTask('lk-task', [createObjective('s1', ['shoreline'])], { lightkeeperRequired: true }),
      createTask('kappa-task', [createObjective('c1', ['customs'])], { kappaRequired: true }),
    ];
    const member = createMember('self', ['jaeger-intro', 'pinned-task', 'lk-task', 'kappa-task'], {
      pinnedTaskIds: new Set(['pinned-task']),
      unlockTraderTaskIds: new Set(['jaeger-intro']),
    });
    const results = recommendBestMaps([CUSTOMS, SHORELINE, RESERVE, WOODS], tasks, [member], {
      mode: 'solo',
      limit: 4,
    });
    expect(results.map((item) => item.mapId)).toEqual(['woods', 'reserve', 'shoreline', 'customs']);
    expect(results[0]?.breakdown.totalScore).toBe(45);
    expect(results[0]?.highlights).toContain('trader-unlock');
    expect(results[1]?.breakdown.totalScore).toBe(35);
    expect(results[1]?.highlights).toContain('pinned');
    expect(results[2]?.breakdown.totalScore).toBe(25);
    expect(results[2]?.highlights).toContain('lightkeeper');
    expect(results[3]?.breakdown.totalScore).toBe(22);
    expect(results[3]?.highlights).toContain('kappa');
  });
  it('deduplicates merged map variants such as day and night Factory', () => {
    const task = createTask('factory-task', [
      createObjective('f-both', ['factory-day', 'factory-night']),
      createObjective('f-night', ['factory-night']),
    ]);
    const member = createMember('self', ['factory-task']);
    const results = recommendBestMaps([FACTORY], [task], [member], { mode: 'solo' });
    expect(results).toHaveLength(1);
    expect(results[0]?.mapId).toBe('factory-day');
    expect(results[0]?.breakdown.taskCount).toBe(1);
    expect(results[0]?.breakdown.objectiveCount).toBe(2);
    expect(results[0]?.breakdown.totalScore).toBe(13);
  });
  it('applies soft raid-capacity decay after 5 tasks per member and prioritizes squad coverage over solo hoarding', () => {
    const soloHoardTasks = Array.from({ length: 10 }, (_, index) =>
      createTask(`hoard-${index}`, [createObjective(`ho-${index}`, ['shoreline'])])
    );
    const squadTasks = [
      createTask('ic-a1', [createObjective('ica1', ['interchange'])]),
      createTask('ic-a2', [createObjective('ica2', ['interchange'])]),
      createTask('ic-b1', [createObjective('icb1', ['interchange'])]),
      createTask('ic-b2', [createObjective('icb2', ['interchange'])]),
      createTask('ic-c1', [createObjective('icc1', ['interchange'])]),
      createTask('ic-c2', [createObjective('icc2', ['interchange'])]),
    ];
    const memberA = createMember('self', [
      ...soloHoardTasks.map((task) => task.id),
      'ic-a1',
      'ic-a2',
    ]);
    const memberB = createMember('mate-b', ['ic-b1', 'ic-b2']);
    const memberC = createMember('mate-c', ['ic-c1', 'ic-c2']);
    const results = recommendBestMaps(
      [SHORELINE, INTERCHANGE],
      [...soloHoardTasks, ...squadTasks],
      [memberA, memberB, memberC],
      { mode: 'squad' }
    );
    expect(results.map((item) => item.mapId)).toEqual(['interchange', 'shoreline']);
    expect(results[0]?.breakdown).toMatchObject({
      baseScore: 60,
      overlapBonus: 0,
      coverageBonus: 40,
      synergyBonus: 40,
      squadMultiplier: 1.4,
      totalScore: 140,
      activeMemberCount: 3,
      sharedTaskCount: 0,
    });
    expect(results[1]?.breakdown).toMatchObject({
      baseScore: 75,
      synergyBonus: 0,
      squadMultiplier: 1,
      totalScore: 75,
      activeMemberCount: 1,
    });
  });
  it('rewards shared overlapping quests in squad mode and highlights squad-overlap', () => {
    const tasks = [
      createTask('shared-1', [createObjective('co1', ['customs'])]),
      createTask('shared-2', [createObjective('co2', ['customs'])]),
      createTask('solo-s1', [createObjective('so1', ['shoreline'])]),
      createTask('solo-s2', [createObjective('so2', ['shoreline'])]),
      createTask('solo-s3', [createObjective('so3', ['shoreline'])]),
      createTask('solo-s4', [createObjective('so4', ['shoreline'])]),
    ];
    const memberA = createMember('self', ['shared-1', 'shared-2', 'solo-s1', 'solo-s2']);
    const memberB = createMember('mate-b', ['shared-1', 'shared-2', 'solo-s3', 'solo-s4']);
    const results = recommendBestMaps([SHORELINE, CUSTOMS], tasks, [memberA, memberB], {
      mode: 'squad',
    });
    expect(results.map((item) => item.mapId)).toEqual(['customs', 'shoreline']);
    expect(results[0]?.breakdown).toMatchObject({
      baseScore: 40,
      overlapBonus: 30,
      coverageBonus: 20,
      synergyBonus: 50,
      squadMultiplier: 1.2,
      totalScore: 108,
      activeMemberCount: 2,
      sharedTaskCount: 2,
    });
    expect(results[0]?.highlights).toContain('squad-overlap');
    expect(results[1]?.breakdown.totalScore).toBe(72);
  });
  it('breaks ties deterministically regardless of input map order', () => {
    const tasks = [
      createTask('c1', [createObjective('co1', ['customs'])]),
      createTask('w1', [createObjective('wo1', ['woods'])]),
    ];
    const member = createMember('self', ['c1', 'w1']);
    const forward = recommendBestMaps([WOODS, CUSTOMS], tasks, [member], { mode: 'solo' });
    const reversed = recommendBestMaps([CUSTOMS, WOODS], tasks, [member], { mode: 'solo' });
    expect(forward.map((item) => item.mapId)).toEqual(['customs', 'woods']);
    expect(reversed.map((item) => item.mapId)).toEqual(['customs', 'woods']);
  });
  it('respects solo mode by ignoring additional members in the list', () => {
    const tasks = [
      createTask('self-task', [createObjective('co1', ['customs'])]),
      createTask('mate-task-1', [createObjective('wo1', ['woods'])]),
      createTask('mate-task-2', [createObjective('wo2', ['woods'])]),
    ];
    const self = createMember('self', ['self-task']);
    const mate = createMember('mate-1', ['mate-task-1', 'mate-task-2']);
    const results = recommendBestMaps([CUSTOMS, WOODS], tasks, [self, mate], { mode: 'solo' });
    expect(results.map((item) => item.mapId)).toEqual(['customs']);
    expect(results[0]?.breakdown.activeMemberCount).toBe(1);
  });
});
