import { describe, expect, it } from 'vitest';
import {
  buildHideoutModuleLabelById,
  buildHideoutPartLabelById,
  buildObjectiveMetaById,
  buildTimelineEvents,
  dailyActivity,
  groupedActivity,
} from '@/features/profile/profileTimeline';
import type { HideoutStation, NeededItemHideoutModule, Task } from '@/types/tarkov';
const t = (key: string, value: string | Record<string, string>) =>
  typeof value === 'string' ? `${key}|${value}` : `${key}|${JSON.stringify(value)}`;
const MS = 1_700_000_000_000;
const emptySources = {
  tasks: [],
  taskCompletions: {},
  objectiveCompletions: {},
  objectiveMetaById: new Map(),
  hideoutModuleCompletions: {},
  hideoutModuleLabelById: new Map(),
  hideoutPartCompletions: {},
  hideoutPartLabelById: new Map(),
};
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  name: `Task ${id}`,
  trader: { id: 'prapor', name: 'Prapor' },
  ...extra,
});
const station = (extra: Partial<HideoutStation>): HideoutStation =>
  ({ id: 'station', name: 'Generator', levels: [], ...extra }) as HideoutStation;
const requirement = (id: string, item: Record<string, string> | undefined) =>
  ({ id, item }) as unknown as NeededItemHideoutModule;
describe('buildTimelineEvents', () => {
  it('returns no events without timestamped progress', () => {
    expect(buildTimelineEvents(emptySources, t)).toEqual([]);
  });
  it('turns completed and failed tasks into events and skips undated or open records', () => {
    const events = buildTimelineEvents(
      {
        ...emptySources,
        tasks: [
          task('done'),
          task('unnamed', { name: '', trader: { id: 'x', name: '' } }),
          task('failed'),
          task('both'),
          task('legacy'),
          task('undated'),
          task('zero'),
          task('active'),
          task('missing'),
        ],
        taskCompletions: {
          done: { complete: true, timestamp: 1_700_000_000 },
          unnamed: { complete: true, timestamp: MS - 1 },
          failed: { failed: true, timestamp: MS - 2 },
          both: { complete: true, failed: true, timestamp: MS - 3 },
          legacy: true,
          undated: { complete: true },
          zero: { complete: true, timestamp: 0.0001 },
          active: { active: true, timestamp: MS },
        },
      },
      t
    );
    expect(events).toEqual([
      {
        key: 'task:done',
        icon: 'i-mdi-checkbox-marked-circle-outline',
        subtitle: 'Prapor',
        timestamp: MS,
        title: 'Task done',
        tone: 'success',
      },
      {
        key: 'task:unnamed',
        icon: 'i-mdi-checkbox-marked-circle-outline',
        subtitle: 'page.profile.timeline_task|Task completion',
        timestamp: MS - 1,
        title: 'common.task|Task',
        tone: 'success',
      },
      {
        key: 'task-failed:failed',
        icon: 'i-mdi-close-circle-outline',
        subtitle: 'page.profile.timeline_failed|Task branch failed',
        timestamp: MS - 2,
        title: 'Task failed',
        tone: 'error',
      },
      {
        key: 'task-failed:both',
        icon: 'i-mdi-close-circle-outline',
        subtitle: 'page.profile.timeline_failed|Task branch failed',
        timestamp: MS - 3,
        title: 'Task both',
        tone: 'error',
      },
    ]);
  });
  it('uses the fallback subtitle for a completed task without a trader', () => {
    const [event] = buildTimelineEvents(
      {
        ...emptySources,
        tasks: [task('solo', { trader: undefined })],
        taskCompletions: { solo: { complete: true, timestamp: MS } },
      },
      t
    );
    expect(event?.subtitle).toBe('page.profile.timeline_task|Task completion');
  });
  it('adds completed objectives that belong to the counted tasks', () => {
    const events = buildTimelineEvents(
      {
        ...emptySources,
        objectiveCompletions: {
          known: { complete: true, timestamp: MS },
          unknown: { complete: true, timestamp: MS },
          open: { complete: false, timestamp: MS },
          undated: { complete: true },
          missing: undefined,
        },
        objectiveMetaById: new Map([
          ['known', { description: 'Find the item', taskName: 'Debut' }],
          ['open', { description: 'Open', taskName: 'Debut' }],
          ['undated', { description: 'Undated', taskName: 'Debut' }],
        ]),
      },
      t
    );
    expect(events).toEqual([
      {
        key: 'objective:known',
        icon: 'i-mdi-bullseye-arrow',
        subtitle: 'Debut',
        timestamp: MS,
        title: 'Find the item',
        tone: 'info',
      },
    ]);
  });
  it('labels hideout modules and parts, falling back for unknown IDs', () => {
    const events = buildTimelineEvents(
      {
        ...emptySources,
        hideoutModuleCompletions: {
          known: { complete: true, timestamp: MS },
          unknown: { complete: true, timestamp: MS - 1 },
          open: { complete: false, timestamp: MS },
        },
        hideoutModuleLabelById: new Map([['known', 'Generator Lv.1']]),
        hideoutPartCompletions: {
          known: { complete: true, timestamp: MS - 2 },
          unknown: { complete: true, timestamp: MS - 3 },
          undated: { complete: true },
        },
        hideoutPartLabelById: new Map([['known', 'Bolts']]),
      },
      t
    );
    expect(events).toEqual([
      {
        key: 'hideout-module:known',
        icon: 'i-mdi-home-city-outline',
        subtitle: 'page.profile.timeline_hideout|Hideout module completed',
        timestamp: MS,
        title: 'Generator Lv.1',
        tone: 'primary',
      },
      {
        key: 'hideout-module:unknown',
        icon: 'i-mdi-home-city-outline',
        subtitle: 'page.profile.timeline_hideout|Hideout module completed',
        timestamp: MS - 1,
        title: 'page.profile.hideout_module_fallback|Hideout upgrade',
        tone: 'primary',
      },
      {
        key: 'hideout-part:known',
        icon: 'i-mdi-hammer-screwdriver',
        subtitle: 'page.profile.timeline_hideout_item|Hideout materials delivered',
        timestamp: MS - 2,
        title: 'Bolts',
        tone: 'primary',
      },
      {
        key: 'hideout-part:unknown',
        icon: 'i-mdi-hammer-screwdriver',
        subtitle: 'page.profile.timeline_hideout_item|Hideout materials delivered',
        timestamp: MS - 3,
        title: 'page.profile.hideout_item_fallback|Hideout item',
        tone: 'primary',
      },
    ]);
  });
  it('orders events newest first and keeps source order for equal timestamps', () => {
    const events = buildTimelineEvents(
      {
        tasks: [task('older'), task('tie-b'), task('tie-a')],
        taskCompletions: {
          older: { complete: true, timestamp: MS - 10 },
          'tie-b': { complete: true, timestamp: MS },
          'tie-a': { complete: true, timestamp: MS },
        },
        objectiveCompletions: { objective: { complete: true, timestamp: MS } },
        objectiveMetaById: new Map([['objective', { description: 'Obj', taskName: 'Task' }]]),
        hideoutModuleCompletions: { module: { complete: true, timestamp: MS } },
        hideoutModuleLabelById: new Map(),
        hideoutPartCompletions: {
          part: { complete: true, timestamp: MS },
          newest: { complete: true, timestamp: MS + 5 },
        },
        hideoutPartLabelById: new Map(),
      },
      t
    );
    expect(events.map((event) => event.key)).toEqual([
      'hideout-part:newest',
      'task:tie-b',
      'task:tie-a',
      'objective:objective',
      'hideout-module:module',
      'hideout-part:part',
      'task:older',
    ]);
  });
});
describe('buildObjectiveMetaById', () => {
  it('maps objective text to task names with fallbacks', () => {
    const lookup = buildObjectiveMetaById(
      [
        task('named', { objectives: [{ id: 'a', description: 'Kill' }, { id: 'b' }] }),
        task('unnamed', { name: '', objectives: [{ id: 'c', description: 'Find' }] }),
        task('no-objectives', { objectives: undefined }),
      ],
      t
    );
    expect([...lookup]).toEqual([
      ['a', { description: 'Kill', taskName: 'Task named' }],
      ['b', { description: 'common.objective|Objective', taskName: 'Task named' }],
      ['c', { description: 'Find', taskName: 'common.task|Task' }],
    ]);
  });
  it('skips objectives without an ID and lets a later task win a shared ID', () => {
    const lookup = buildObjectiveMetaById(
      [
        task('first', { objectives: [{ id: 'shared', description: 'First' }, { id: '' }] }),
        task('second', { objectives: [{ id: 'shared', description: 'Second' }] }),
      ],
      t
    );
    expect([...lookup]).toEqual([['shared', { description: 'Second', taskName: 'Task second' }]]);
  });
});
describe('buildHideoutModuleLabelById', () => {
  it('labels every station level and falls back for unnamed stations', () => {
    const lookup = buildHideoutModuleLabelById(
      [
        station({
          levels: [
            { id: 'g1', level: 1 },
            { id: '', level: 2 },
          ] as HideoutStation['levels'],
        }),
        station({ name: '', levels: [{ id: 'w1', level: 3 }] as HideoutStation['levels'] }),
        station({ levels: undefined as unknown as HideoutStation['levels'] }),
      ],
      t
    );
    expect([...lookup]).toEqual([
      ['g1', 'Generator Lv.1'],
      ['w1', 'common.hideout|Hideout Lv.3'],
    ]);
  });
  it('returns an empty lookup while the station catalog is unavailable', () => {
    expect(buildHideoutModuleLabelById(undefined, t).size).toBe(0);
  });
});
describe('buildHideoutPartLabelById', () => {
  it('prefers the item name, then the short name, then the fallback', () => {
    const lookup = buildHideoutPartLabelById(
      [
        requirement('named', { name: 'Bolts', shortName: 'B' }),
        requirement('short', { name: '', shortName: 'Nuts' }),
        requirement('blank', {}),
        requirement('missing', undefined),
      ],
      t
    );
    expect([...lookup]).toEqual([
      ['named', 'Bolts'],
      ['short', 'Nuts'],
      ['blank', 'page.profile.hideout_item_fallback|Hideout item'],
      ['missing', 'page.profile.hideout_item_fallback|Hideout item'],
    ]);
  });
  it('keeps the first requirement for an ID and skips requirements without one', () => {
    const lookup = buildHideoutPartLabelById(
      [
        requirement('part', { name: 'First' }),
        requirement('part', { name: 'Second' }),
        requirement('', { name: 'No ID' }),
      ],
      t
    );
    expect([...lookup]).toEqual([['part', 'First']]);
  });
});
it('groups a shared objective only under the last completed task in catalog order', () => {
  const tasks = [
    task('first', { objectives: [{ id: 'shared' }] }),
    task('second', { objectives: [{ id: 'shared' }] }),
  ];
  const events = buildTimelineEvents(
    {
      ...emptySources,
      tasks,
      taskCompletions: {
        first: { complete: true, timestamp: MS },
        second: { complete: true, timestamp: MS - 1 },
      },
      objectiveMetaById: buildObjectiveMetaById(tasks, t),
      objectiveCompletions: { shared: { complete: true, timestamp: MS - 2 } },
    },
    t
  );
  expect(groupedActivity(events, tasks)).toMatchObject([
    { key: 'task:first', children: [] },
    { key: 'task:second', children: [{ key: 'objective:shared' }] },
  ]);
});
it('groups completed tasks without moving earlier objectives to the task completion day', () => {
  const tasks = [
    task('done', { objectives: [{ id: 'a' }] as Task['objectives'] }),
    task('open', { objectives: [{ id: 'b' }] as Task['objectives'] }),
  ];
  const now = new Date(2026, 11, 17, 12).getTime();
  const yesterday = new Date(2026, 11, 16, 12).getTime();
  const events = buildTimelineEvents(
    {
      ...emptySources,
      tasks,
      taskCompletions: { done: { complete: true, timestamp: now } },
      objectiveMetaById: buildObjectiveMetaById(tasks, t),
      objectiveCompletions: {
        a: { complete: true, timestamp: yesterday },
        b: { complete: true, timestamp: now },
      },
    },
    t
  );
  const rows = groupedActivity(events, tasks);
  expect(rows.map((row) => row.key)).toEqual(['task:done', 'objective:b']);
  expect(rows[0]?.children?.[0]?.key).toBe('objective:a');
  const days = dailyActivity(events, now);
  expect(days).toHaveLength(14);
  expect(days.at(-2)).toMatchObject({ tasks: 0, objectives: 1 });
  expect(days.at(-1)).toMatchObject({ tasks: 1, objectives: 1 });
});
