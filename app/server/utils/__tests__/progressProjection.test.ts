import { describe, expect, it } from 'vitest';
import {
  applyTaskFailureSources,
  buildTaskFailureSourcesMap,
  hasTaskCompletions,
  projectStoryReadModel,
  projectTeamMemberProfiles,
  sanitizeSharedProfileProgress,
  type JsonTaskFailureMetadata,
  type SanitizedProgressData,
} from '@/server/utils/progressProjection';
import { sanitizeTraderMap } from '@/utils/progressSanitizers';
import type { StoryChapter } from '@/types/tarkov';
const ACHIEVEMENT_ID = 'a'.repeat(24);
const LOCKED_ACHIEVEMENT_ID = 'b'.repeat(24);
const apiTasks = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `task-${index}`, state: 'completed' }));
const withCompletions = (
  taskCompletions: NonNullable<SanitizedProgressData['taskCompletions']>
): SanitizedProgressData & { taskCompletions: typeof taskCompletions } => ({
  level: 10,
  taskCompletions,
});
describe('sanitizeSharedProfileProgress', () => {
  it.each([null, undefined, 'progress', ['level'], 4])('returns null for %j', (value) => {
    expect(sanitizeSharedProfileProgress(value, { includeDisplayName: true })).toBeNull();
  });
  it('keeps every supported field in response order', () => {
    const traders = { prapor: { level: 3, reputation: 0.25 } };
    const result = sanitizeSharedProfileProgress(
      {
        lastApiUpdate: { id: 'update', at: 99.9, source: 'api', tasks: apiTasks(1) },
        taskAvailability: {},
        storyChapters: { chapter: { complete: true } },
        prestigeLevel: 2.7,
        skillOffsets: { strength: -1 },
        skills: { strength: 3 },
        traders,
        hideoutModules: { module: { complete: true, timestamp: 4.5 } },
        hideoutParts: { part: { count: 2 } },
        taskObjectives: { objective: { complete: false, count: 1.9 } },
        taskCompletions: { task: { complete: true, timestamp: 7 } },
        pmcFaction: 'BEAR',
        level: 31.8,
        displayName: '  Rat One  ',
        achievements: {
          [ACHIEVEMENT_ID]: { complete: true, timestamp: 5 },
          [LOCKED_ACHIEVEMENT_ID]: { complete: false, timestamp: 6 },
        },
        email: 'private@example.com',
      },
      { includeDisplayName: true }
    );
    expect(result).toEqual({
      achievements: { [ACHIEVEMENT_ID]: { complete: true, timestamp: 5 } },
      displayName: 'Rat One',
      level: 31,
      pmcFaction: 'BEAR',
      taskCompletions: { task: { complete: true, timestamp: 7 } },
      taskObjectives: { objective: { complete: false, count: 1 } },
      hideoutParts: { part: { count: 2 } },
      hideoutModules: { module: { complete: true, timestamp: 4 } },
      traders: sanitizeTraderMap(traders),
      skills: { strength: 3 },
      skillOffsets: { strength: -1 },
      prestigeLevel: 2,
      storyChapters: { chapter: { complete: true } },
      lastApiUpdate: { id: 'update', at: 99, source: 'api', tasks: apiTasks(1) },
    });
    expect(Object.keys(result ?? {})).toEqual([
      'achievements',
      'displayName',
      'level',
      'pmcFaction',
      'taskCompletions',
      'taskObjectives',
      'hideoutParts',
      'hideoutModules',
      'traders',
      'skills',
      'skillOffsets',
      'prestigeLevel',
      'storyChapters',
      'lastApiUpdate',
    ]);
  });
  it('omits unset, empty, and invalid fields', () => {
    expect(
      sanitizeSharedProfileProgress(
        {
          achievements: { [LOCKED_ACHIEVEMENT_ID]: { complete: false, timestamp: 6 } },
          displayName: '   ',
          level: '12',
          pmcFaction: 'bear',
          prestigeLevel: Number.NaN,
          skills: { strength: 'high' },
          taskCompletions: {},
          lastApiUpdate: 'update',
        },
        { includeDisplayName: true }
      )
    ).toEqual({});
  });
  it('drops the display name unless it may be shown', () => {
    const value = { displayName: 'Rat One', pmcFaction: 'USEC' };
    expect(sanitizeSharedProfileProgress(value, { includeDisplayName: false })).toEqual({
      pmcFaction: 'USEC',
    });
  });
  it.each([
    [0.4, 1, 0],
    [-3, 1, 0],
    [9, 9, 6],
    [-1.5, 1, 0],
  ])('clamps level and prestige %d', (raw, level, prestigeLevel) => {
    expect(
      sanitizeSharedProfileProgress(
        { level: raw, prestigeLevel: raw },
        { includeDisplayName: false }
      )
    ).toEqual({ level, prestigeLevel });
  });
  it('caps API task updates and records the original count', () => {
    const result = sanitizeSharedProfileProgress(
      { lastApiUpdate: { id: ' update ', at: -5, source: 'api', tasks: apiTasks(21) } },
      { includeDisplayName: false }
    );
    expect(result?.lastApiUpdate).toEqual({
      id: 'update',
      at: 0,
      source: 'api',
      tasks: apiTasks(20),
      taskCount: 21,
    });
  });
  it('keeps API update metadata without a task list', () => {
    const result = sanitizeSharedProfileProgress(
      { lastApiUpdate: { id: 'update', at: 5, source: 'api', tasks: 'all' } },
      { includeDisplayName: false }
    );
    expect(result?.lastApiUpdate).toEqual({ id: 'update', at: 5, source: 'api' });
  });
  it('cleans API task update ids and drops unsupported entries', () => {
    const result = sanitizeSharedProfileProgress(
      {
        lastApiUpdate: {
          id: 'update',
          at: 5,
          source: 'api',
          tasks: [{ id: '  kept  ', state: 'active' }, { id: 'queued', state: 'queued' }, 'raw'],
        },
      },
      { includeDisplayName: false }
    );
    expect(result?.lastApiUpdate?.tasks).toEqual([{ id: 'kept', state: 'active' }]);
  });
  it.each([
    { id: 'update', at: 5, source: 'device' },
    { id: '   ', at: 5, source: 'api' },
    { id: 'update', at: Number.POSITIVE_INFINITY, source: 'api' },
    { at: 5, source: 'api' },
  ])('drops API update metadata %j', (lastApiUpdate) => {
    expect(sanitizeSharedProfileProgress({ lastApiUpdate }, { includeDisplayName: false })).toEqual(
      {}
    );
  });
});
describe('projectStoryReadModel', () => {
  const chapters = [
    {
      id: 'tour',
      name: 'Tour',
      normalizedName: 'tour',
      wikiLink: '',
      order: 1,
      objectives: { intro: { id: 'intro', completionPolicy: 'tutorial' } },
    },
  ] as unknown as StoryChapter[];
  it('adds automatic story objectives to recorded progress', () => {
    expect(projectStoryReadModel({ level: 3 }, chapters)).toEqual({
      level: 3,
      storyChapters: { tour: { objectives: { intro: { complete: true } } } },
    });
  });
  it('creates the read model when only automatic objectives exist', () => {
    expect(projectStoryReadModel(null, chapters)).toEqual({
      storyChapters: { tour: { objectives: { intro: { complete: true } } } },
    });
  });
  it('keeps missing progress missing when there is nothing to project', () => {
    expect(projectStoryReadModel(null, [])).toBeNull();
  });
});
describe('buildTaskFailureSourcesMap', () => {
  const taskStatus = (task: string | null, status: unknown) => ({
    type: 'taskStatus',
    task,
    status: status as string[],
  });
  it('maps each target to the completed sources that fail it', () => {
    const tasks: JsonTaskFailureMetadata[] = [
      {
        id: ' target ',
        failConditions: [
          taskStatus(' source-a ', ['Complete']),
          taskStatus('source-b', ['failed', 'completed']),
          taskStatus('source-a', ['complete']),
          taskStatus('source-c', ['failed']),
          taskStatus('   ', ['complete']),
          taskStatus(null, ['complete']),
          taskStatus('source-d', 'complete'),
          { type: 'visit', task: 'source-e', status: ['complete'] },
          null as unknown as { type: string },
        ],
      },
      { id: 'target', failConditions: [taskStatus('source-f', ['complete'])] },
      { id: 'other', failConditions: [taskStatus('source-b', ['complete'])] },
    ];
    expect(buildTaskFailureSourcesMap(tasks)).toEqual({
      target: ['source-a', 'source-b', 'source-f'],
      other: ['source-b'],
    });
  });
  it('caps task ids at 128 characters', () => {
    const id = 'x'.repeat(130);
    expect(
      buildTaskFailureSourcesMap([{ id, failConditions: [taskStatus(id, ['complete'])] }])
    ).toEqual({ ['x'.repeat(128)]: ['x'.repeat(128)] });
  });
  it('skips tasks without an id or a failing source', () => {
    expect(
      buildTaskFailureSourcesMap([
        { id: '  ', failConditions: [taskStatus('source', ['complete'])] },
        { failConditions: [taskStatus('source', ['complete'])] },
        { id: 'no-conditions', failConditions: null },
        { id: 'not-a-list', failConditions: {} as never },
        { id: 'failed-only', failConditions: [taskStatus('source', ['failed'])] },
      ])
    ).toEqual({});
  });
});
describe('hasTaskCompletions', () => {
  it.each([
    [null, false],
    [{}, false],
    [{ taskCompletions: {} }, false],
    [{ taskCompletions: { task: { complete: true } } }, true],
  ])('detects task completions in %j', (value, expected) => {
    expect(hasTaskCompletions(value)).toBe(expected);
  });
});
describe('applyTaskFailureSources', () => {
  it('returns the same progress without failure metadata', () => {
    const progress = withCompletions({ source: { complete: true } });
    expect(applyTaskFailureSources(progress, null)).toBe(progress);
    expect(applyTaskFailureSources(progress, {})).toBe(progress);
  });
  it('fails an open target once a source is completed', () => {
    const progress = withCompletions({
      target: { active: true, complete: false, failed: false },
      source: { complete: true, failed: false, timestamp: 2000 },
    });
    const result = applyTaskFailureSources(progress, { target: ['source'] });
    expect(result).toEqual({
      level: 10,
      taskCompletions: {
        target: { active: false, complete: true, failed: true, timestamp: 2000 },
        source: { complete: true, failed: false, timestamp: 2000 },
      },
    });
    expect(progress.taskCompletions.target).toEqual({
      active: true,
      complete: false,
      failed: false,
    });
  });
  it('creates a failed entry for a target without recorded progress', () => {
    const result = applyTaskFailureSources(withCompletions({ source: { complete: true } }), {
      target: ['missing', 'source'],
    });
    expect(result.taskCompletions?.target).toEqual({
      active: false,
      complete: true,
      failed: true,
    });
  });
  it('keeps the target timestamp and uses the first completed source', () => {
    const result = applyTaskFailureSources(
      withCompletions({
        target: { complete: false, timestamp: 50 },
        first: { complete: true, timestamp: 10 },
        second: { complete: true, timestamp: 20 },
      }),
      { target: ['first', 'second'] }
    );
    expect(result.taskCompletions?.target).toEqual({
      active: false,
      complete: true,
      failed: true,
      timestamp: 50,
    });
    const fromSecond = applyTaskFailureSources(
      withCompletions({ second: { complete: true, timestamp: 20 } }),
      { target: ['first', 'second'] }
    );
    expect(fromSecond.taskCompletions?.target?.timestamp).toBe(20);
  });
  it.each([
    ['finished at the same time', 100, 100, true],
    ['finished after the source', 150, 100, true],
    ['finished before the source', 50, 100, false],
    ['has no completion time', undefined, 100, false],
    ['has a source without a completion time', 100, undefined, false],
  ])(
    'fails a completed target only when it %s',
    (_label, targetTimestamp, sourceTimestamp, fails) => {
      const progress = withCompletions({
        target: { complete: true, timestamp: targetTimestamp },
        source: { complete: true, timestamp: sourceTimestamp },
      });
      const result = applyTaskFailureSources(progress, { target: ['source'] });
      expect(result === progress).toBe(!fails);
      expect(result.taskCompletions?.target?.failed === true).toBe(fails);
    }
  );
  it.each([
    ['the target already failed', { complete: true, failed: true }, { complete: true }],
    ['the source is incomplete', { complete: false }, { complete: false }],
    ['the source failed', { complete: false }, { complete: true, failed: true }],
  ])('leaves progress unchanged when %s', (_label, target, source) => {
    const progress = withCompletions({ target, source });
    expect(applyTaskFailureSources(progress, { target: ['source'], other: [] })).toBe(progress);
  });
  it('stops a task failed earlier from failing later targets', () => {
    const result = applyTaskFailureSources(
      withCompletions({
        root: { complete: true },
        branch: { complete: false },
        leaf: { complete: false },
      }),
      { branch: ['root'], leaf: ['branch'] }
    );
    expect(result.taskCompletions?.branch?.failed).toBe(true);
    expect(result.taskCompletions?.leaf).toEqual({ complete: false });
  });
});
describe('projectTeamMemberProfiles', () => {
  it('projects summary rows with edition defaults', () => {
    const editions = new Map<string, unknown>([
      ['one', 3.9],
      ['two', Number.NaN],
      ['three', '4'],
    ]);
    expect(
      projectTeamMemberProfiles(
        [
          {
            user_id: 'one',
            display_name: `  ${'n'.repeat(70)} `,
            level: 15.7,
            tasks_completed: 9.2,
          },
          { user_id: 'two', display_name: '   ', level: 0, tasks_completed: -4 },
          { user_id: 'three', display_name: 7, level: '12', tasks_completed: null },
          { user_id: 'four' },
        ],
        'pve',
        editions
      )
    ).toEqual({
      one: {
        displayName: 'n'.repeat(64),
        gameEdition: 3,
        gameMode: 'pve',
        level: 15,
        tasksCompleted: 9,
      },
      two: { displayName: null, gameEdition: 1, gameMode: 'pve', level: 1, tasksCompleted: 0 },
      three: {
        displayName: null,
        gameEdition: 1,
        gameMode: 'pve',
        level: null,
        tasksCompleted: null,
      },
      four: {
        displayName: null,
        gameEdition: 1,
        gameMode: 'pve',
        level: null,
        tasksCompleted: null,
      },
    });
  });
  it('lets a later row for the same member replace an earlier one', () => {
    const profiles = projectTeamMemberProfiles(
      [
        { user_id: 'one', level: 1 },
        { user_id: 'two', level: 2 },
        { user_id: 'one', level: 3 },
      ],
      'pvp',
      new Map([['one', 0]])
    );
    expect(Object.keys(profiles)).toEqual(['one', 'two']);
    expect(profiles.one).toMatchObject({ gameEdition: 1, level: 3 });
  });
});
