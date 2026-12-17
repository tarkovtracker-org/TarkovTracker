import { describe, expect, it, vi } from 'vitest';
import {
  buildKappaProjection,
  countDaysInclusive,
  DAY_MS,
  kappaEtaSnapshotLine,
  normalizeMode,
  normalizeSharedProgressData,
  normalizeTimestamp,
  normalizeUserId,
  sharedProfileStatusCode,
} from '@/features/profile/profileProgressionHelpers';
import { GAME_MODES } from '@/utils/constants';
import type { KappaProjection } from '@/features/profile/profileTypes';
import type { UserProgressData } from '@/stores/progressState';
const defaultProgressData: UserProgressData = {
  displayName: null,
  hideoutModules: {},
  hideoutParts: {},
  level: 1,
  pmcFaction: 'USEC',
  prestigeLevel: 0,
  skillOffsets: {},
  skills: {},
  storyChapters: {},
  taskCompletions: {},
  taskObjectives: {},
  traders: {},
};
describe('profileProgressionHelpers', () => {
  it('normalizes mode and user id values from route input', () => {
    expect(normalizeMode([GAME_MODES.PVE])).toBe(GAME_MODES.PVE);
    expect(normalizeMode('invalid')).toBeNull();
    expect(normalizeUserId(' 3fa85f64-5717-4562-b3fc-2c963f66afa6 ')).toBe(
      '3fa85f64-5717-4562-b3fc-2c963f66afa6'
    );
    expect(normalizeUserId('invalid')).toBeNull();
  });
  it('normalizes timestamps and inclusive day counts', () => {
    expect(normalizeTimestamp(1_700_000_000)).toBe(1_700_000_000_000);
    expect(normalizeTimestamp(1_700_000_000_999)).toBe(1_700_000_000_999);
    expect(normalizeTimestamp(undefined)).toBeNull();
    expect(countDaysInclusive(1000, 1000)).toBe(1);
    expect(countDaysInclusive(0, 172_800_000)).toBe(2);
  });
  it('normalizes shared progress payloads using fallback defaults', () => {
    const normalized = normalizeSharedProgressData(
      {
        displayName: 'Test User',
        level: 18,
        pmcFaction: 'BEAR',
        taskCompletions: {
          a: { active: true, complete: false, failed: false },
          legacy: { complete: false, failed: false },
        },
      },
      defaultProgressData
    );
    expect(normalized.displayName).toBe('Test User');
    expect(normalized.level).toBe(18);
    expect(normalized.pmcFaction).toBe('BEAR');
    expect(normalized.taskCompletions).toEqual({
      a: { active: true, complete: false, failed: false },
      legacy: { complete: false, failed: false },
    });
    expect(normalized.hideoutModules).toEqual({});
    expect(normalized.taskAvailability).toEqual({});
  });
  it('keeps only canonical achievement IDs with valid completion records in shared profiles', () => {
    const id = '6512ea46f7a078264a4376e4';
    const valid = { complete: true, timestamp: 10 };
    const normalized = normalizeSharedProgressData(
      {
        achievements: {
          [id]: { ...valid, internal: 'discarded' },
          invalid: valid,
          '6512ea46f7a078264a4376e5': { complete: false, timestamp: 0 },
          '6512ea46f7a078264a4376e6': { complete: 'yes', timestamp: 10 },
        },
      },
      defaultProgressData
    );
    expect(normalized.achievements).toEqual({ [id]: valid });
  });
  it('keeps valid availability confirmations in shared profiles', () => {
    const normalized = normalizeSharedProgressData(
      {
        taskAvailability: {
          a: { requirements: 'sig', timestamp: 5 },
          bad: { requirements: 1, timestamp: 5 },
        },
      },
      defaultProgressData
    );
    expect(normalized.taskAvailability).toEqual({ a: { requirements: 'sig', timestamp: 5 } });
  });
});
describe('normalizeSharedProgressData field rules', () => {
  it('returns a copy of the defaults for a payload that is not a record', () => {
    const normalized = normalizeSharedProgressData('not-a-record', defaultProgressData);
    expect(normalized).toEqual(defaultProgressData);
    expect(normalized).not.toBe(defaultProgressData);
  });
  it('rounds finite levels and raises them to their minimum', () => {
    const rounded = normalizeSharedProgressData(
      { level: 18.6, prestigeLevel: 2.4 },
      defaultProgressData
    );
    expect([rounded.level, rounded.prestigeLevel]).toEqual([19, 2]);
    const raised = normalizeSharedProgressData(
      { level: -3, prestigeLevel: -1 },
      defaultProgressData
    );
    expect([raised.level, raised.prestigeLevel]).toEqual([1, 0]);
    const invalid = normalizeSharedProgressData(
      { level: '18', prestigeLevel: Number.NaN },
      defaultProgressData
    );
    expect([invalid.level, invalid.prestigeLevel]).toEqual([1, 0]);
  });
  it('keeps only non-blank display names and the BEAR faction value', () => {
    const blank = normalizeSharedProgressData(
      { displayName: '   ', pmcFaction: 'bear' },
      defaultProgressData
    );
    expect([blank.displayName, blank.pmcFaction]).toEqual([null, 'USEC']);
    expect(normalizeSharedProgressData({ displayName: 7 }, defaultProgressData).displayName).toBe(
      null
    );
  });
  it('keeps record fields as sent and falls back to the defaults otherwise', () => {
    const traders = { prapor: { level: 2, reputation: 0.1 } };
    const normalized = normalizeSharedProgressData(
      { traders, skills: 'invalid', hideoutModules: null },
      defaultProgressData
    );
    expect(normalized.traders).toBe(traders);
    expect(normalized.skills).toBe(defaultProgressData.skills);
    expect(normalized.hideoutModules).toBe(defaultProgressData.hideoutModules);
  });
  it('keeps a valid API update record with its capped task list', () => {
    const tasks = Array.from({ length: 22 }, (_, index) => ({
      id: `task-${index}`,
      state: 'completed',
    }));
    const normalized = normalizeSharedProgressData(
      { lastApiUpdate: { id: 'update', at: 5, source: 'api', tasks } },
      defaultProgressData
    );
    expect(normalized.lastApiUpdate).toEqual({
      at: 5,
      id: 'update',
      source: 'api',
      tasks: tasks.slice(0, 20),
      taskCount: 22,
    });
  });
  it('keeps the API update count without a task list', () => {
    const counted = normalizeSharedProgressData(
      { lastApiUpdate: { id: 'update', at: 5, source: 'api', tasks: 'none', taskCount: 7 } },
      defaultProgressData
    );
    expect(counted.lastApiUpdate).toEqual({
      at: 5,
      id: 'update',
      source: 'api',
      tasks: undefined,
      taskCount: 7,
    });
    const bare = normalizeSharedProgressData(
      { lastApiUpdate: { id: 'update', at: 5, source: 'api' } },
      defaultProgressData
    );
    expect(bare.lastApiUpdate).toStrictEqual({
      at: 5,
      id: 'update',
      source: 'api',
      tasks: undefined,
    });
  });
  it.each([
    ['a non-record', 'update'],
    ['a non-string id', { id: 1, at: 5, source: 'api' }],
    ['a non-finite time', { id: 'update', at: Number.NaN, source: 'api' }],
    ['a non-number time', { id: 'update', at: '5', source: 'api' }],
    ['another source', { id: 'update', at: 5, source: 'sync' }],
  ])('drops an API update record with %s', (_label, lastApiUpdate) => {
    expect(
      normalizeSharedProgressData({ lastApiUpdate }, defaultProgressData).lastApiUpdate
    ).toBeUndefined();
  });
});
describe('sharedProfileStatusCode', () => {
  it('reads the status from ofetch, the response, or nowhere', () => {
    expect(sharedProfileStatusCode({ statusCode: 404, status: 500 })).toBe(404);
    expect(sharedProfileStatusCode({ status: 503, response: { status: 500 } })).toBe(503);
    expect(sharedProfileStatusCode({ response: { status: 500 } })).toBe(500);
    expect(sharedProfileStatusCode({ response: {} })).toBeUndefined();
    expect(sharedProfileStatusCode(new Error('offline'))).toBeUndefined();
  });
});
const NOW = Date.UTC(2026, 8, 8, 12);
const HOUR_MS = 60 * 60 * 1000;
const copy = {
  t: (key: string, value: string | Record<string, string>) =>
    typeof value === 'string' ? `${key}|${value}` : `${key}|${JSON.stringify(value)}`,
  formatNumber: (value: number) => `#${value}`,
};
const daysAgo = (...days: number[]) => days.map((day) => NOW - day * DAY_MS);
const kappaProgress = (overrides: Partial<Parameters<typeof buildKappaProjection>[0]> = {}) => ({
  total: 10,
  completed: 4,
  completedKappaTimestamps: daysAgo(4, 3, 2, 1),
  completedTaskTimestamps: [],
  firstProgressTimestamp: null,
  criticalPathFloor: vi.fn(() => 2),
  ...overrides,
});
const insufficientHistory: KappaProjection = {
  confidence: null,
  daysRemaining: null,
  detail:
    'page.profile.kappa_insufficient_detail|Complete more timestamped tasks to generate an ETA.',
  etaTimestamp: null,
  headline: 'page.profile.kappa_insufficient|Kappa ETA needs more history',
  state: 'unknown',
};
describe('buildKappaProjection', () => {
  it('reports an unknown timeline when the profile has no Kappa tasks', () => {
    const progress = kappaProgress({ total: 0, completed: 0 });
    expect(buildKappaProjection(progress, copy)).toEqual({
      confidence: null,
      daysRemaining: null,
      detail: 'page.profile.kappa_unknown_detail|No Kappa tasks detected for this profile.',
      etaTimestamp: null,
      headline: 'page.profile.kappa_unknown|Kappa timeline unavailable',
      state: 'unknown',
    });
    expect(progress.criticalPathFloor).not.toHaveBeenCalled();
  });
  it('reports the completion span once every Kappa task is complete', () => {
    const progress = kappaProgress({
      total: 3,
      completed: 3,
      completedKappaTimestamps: daysAgo(2, 5),
    });
    expect(buildKappaProjection(progress, copy)).toEqual({
      confidence: 'high',
      daysRemaining: 0,
      detail: 'page.profile.kappa_done_detail|{"days":"#3","total":"#3"}',
      etaTimestamp: NOW - 2 * DAY_MS,
      headline: 'page.profile.kappa_done|Kappa complete in this mode',
      state: 'completed',
    });
    expect(progress.criticalPathFloor).not.toHaveBeenCalled();
  });
  it('reports completion without a span when fewer than two completions are timestamped', () => {
    const projection = buildKappaProjection(
      kappaProgress({ total: 2, completed: 3, completedKappaTimestamps: daysAgo(1) }),
      copy
    );
    expect(projection).toEqual({
      confidence: 'high',
      daysRemaining: 0,
      detail: 'page.profile.kappa_done_detail_simple|All Kappa tasks are complete in this profile.',
      etaTimestamp: null,
      headline: 'page.profile.kappa_done|Kappa complete in this mode',
      state: 'completed',
    });
  });
  it('projects from the Kappa completion pace when enough Kappa tasks are timestamped', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(buildKappaProjection(kappaProgress(), copy)).toEqual({
      confidence: 'low',
      daysRemaining: 5,
      detail: 'page.profile.kappa_projected_detail|{"sample_count":"#4","sample_days":"#3"}',
      etaTimestamp: NOW + 5 * DAY_MS,
      headline: 'page.profile.kappa_projected_headline|{"days_remaining":"#5"}',
      state: 'projected',
    });
  });
  it('waits for the remaining task chain when it outlasts the pace estimate', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const progress = kappaProgress({ criticalPathFloor: vi.fn(() => 9) });
    const projection = buildKappaProjection(progress, copy);
    expect(projection.daysRemaining).toBe(9);
    expect(projection.etaTimestamp).toBe(NOW + 9 * DAY_MS);
    expect(projection.detail).toBe(
      'page.profile.kappa_projected_detail|{"sample_count":"#4","sample_days":"#3"} ' +
        'page.profile.kappa_floor_note|{"critical_path_floor":"#9"}'
    );
    expect(progress.criticalPathFloor).toHaveBeenCalledOnce();
  });
  it('dampens the pace of a sample shorter than three days', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const projection = buildKappaProjection(
      kappaProgress({
        total: 7,
        completed: 3,
        completedKappaTimestamps: [NOW - 3 * HOUR_MS, NOW - 2 * HOUR_MS, NOW - HOUR_MS],
        criticalPathFloor: () => 0,
      }),
      copy
    );
    expect(projection.daysRemaining).toBe(4);
    expect(projection.detail).toBe(
      'page.profile.kappa_projected_detail|{"sample_count":"#3","sample_days":"#1"}'
    );
  });
  it('falls back to every completion since the first progress for the pace sample', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const projection = buildKappaProjection(
      kappaProgress({
        total: 5,
        completed: 1,
        completedKappaTimestamps: daysAgo(1),
        completedTaskTimestamps: daysAgo(5, 3, 1),
        firstProgressTimestamp: NOW - 6 * DAY_MS,
        criticalPathFloor: () => 0,
      }),
      copy
    );
    expect(projection).toMatchObject({
      confidence: 'low',
      daysRemaining: 8,
      detail: 'page.profile.kappa_projected_detail|{"sample_count":"#3","sample_days":"#6"}',
      etaTimestamp: NOW + 8 * DAY_MS,
      state: 'projected',
    });
  });
  it.each([
    ['no first progress', { completedTaskTimestamps: daysAgo(3, 2, 1) }],
    [
      'too few completions',
      { completedTaskTimestamps: daysAgo(2, 1), firstProgressTimestamp: NOW },
    ],
  ])('asks for more history with %s', (_label, overrides) => {
    const progress = kappaProgress({ completedKappaTimestamps: daysAgo(2, 1), ...overrides });
    expect(buildKappaProjection(progress, copy)).toEqual(insufficientHistory);
    expect(progress.criticalPathFloor).not.toHaveBeenCalled();
  });
});
describe('kappaEtaSnapshotLine', () => {
  const formatDate = (timestamp: number | null) => `date:${timestamp}`;
  const projection = (overrides: Partial<KappaProjection>): KappaProjection => ({
    ...insufficientHistory,
    ...overrides,
  });
  it('names the projected days and finish date', () => {
    expect(
      kappaEtaSnapshotLine(
        projection({ state: 'projected', daysRemaining: 5, etaTimestamp: 42 }),
        copy.formatNumber,
        formatDate
      )
    ).toBe('Kappa ETA: ~#5 days (date:42)');
  });
  it('reports completion and missing history', () => {
    expect(
      kappaEtaSnapshotLine(projection({ state: 'completed' }), copy.formatNumber, formatDate)
    ).toBe('Kappa ETA: Complete');
    expect(kappaEtaSnapshotLine(projection({}), copy.formatNumber, formatDate)).toBe(
      'Kappa ETA: Insufficient history'
    );
    expect(
      kappaEtaSnapshotLine(
        projection({ state: 'projected', daysRemaining: 0 }),
        copy.formatNumber,
        formatDate
      )
    ).toBe('Kappa ETA: Insufficient history');
  });
});
