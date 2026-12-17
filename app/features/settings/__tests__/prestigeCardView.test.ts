import { describe, expect, it } from 'vitest';
import {
  buildPrestigeRunOption,
  buildRunComparisonRows,
  buildRunSummaryRows,
  findPreviousPrestigeRun,
  findPrestigeRunIndex,
  getPrestigeHistoryUserId,
  getRequirementIcon,
  getRequirementSourceTooltip,
  getRequirementStatusClasses,
  getRequirementSummaryClasses,
  getRequirementSummaryDescription,
  getRequirementSummaryLabel,
  getRequirementSummaryTone,
  getRequirementValueLabel,
  getRunComparisonParams,
  getSignedInUserId,
  hasPrestigeHistorySessionChanged,
  resolveSelectedRunId,
  selectPrestigeRun,
} from '@/features/settings/prestigeCardView';
import type {
  PrestigeRequirementRow,
  PrestigeRunRecord,
  PrestigeRunSummary,
} from '@/stores/tarkov/prestige';
const t = (key: string, params?: Record<string, unknown>) =>
  params ? `${key}${JSON.stringify(params)}` : key;
const DAY_MS = 86_400_000;
const summary = (overrides: Partial<PrestigeRunSummary> = {}): PrestigeRunSummary => ({
  completedHideoutModules: 1,
  completedHideoutParts: 1,
  completedObjectives: 2,
  completedStoryChapters: 1,
  completedTasks: 3,
  failedTasks: 0,
  firstActionAt: 1,
  lastActionAt: 2,
  level: 15,
  prestigeLevel: 4,
  ...overrides,
});
const run = (id: string, overrides: Partial<PrestigeRunRecord> = {}): PrestigeRunRecord => ({
  createdAt: '2026-03-01T00:00:00.000Z',
  id,
  mode: 'pvp',
  prestigeFrom: 3,
  prestigeTo: 4,
  summary: summary(),
  ...overrides,
});
const row = (overrides: Partial<PrestigeRequirementRow>): PrestigeRequirementRow => ({
  id: 'row',
  kind: 'playerLevel',
  name: 'Level',
  source: 'wiki',
  status: 'unmet',
  targetPrestige: 5,
  tracked: true,
  ...overrides,
});
describe('prestige requirement summary', () => {
  it.each([
    [null, { manualCount: 2, unmetTrackedCount: 1 }, 'neutral'],
    [5, { manualCount: 2, unmetTrackedCount: 1 }, 'warning'],
    [5, { manualCount: 2, unmetTrackedCount: 0 }, 'info'],
    [5, { manualCount: 0, unmetTrackedCount: 0 }, 'success'],
  ] as const)('reads level %s with %j as %s', (nextLevel, counts, tone) => {
    expect(getRequirementSummaryTone(nextLevel, counts)).toBe(tone);
  });
  it.each([
    ['neutral', 'settings.prestige.summary.max', 'border-line bg-surface-900 text-surface-300', ''],
    [
      'warning',
      'settings.prestige.summary.not_ready',
      'border-warning-500/30 bg-warning-950/40 light:bg-warning-100 text-warning-200',
      'settings.prestige.summary_description_unmet{"count":1}',
    ],
    [
      'info',
      'settings.prestige.summary.manual_check',
      'border-info-500/30 bg-info-950/40 light:bg-info-100 text-info-200',
      'settings.prestige.summary_description_manual{"count":2}',
    ],
    [
      'success',
      'settings.prestige.summary.ready',
      'border-success-500/30 bg-success-950/40 light:bg-success-100 text-success-200',
      'settings.prestige.summary_description_ready',
    ],
  ] as const)('labels, colors, and describes the %s tone', (tone, label, classes, description) => {
    const counts = { manualCount: 2, unmetTrackedCount: 1 };
    expect(getRequirementSummaryLabel(tone, t)).toBe(label);
    expect(getRequirementSummaryClasses(tone)).toBe(classes);
    expect(getRequirementSummaryDescription(tone, counts, t)).toBe(description);
  });
});
describe('prestige requirement rows', () => {
  it.each([
    ['playerLevel', 'i-mdi-account-arrow-up'],
    ['task', 'i-mdi-clipboard-check-outline'],
    ['storyChapter', 'i-mdi-book-open-page-variant-outline'],
    ['skill', 'i-mdi-arm-flex'],
    ['hideoutStation', 'i-mdi-home-city-outline'],
    ['item', 'i-mdi-cash-multiple'],
    ['mystery', 'i-mdi-checkbox-blank-circle-outline'],
    ['toString', 'i-mdi-checkbox-blank-circle-outline'],
  ])('uses the %s icon', (kind, icon) => {
    expect(getRequirementIcon(kind as PrestigeRequirementRow['kind'])).toBe(icon);
  });
  it.each([
    ['met', 'border-success-500/25 bg-success-950/40 light:bg-success-100 text-success-200'],
    ['manual', 'border-info-500/25 bg-info-950/40 light:bg-info-100 text-info-200'],
    ['unmet', 'border-warning-500/25 bg-warning-950/40 light:bg-warning-100 text-warning-200'],
    ['other', 'border-warning-500/25 bg-warning-950/40 light:bg-warning-100 text-warning-200'],
  ])('colors a %s requirement', (status, classes) => {
    expect(getRequirementStatusClasses(status as PrestigeRequirementRow['status'])).toBe(classes);
  });
  it.each([
    [
      'a manual row, even with numbers',
      row({ status: 'manual', currentValue: 1, requiredValue: 2 }),
      'settings.prestige.requirement_state.manual',
    ],
    [
      'numeric progress',
      row({ currentValue: 1234, requiredValue: 47000 }),
      'settings.prestige.requirement_progress{"current":"1,234","required":"47,000"}',
    ],
    ['a complete value', row({ currentValue: 'complete' }), 'common.complete'],
    [
      'an incomplete value on a met row',
      row({ currentValue: 'incomplete', status: 'met' }),
      'settings.prestige.requirement_state.incomplete',
    ],
    [
      'a met row without a value',
      row({ status: 'met', currentValue: 10, requiredValue: '10' }),
      'common.complete',
    ],
    [
      'an unmet row without a value',
      row({ currentValue: null }),
      'settings.prestige.requirement_state.incomplete',
    ],
  ])('labels %s', (_label, requirement, expected) => {
    expect(getRequirementValueLabel(requirement, t)).toBe(expected);
  });
  it.each([
    ['tarkov.dev', 'tarkov_dev'],
    ['wiki', 'wiki'],
    ['overlay', 'overlay'],
  ] as const)('names the %s source in the tooltip', (source, key) => {
    expect(getRequirementSourceTooltip(source, t)).toBe(
      `settings.prestige.requirement_source_tooltip{"source":"settings.prestige.requirement_source.${key}"}`
    );
  });
});
describe('prestige history loading decisions', () => {
  it.each([
    [undefined, null],
    [null, null],
    [{ loggedIn: false, id: 'user-1' }, null],
    [{ loggedIn: true, id: null }, null],
    [{ loggedIn: true, id: '' }, null],
    [{ loggedIn: true, id: 'user-1' }, 'user-1'],
  ])('reads %j as signed in as %s', (user, expected) => {
    expect(getSignedInUserId(user)).toBe(expected);
  });
  it('loads history only in a prestige mode', () => {
    const user = { loggedIn: true, id: 'user-1' };
    expect(getPrestigeHistoryUserId(true, user)).toBe('user-1');
    expect(getPrestigeHistoryUserId(false, user)).toBeNull();
    expect(getPrestigeHistoryUserId(true, { loggedIn: false, id: 'user-1' })).toBeNull();
  });
  it.each([
    [[true, 'user-1', 'pvp'], [false, null, 'pve'], true],
    [[true, 'user-1', 'pvp'], [false, 'user-1', 'pvp'], true],
    [[true, 'user-1', 'pvp'], [true, 'user-1', 'pvp'], false],
    [[true, 'user-2', 'pvp'], [true, 'user-1', 'pvp'], true],
    [[true, 'user-1', 'pve'], [true, 'user-1', 'pvp'], true],
    [[false, 'user-1', 'pvp'], [true, 'user-1', 'pvp'], false],
  ] as const)('reloads %j after %j: %s', (current, previous, changed) => {
    expect(hasPrestigeHistorySessionChanged(current, previous)).toBe(changed);
  });
  it('keeps a selection that survives a reload and otherwise picks the newest run', () => {
    const runs = [run('run-2'), run('run-1')];
    expect(resolveSelectedRunId(runs, 'run-1')).toBe('run-1');
    expect(resolveSelectedRunId(runs, 'gone')).toBe('run-2');
    expect(resolveSelectedRunId(runs, null)).toBe('run-2');
    expect(resolveSelectedRunId([], 'run-1')).toBeNull();
  });
});
describe('prestige history view', () => {
  const runs = [run('run-3'), run('run-2'), run('run-1')];
  it('selects the chosen run, falling back to the newest', () => {
    expect(selectPrestigeRun(runs, 'run-2')).toBe(runs[1]);
    expect(selectPrestigeRun(runs, 'gone')).toBe(runs[0]);
    expect(selectPrestigeRun(runs, null)).toBe(runs[0]);
    expect(selectPrestigeRun([], null)).toBeNull();
  });
  it('finds the selected run and the older run it compares with', () => {
    expect(findPrestigeRunIndex(runs, runs[1]!)).toBe(1);
    expect(findPrestigeRunIndex(runs, run('gone'))).toBe(-1);
    expect(findPrestigeRunIndex(runs, null)).toBe(-1);
    expect(findPreviousPrestigeRun(runs, 1)).toBe(runs[2]);
    expect(findPreviousPrestigeRun(runs, 2)).toBeNull();
    expect(findPreviousPrestigeRun(runs, -1)).toBeNull();
  });
  it('labels a run option with its levels and archive date', () => {
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
    expect(buildPrestigeRunOption(run('run-1'), formatter, t)).toEqual({
      label:
        'settings.data_management.prestige_history_option{"from":3,"to":4,"when":"Mar 1, 2026"}',
      value: 'run-1',
    });
    expect(buildPrestigeRunOption(run('run-2', { createdAt: 'later' }), formatter, t).label).toBe(
      'settings.data_management.prestige_history_option{"from":3,"to":4,"when":"settings.data_management.prestige_history_unknown_date"}'
    );
  });
  it('summarizes a run in display order', () => {
    expect(
      buildRunSummaryRows(summary({ firstActionAt: 0, lastActionAt: 3 * DAY_MS + 5 }), t)
    ).toEqual([
      { id: 'level', label: 'common.level', value: '15' },
      {
        id: 'tasks',
        label: 'settings.data_management.prestige_history_completed_tasks',
        value: '3',
      },
      {
        id: 'objectives',
        label: 'settings.data_management.prestige_history_completed_objectives',
        value: '2',
      },
      {
        id: 'hideout_modules',
        label: 'settings.data_management.prestige_history_completed_hideout_modules',
        value: '1',
      },
      {
        id: 'story_chapters',
        label: 'settings.data_management.prestige_history_completed_story_chapters',
        value: '1',
      },
      {
        id: 'duration',
        label: 'settings.data_management.prestige_history_duration',
        value: 'settings.data_management.prestige_history_days_value{"days":4}',
      },
    ]);
  });
  it.each([
    [
      { firstActionAt: 5, lastActionAt: 5 },
      'settings.data_management.prestige_history_days_value{"days":1}',
    ],
    [{ firstActionAt: null, lastActionAt: 5 }, 'common.unknown'],
    [{ firstActionAt: 5, lastActionAt: null }, 'common.unknown'],
    [{ firstActionAt: 5, lastActionAt: 4 }, 'common.unknown'],
  ])('reports the duration of %j as %s', (times, value) => {
    expect(buildRunSummaryRows(summary(times), t).at(-1)?.value).toBe(value);
  });
  it('compares a run with the previous one in display order', () => {
    const current = summary({ completedTasks: 5, failedTasks: 1, level: 10 });
    expect(buildRunComparisonRows(current, summary(), t)).toEqual([
      {
        id: 'tasks',
        label: 'settings.data_management.prestige_history_completed_tasks',
        toneClass: 'text-success-300',
        value: '+2',
      },
      {
        id: 'objectives',
        label: 'settings.data_management.prestige_history_completed_objectives',
        toneClass: 'text-success-300',
        value: '0',
      },
      {
        id: 'hideout_modules',
        label: 'settings.data_management.prestige_history_completed_hideout_modules',
        toneClass: 'text-success-300',
        value: '0',
      },
      {
        id: 'story_chapters',
        label: 'settings.data_management.prestige_history_completed_story_chapters',
        toneClass: 'text-success-300',
        value: '0',
      },
      {
        id: 'failed_tasks',
        label: 'settings.data_management.prestige_history_failed_tasks',
        toneClass: 'text-success-300',
        value: '+1',
      },
      { id: 'level', label: 'common.level', toneClass: 'text-warning-300', value: '-5' },
    ]);
  });
  it('names the compared prestige levels, defaulting to 0', () => {
    expect(getRunComparisonParams(run('a', { prestigeTo: 5 }), run('b'))).toEqual({
      from: 5,
      to: 4,
    });
    expect(getRunComparisonParams(null, null)).toEqual({ from: 0, to: 0 });
  });
});
