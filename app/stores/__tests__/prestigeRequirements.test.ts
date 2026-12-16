import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPrestigeRequirementRows,
  summarizePrestigeRequirementRows,
} from '@/stores/tarkov/prestige';
import { logger } from '@/utils/logger';
import type { UserProgressData } from '@/stores/progressState';
import type {
  GameEdition,
  HideoutStation,
  PrestigeLevel,
  StoryChapter,
  Task,
  TaskObjective,
} from '@/types/tarkov';
const createProgressData = (): UserProgressData => ({
  apiUpdateHistory: [],
  displayName: null,
  hideoutModules: {},
  hideoutParts: {},
  level: 1,
  pmcFaction: 'USEC',
  prestigeLevel: 0,
  progressEpoch: 0,
  skillOffsets: {},
  skills: {},
  storyChapters: {},
  taskCompletions: {},
  taskObjectives: {},
  traders: {},
});
const edition: Pick<GameEdition, 'defaultCultistCircleLevel' | 'defaultStashLevel'> = {
  defaultCultistCircleLevel: 0,
  defaultStashLevel: 0,
};
const hideoutStations: HideoutStation[] = [];
const createPrestigeLevel = (
  prestigeLevel: number,
  conditions: TaskObjective[]
): PrestigeLevel => ({
  conditions,
  id: `prestige-${prestigeLevel}`,
  level: prestigeLevel,
  prestigeLevel,
});
describe('buildPrestigeRequirementRows', () => {
  it('falls back to the wiki player level requirement when prestige metadata is incomplete', () => {
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(1, [
          {
            type: 'playerLevel',
            id: 'player-level',
          },
        ]),
      ],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.kind === 'playerLevel')).toMatchObject({
      currentValue: 1,
      requiredValue: 47,
      source: 'wiki',
      status: 'unmet',
    });
  });
  it('injects the wiki player level requirement when a stale prestige payload omits it entirely', () => {
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [createPrestigeLevel(1, [])],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.kind === 'playerLevel')).toMatchObject({
      currentValue: 1,
      requiredValue: 47,
      source: 'wiki',
      status: 'unmet',
    });
  });
  it('supplements prestige 5 with overlay New Beginning and manual Ticket from Tarkov checks', () => {
    const pvpProgress = createProgressData();
    const tasks: Task[] = [
      {
        id: 'new_beginning_prestige_5',
        name: 'New Beginning',
        wikiLink: 'https://escapefromtarkov.fandom.com/wiki/New_Beginning_(Prestige_5)',
      },
    ];
    const storyChapters: StoryChapter[] = [
      {
        id: 'tour',
        name: 'Tour',
        normalizedName: 'tour',
        order: 1,
        wikiLink: 'https://example.com/tour',
      },
      {
        id: 'they-are-already-here',
        name: 'They Are Already Here',
        normalizedName: 'they-are-already-here',
        order: 2,
        wikiLink: 'https://example.com/they-are-already-here',
      },
    ];
    const prestigeLevels = [
      createPrestigeLevel(5, [
        {
          type: 'playerLevel',
          id: 'player-level',
          playerLevel: 47,
        },
        {
          type: 'taskStatus',
          id: 'collector',
          task: {
            id: 'collector',
            name: 'Collector',
          },
        },
        {
          type: 'haveItem',
          count: 20000000,
          id: 'roubles',
          items: [
            {
              id: 'roubles',
              name: 'Roubles',
            },
          ],
        },
      ]),
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 4,
      edition,
      hideoutStations,
      prestigeLevels,
      modeProgress: pvpProgress,
      storyChapters,
      tasks,
    });
    expect(rows.find((row) => row.id === 'task:new_beginning_prestige_5')).toMatchObject({
      source: 'overlay',
      status: 'unmet',
      taskRole: 'newBeginning',
      tracked: true,
    });
    expect(rows.find((row) => row.name === '20,000,000 Roubles')).toMatchObject({
      source: 'tarkov.dev',
      status: 'manual',
      tracked: false,
    });
    expect(rows.find((row) => row.name === '1 Ticket from Tarkov')).toMatchObject({
      source: 'wiki',
      status: 'manual',
      tracked: false,
    });
    expect(rows.find((row) => row.name === 'Tour')).toBeUndefined();
    expect(rows.filter((row) => row.kind === 'storyChapter')).toEqual([]);
  });
  it('uses the prestige 6 story chapter rule and marks ready state from tracked rows only', () => {
    const pvpProgress = createProgressData();
    pvpProgress.level = 47;
    pvpProgress.taskCompletions = {
      new_beginning_prestige_6: {
        complete: true,
        failed: false,
      },
    };
    pvpProgress.storyChapters = {
      'the-ticket': {
        complete: true,
      },
    };
    const tasks: Task[] = [
      {
        id: 'new_beginning_prestige_6',
        name: 'New Beginning',
        wikiLink: 'https://escapefromtarkov.fandom.com/wiki/New_Beginning_(Prestige_6)',
      },
    ];
    const storyChapters: StoryChapter[] = [
      {
        id: 'tour',
        name: 'Tour',
        normalizedName: 'tour',
        order: 1,
        wikiLink: 'https://example.com/tour',
      },
      {
        id: 'the-ticket',
        name: 'The Ticket',
        normalizedName: 'the-ticket',
        order: 2,
        wikiLink: 'https://example.com/the-ticket',
      },
    ];
    const prestigeLevels = [
      createPrestigeLevel(6, [
        {
          type: 'playerLevel',
          id: 'player-level',
          playerLevel: 47,
        },
      ]),
    ];
    prestigeLevels[0]!.storyRequirements = [
      {
        type: 'storyChapterStatus',
        storyChapter: 'the-ticket',
        name: '',
        status: ['complete'],
      },
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 5,
      edition,
      hideoutStations,
      prestigeLevels,
      modeProgress: pvpProgress,
      storyChapters,
      tasks,
    });
    const summary = summarizePrestigeRequirementRows(rows);
    expect(rows.find((row) => row.name === 'The Ticket')).toMatchObject({
      kind: 'storyChapter',
      source: 'overlay',
      status: 'met',
    });
    expect(rows.find((row) => row.name === 'Tour')).toBeUndefined();
    expect(summary.allTrackedMet).toBe(true);
    expect(summary.manualCount).toBe(0);
  });
  it('maps task objective item rows from the first accepted item only', () => {
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(1, [
          {
            type: 'playerLevel',
            id: 'player-level',
            playerLevel: 47,
          },
          {
            type: 'haveItem',
            count: 3,
            id: 'item-objective',
            items: [
              {
                id: 'gas-analyzer',
                name: 'Gas analyzer',
                wikiLink: 'https://example.com/gas-analyzer',
              },
            ],
          },
        ]),
      ],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.id === 'item:Gas analyzer:3')).toMatchObject({
      href: 'https://example.com/gas-analyzer',
      kind: 'item',
      name: '3 Gas analyzer',
      requiredValue: 3,
      source: 'tarkov.dev',
      status: 'manual',
      tracked: false,
    });
  });
  it('renders skill and hideout station requirement rows when configured', () => {
    const pvpProgress = createProgressData();
    pvpProgress.skillOffsets = { Vitality: 3 };
    const stations: HideoutStation[] = [
      {
        id: 'station1',
        name: 'Test Station',
        levels: [
          {
            id: 'station1-1',
            level: 1,
            constructionTime: 0,
            itemRequirements: [],
            stationLevelRequirements: [],
            skillRequirements: [],
            traderRequirements: [],
            crafts: [],
          },
        ],
      },
    ];
    pvpProgress.hideoutModules = { 'station1-1': { complete: true } };
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations: stations,
      prestigeLevels: [
        createPrestigeLevel(1, [
          {
            type: 'skill',
            id: 'skill-condition',
            skillLevel: {
              id: 'skill-1',
              name: 'Vitality',
              level: 5,
              skill: { id: 'Vitality', name: 'Vitality' },
            },
          },
          {
            type: 'hideoutStation',
            id: 'hideout-condition',
            hideoutStation: { id: 'station1', name: 'Test Station' },
            stationLevel: 2,
          },
        ]),
      ],
      modeProgress: pvpProgress,
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.kind === 'skill')).toMatchObject({
      currentValue: 3,
      id: 'skill:Vitality:5',
      kind: 'skill',
      name: 'Vitality',
      requiredValue: 5,
      source: 'tarkov.dev',
      status: 'unmet',
    });
    expect(rows.find((row) => row.kind === 'hideoutStation')).toMatchObject({
      currentValue: 1,
      id: 'hideout:station1:2',
      kind: 'hideoutStation',
      name: 'Test Station',
      requiredValue: 2,
      source: 'tarkov.dev',
      status: 'unmet',
    });
  });
  it('skips taskStatus, skill, and hideout conditions when required references are missing', () => {
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(1, [
          {
            type: 'taskStatus',
            id: 'no-task-id',
            task: { name: 'Missing id' },
          } as TaskObjective,
          {
            type: 'skill',
            id: 'no-skill-name',
            skillLevel: { id: 'skill-1', level: 5 },
          } as TaskObjective,
          {
            type: 'hideoutStation',
            id: 'no-station-id',
            hideoutStation: { name: 'Missing id' },
            stationLevel: 1,
          } as TaskObjective,
        ]),
      ],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows.some((row) => row.kind === 'task')).toBe(false);
    expect(rows.some((row) => row.kind === 'skill')).toBe(false);
    expect(rows.some((row) => row.kind === 'hideoutStation')).toBe(false);
    expect(rows.find((row) => row.kind === 'playerLevel')).toBeTruthy();
  });
  it.each(['findItem', 'giveItem', 'haveItem', 'plantItem', 'sellItem'])(
    'renders an item requirement row for the %s condition type',
    (conditionType) => {
      const rows = buildPrestigeRequirementRows({
        currentPrestigeLevel: 0,
        edition,
        hideoutStations,
        prestigeLevels: [
          createPrestigeLevel(1, [
            {
              type: conditionType,
              count: 2,
              id: 'item-objective',
              items: [{ id: 'bitcoin', name: 'Physical bitcoin' }],
            },
          ]),
        ],
        modeProgress: createProgressData(),
        storyChapters: [],
        tasks: [],
      });
      expect(rows.find((row) => row.id === 'item:Physical bitcoin:2')).toMatchObject({
        kind: 'item',
        name: '2 Physical bitcoin',
        requiredValue: 2,
        source: 'tarkov.dev',
      });
    }
  );
});
it.each([false, true])(
  'requires the declared story objective, independently of chapter completion: %s',
  (complete) => {
    const progress = createProgressData();
    progress.storyChapters = {
      chapter: { complete: true, objectives: { objective: { complete } } },
    };
    const prestige = createPrestigeLevel(1, []);
    prestige.storyRequirements = [
      {
        type: 'storyObjectiveStatus',
        storyChapter: 'chapter',
        objective: 'objective',
        name: '',
        status: ['complete'],
      },
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [prestige],
      modeProgress: progress,
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.id === 'story:chapter:objective')).toMatchObject({
      status: complete ? 'met' : 'unmet',
      name: 'chapter',
    });
  }
);
it('does not satisfy an objective requirement from chapter completion when its objective ID is missing', () => {
  const progress = createProgressData();
  progress.storyChapters = {
    chapter: { complete: true, objectives: { existing: { complete: true } } },
  };
  const prestige = createPrestigeLevel(1, []);
  prestige.storyRequirements = [
    {
      type: 'storyObjectiveStatus',
      name: 'Missing objective',
      storyChapter: 'chapter',
      status: ['complete'],
    },
  ];
  const rows = buildPrestigeRequirementRows({
    currentPrestigeLevel: 0,
    edition,
    hideoutStations,
    prestigeLevels: [prestige],
    modeProgress: progress,
    storyChapters: [],
    tasks: [],
  });
  expect(rows.find((row) => row.id === 'story:chapter:chapter')).toMatchObject({
    status: 'unmet',
    currentValue: 'incomplete',
  });
});
describe('buildPrestigeRequirementRows characterization', () => {
  const missingLevelWarning =
    '[Prestige] Missing player level requirement in prestige metadata, using wiki fallback';
  const missingConditionWarning =
    '[Prestige] Prestige metadata missing player level condition, using wiki fallback';
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('emits every condition row in sorted order and keeps the first row for duplicate ids', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const progress = createProgressData();
    progress.level = 50;
    progress.skillOffsets = { Vitality: 6 };
    progress.hideoutModules = { 'station1-1': { complete: true } };
    progress.taskCompletions = {
      collector: { complete: true, failed: false },
      failed_task: { complete: true, failed: true },
    };
    const stations: HideoutStation[] = [
      {
        id: 'station1',
        name: 'Test Station',
        levels: [
          {
            id: 'station1-1',
            level: 1,
            constructionTime: 0,
            itemRequirements: [],
            stationLevelRequirements: [],
            skillRequirements: [],
            traderRequirements: [],
            crafts: [],
          },
        ],
      },
    ];
    const tasks: Task[] = [
      {
        id: 'new_beginning_prestige_3',
        name: 'New Beginning',
        wikiLink: 'https://escapefromtarkov.fandom.com/wiki/New_Beginning_(Prestige_3)',
      },
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 2,
      edition,
      hideoutStations: stations,
      prestigeLevels: [
        createPrestigeLevel(3, [
          { type: 'playerLevel', id: 'player-level', playerLevel: 47 },
          { type: 'playerLevel', id: 'player-level-missing' },
          {
            type: 'taskStatus',
            id: 'collector-condition',
            task: { id: 'collector', name: 'Collector', wikiLink: 'https://example.com/collector' },
          },
          {
            type: 'taskStatus',
            id: 'new-beginning-condition',
            task: { id: 'nb3', name: 'New Beginning' },
          },
          {
            type: 'taskStatus',
            id: 'failed-condition',
            task: { id: 'failed_task', name: '' },
          },
          {
            type: 'taskStatus',
            id: 'collector-duplicate',
            task: { id: 'collector', name: 'Collector duplicate' },
          },
          {
            type: 'skill',
            id: 'skill-condition',
            skillLevel: {
              id: 'skill-1',
              name: 'Vitality',
              level: 5,
              skill: { id: 'Vitality', name: 'Vitality' },
            },
          },
          {
            type: 'hideoutStation',
            id: 'hideout-condition',
            hideoutStation: { id: 'station1', name: '' },
            stationLevel: 1,
          },
          {
            type: 'haveItem',
            id: 'roubles',
            count: 1000,
            items: [{ id: 'roubles', name: 'Roubles', wikiLink: 'https://example.com/roubles' }],
          },
          {
            type: 'giveItem',
            id: 'roubles-duplicate',
            count: 1000,
            items: [{ id: 'roubles', name: 'Roubles', wikiLink: 'https://example.com/other' }],
          },
          { type: 'findItem', id: 'unnamed-item' },
          { type: 'mark', id: 'unknown-condition' },
        ] as TaskObjective[]),
      ],
      modeProgress: progress,
      storyChapters: [],
      tasks,
    });
    expect(rows).toStrictEqual([
      {
        currentValue: 50,
        id: 'player-level:3',
        kind: 'playerLevel',
        name: 'Level',
        requiredValue: 47,
        source: 'tarkov.dev',
        status: 'met',
        targetPrestige: 3,
        tracked: true,
      },
      {
        currentValue: 'complete',
        href: 'https://example.com/collector',
        id: 'task:collector',
        kind: 'task',
        name: 'Collector',
        source: 'tarkov.dev',
        status: 'met',
        targetPrestige: 3,
        taskRole: 'collector',
        tracked: true,
      },
      {
        currentValue: 'incomplete',
        href: undefined,
        id: 'task:nb3',
        kind: 'task',
        name: 'New Beginning',
        source: 'tarkov.dev',
        status: 'unmet',
        targetPrestige: 3,
        taskRole: 'newBeginning',
        tracked: true,
      },
      {
        currentValue: 'incomplete',
        href: undefined,
        id: 'task:failed_task',
        kind: 'task',
        name: 'Task',
        source: 'tarkov.dev',
        status: 'unmet',
        targetPrestige: 3,
        taskRole: 'task',
        tracked: true,
      },
      {
        currentValue: 6,
        id: 'skill:Vitality:5',
        kind: 'skill',
        name: 'Vitality',
        requiredValue: 5,
        source: 'tarkov.dev',
        status: 'met',
        targetPrestige: 3,
        tracked: true,
      },
      {
        currentValue: 1,
        id: 'hideout:station1:1',
        kind: 'hideoutStation',
        name: 'Hideout Station',
        requiredValue: 1,
        source: 'tarkov.dev',
        status: 'met',
        targetPrestige: 3,
        tracked: true,
      },
      {
        currentValue: null,
        href: undefined,
        id: 'item:Item:0',
        kind: 'item',
        name: 'Item',
        requiredValue: 0,
        source: 'tarkov.dev',
        status: 'manual',
        targetPrestige: 3,
        tracked: false,
      },
      {
        currentValue: null,
        href: 'https://example.com/roubles',
        id: 'item:Roubles:1000',
        kind: 'item',
        name: '1,000 Roubles',
        requiredValue: 1000,
        source: 'tarkov.dev',
        status: 'manual',
        targetPrestige: 3,
        tracked: false,
      },
      {
        currentValue: null,
        id: 'manual-item:3:Ticket from Tarkov',
        kind: 'item',
        name: '1 Ticket from Tarkov',
        requiredValue: 1,
        source: 'wiki',
        status: 'manual',
        targetPrestige: 3,
        tracked: false,
      },
    ]);
    expect(warnSpy.mock.calls).toStrictEqual([
      [missingLevelWarning, { prestigeId: 'prestige-3', targetPrestigeLevel: 3 }],
    ]);
  });
  it('injects the wiki level row and warns with a null prestige id when no prestige entry matches', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const progress = createProgressData();
    progress.level = 47;
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 3,
      edition,
      hideoutStations,
      prestigeLevels: [],
      modeProgress: progress,
      storyChapters: [],
      tasks: [],
    });
    expect(rows).toStrictEqual([
      {
        currentValue: 47,
        id: 'player-level:4',
        kind: 'playerLevel',
        name: 'Level',
        requiredValue: 47,
        source: 'wiki',
        status: 'met',
        targetPrestige: 4,
        tracked: true,
      },
      {
        currentValue: null,
        id: 'manual-item:4:Ticket from Tarkov',
        kind: 'item',
        name: '1 Ticket from Tarkov',
        requiredValue: 1,
        source: 'wiki',
        status: 'manual',
        targetPrestige: 4,
        tracked: false,
      },
    ]);
    expect(warnSpy.mock.calls).toStrictEqual([
      [missingConditionWarning, { prestigeId: null, targetPrestigeLevel: 4 }],
    ]);
  });
  it('warns about a zero-level condition without adding the missing-condition fallback', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(1, [{ type: 'playerLevel', id: 'player-level', playerLevel: 0 }]),
      ],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows.filter((row) => row.kind === 'playerLevel')).toHaveLength(1);
    expect(warnSpy.mock.calls).toStrictEqual([
      [missingLevelWarning, { prestigeId: 'prestige-1', targetPrestigeLevel: 1 }],
    ]);
  });
  it('adds a completed overlay New Beginning row with the default name', () => {
    const progress = createProgressData();
    progress.taskCompletions = { nb2: { complete: true, failed: false } };
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 1,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(2, [{ type: 'playerLevel', id: 'player-level', playerLevel: 47 }]),
      ],
      modeProgress: progress,
      storyChapters: [],
      tasks: [
        {
          id: 'nb2',
          name: '',
          wikiLink: 'https://escapefromtarkov.fandom.com/wiki/New_Beginning_(Prestige_2)',
        },
      ],
    });
    expect(rows.find((row) => row.kind === 'task')).toStrictEqual({
      currentValue: 'complete',
      href: 'https://escapefromtarkov.fandom.com/wiki/New_Beginning_(Prestige_2)',
      id: 'task:nb2',
      kind: 'task',
      name: 'New Beginning',
      source: 'overlay',
      status: 'met',
      targetPrestige: 2,
      taskRole: 'newBeginning',
      tracked: true,
    });
  });
  it('keeps the condition task row when the overlay New Beginning task has the same id', () => {
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 1,
      edition,
      hideoutStations,
      prestigeLevels: [
        createPrestigeLevel(2, [
          { type: 'playerLevel', id: 'player-level', playerLevel: 47 },
          { type: 'taskStatus', id: 'renamed', task: { id: 'nb-custom', name: 'Renamed' } },
        ]),
      ],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [{ id: 'nb-custom', name: 'New Beginning' }],
    });
    expect(rows.filter((row) => row.kind === 'task')).toStrictEqual([
      {
        currentValue: 'incomplete',
        href: undefined,
        id: 'task:nb-custom',
        kind: 'task',
        name: 'Renamed',
        source: 'tarkov.dev',
        status: 'unmet',
        targetPrestige: 2,
        taskRole: 'task',
        tracked: true,
      },
    ]);
  });
  it('builds story rows from effective progress and skips manual items when story rules exist', () => {
    const progress = createProgressData();
    progress.storyChapters = { recorded: { complete: true } };
    const storyChapters: StoryChapter[] = [
      {
        id: 'tutorial',
        name: 'Tutorial Chapter',
        normalizedName: 'tutorial-chapter',
        order: 1,
        wikiLink: 'https://example.com/tutorial',
        objectives: {
          auto: {
            id: 'auto',
            completionPolicy: 'tutorial',
            description: 'Automatic',
            order: 1,
            type: 'main',
          },
        },
      },
      {
        id: 'recorded',
        name: 'Recorded Chapter',
        normalizedName: 'recorded-chapter',
        order: 2,
        wikiLink: 'https://example.com/recorded',
      },
    ];
    const prestige = createPrestigeLevel(3, [
      { type: 'playerLevel', id: 'player-level', playerLevel: 47 },
    ]);
    prestige.storyRequirements = [
      {
        type: 'storyObjectiveStatus',
        storyChapter: 'tutorial',
        objective: 'auto',
        name: 'Automatic objective',
        status: ['complete'],
      },
      {
        type: 'storyChapterStatus',
        storyChapter: 'recorded',
        name: '',
        status: ['complete'],
      },
      {
        type: 'storyChapterStatus',
        storyChapter: 'recorded',
        name: 'Duplicate chapter',
        status: ['complete'],
      },
      {
        type: 'storyChapterStatus',
        storyChapter: 'missing',
        name: '',
        status: ['complete'],
        unresolved: true,
      },
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 2,
      edition,
      hideoutStations,
      prestigeLevels: [prestige],
      modeProgress: progress,
      storyChapters,
      tasks: [],
    });
    expect(rows.filter((row) => row.kind === 'item')).toEqual([]);
    expect(rows.filter((row) => row.kind === 'storyChapter')).toStrictEqual([
      {
        currentValue: 'complete',
        href: 'https://example.com/tutorial',
        id: 'story:tutorial:auto',
        kind: 'storyChapter',
        name: 'Automatic objective',
        source: 'overlay',
        status: 'met',
        targetPrestige: 3,
        tracked: true,
      },
      {
        currentValue: 'incomplete',
        href: undefined,
        id: 'story:missing:chapter',
        kind: 'storyChapter',
        name: 'missing',
        source: 'overlay',
        status: 'unmet',
        targetPrestige: 3,
        tracked: true,
      },
      {
        currentValue: 'complete',
        href: 'https://example.com/recorded',
        id: 'story:recorded:chapter',
        kind: 'storyChapter',
        name: 'Recorded Chapter',
        source: 'overlay',
        status: 'met',
        targetPrestige: 3,
        tracked: true,
      },
    ]);
  });
  it('marks an unresolved story requirement unmet even when progress is complete', () => {
    const progress = createProgressData();
    progress.storyChapters = { chapter: { complete: true } };
    const prestige = createPrestigeLevel(1, []);
    prestige.storyRequirements = [
      {
        type: 'storyChapterStatus',
        storyChapter: 'chapter',
        name: 'Chapter',
        status: ['complete'],
        unresolved: true,
      },
    ];
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 0,
      edition,
      hideoutStations,
      prestigeLevels: [prestige],
      modeProgress: progress,
      storyChapters: [],
      tasks: [],
    });
    expect(rows.find((row) => row.id === 'story:chapter:chapter')).toMatchObject({
      currentValue: 'incomplete',
      status: 'unmet',
    });
  });
  it('returns no rows and logs nothing at the maximum prestige level', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const rows = buildPrestigeRequirementRows({
      currentPrestigeLevel: 6,
      edition,
      hideoutStations,
      prestigeLevels: [createPrestigeLevel(6, [])],
      modeProgress: createProgressData(),
      storyChapters: [],
      tasks: [],
    });
    expect(rows).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
