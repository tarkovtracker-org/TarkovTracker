import { describe, expect, it } from 'vitest';
import { isReactive, reactive } from 'vue';
import {
  DEFAULT_MAP_OBJECTIVE_COLOR_MODE,
  DEFAULT_MAP_OBJECTIVE_PALETTE,
} from '@/features/maps/utils/objectiveColors';
import {
  clonePreferencesSnapshot,
  sanitizePersistedPreferencesState,
  type PersistedPreferencesStateWithLegacy,
} from '@/stores/preferences/sanitizers';
import { DEFAULT_KEYBINDS } from '@/utils/keybinds';
describe('clonePreferencesSnapshot', () => {
  it('returns primitives unchanged', () => {
    expect(clonePreferencesSnapshot(null)).toBeNull();
    expect(clonePreferencesSnapshot(undefined)).toBeUndefined();
    expect(clonePreferencesSnapshot('value')).toBe('value');
    expect(clonePreferencesSnapshot(3)).toBe(3);
    expect(clonePreferencesSnapshot(false)).toBe(false);
  });
  it('serializes bigints and drops functions and symbols', () => {
    expect(clonePreferencesSnapshot(BigInt(12))).toBe('12');
    expect(clonePreferencesSnapshot(() => 1)).toBeUndefined();
    expect(clonePreferencesSnapshot(Symbol('x'))).toBeUndefined();
  });
  it('drops unserializable record values and nulls unserializable array items', () => {
    const cloned = clonePreferencesSnapshot({
      keep: 'yes',
      fn: () => 1,
      symbol: Symbol('x'),
      missing: undefined,
      list: [1, undefined, () => 1, Symbol('y'), 'two'],
    });
    expect(cloned).toEqual({ keep: 'yes', list: [1, null, null, null, 'two'] });
    expect(Object.keys(cloned)).toEqual(['keep', 'list']);
  });
  it('copies dates and nested collections instead of sharing references', () => {
    const date = new Date('2026-03-19T15:52:10.000Z');
    const source = { date, nested: { ids: ['a'] } };
    const cloned = clonePreferencesSnapshot(source);
    expect(cloned).toEqual(source);
    expect(cloned.date).not.toBe(date);
    expect(cloned.date.getTime()).toBe(date.getTime());
    expect(cloned.nested).not.toBe(source.nested);
    expect(cloned.nested.ids).not.toBe(source.nested.ids);
  });
  it('preserves shared and circular references within one clone', () => {
    const shared = { id: 'shared' };
    const source: Record<string, unknown> = { first: shared, second: shared, list: [shared] };
    source.self = source;
    const cloned = clonePreferencesSnapshot(source);
    expect(cloned.first).not.toBe(shared);
    expect(cloned.second).toBe(cloned.first);
    expect((cloned.list as unknown[])[0]).toBe(cloned.first);
    expect(cloned.self).toBe(cloned);
  });
  it('skips prototype-polluting keys', () => {
    const source = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":1,"prototype":2,"safe":3}'
    ) as Record<string, unknown>;
    const cloned = clonePreferencesSnapshot(source);
    expect(Object.keys(cloned)).toEqual(['safe']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('unwraps reactive proxies into plain data', () => {
    const state = reactive({ nested: { value: 1 }, list: [{ id: 'a' }] });
    const cloned = clonePreferencesSnapshot(state);
    expect(isReactive(cloned)).toBe(false);
    expect(isReactive(cloned.nested)).toBe(false);
    expect(isReactive(cloned.list[0])).toBe(false);
    expect(cloned).toEqual({ nested: { value: 1 }, list: [{ id: 'a' }] });
  });
  it('structured-clones other serializable objects and drops ones that cannot be cloned', () => {
    const map = new Map([['a', 1]]);
    const cloned = clonePreferencesSnapshot({ map, error: new WeakMap() });
    expect(cloned.map).toBeInstanceOf(Map);
    expect(cloned.map).not.toBe(map);
    expect(cloned.map.get('a')).toBe(1);
    expect(cloned).not.toHaveProperty('error');
  });
  it('drops browser host objects', () => {
    const cloned = clonePreferencesSnapshot({
      win: window,
      doc: document,
      location: window.location,
      element: document.createElement('div'),
      safe: 1,
    });
    expect(cloned).toEqual({ safe: 1 });
  });
});
describe('sanitizePersistedPreferencesState', () => {
  it('returns an empty state for missing input without adding keys', () => {
    expect(sanitizePersistedPreferencesState()).toEqual({});
    expect(Object.keys(sanitizePersistedPreferencesState({}))).toEqual([]);
  });
  it('does not mutate the input state', () => {
    const input: PersistedPreferencesStateWithLegacy = {
      taskCardDensity: 'compact',
      neededItemsHideCollected: true,
      hiddenTaskIds: ['a', 'a'],
    };
    sanitizePersistedPreferencesState(input);
    expect(input).toEqual({
      taskCardDensity: 'compact',
      neededItemsHideCollected: true,
      hiddenTaskIds: ['a', 'a'],
    });
  });
  it('removes retired preferences and keeps unknown keys', () => {
    const sanitized = sanitizePersistedPreferencesState({
      useAutomaticLevelCalculation: true,
      taskCardDensity: 'compact',
      hideoutSortReadyFirst: true,
      hideoutCollapseCompleted: true,
      streamerMode: true,
      unknownKey: 'kept',
    } as PersistedPreferencesStateWithLegacy);
    expect(sanitized).toEqual({ streamerMode: true, unknownKey: 'kept' });
  });
  it.each([
    [{ neededItemsHideCollected: true }, { neededItemsHideOwned: true }],
    [{ neededItemsHideCollected: false }, { neededItemsHideOwned: false }],
    [
      { neededItemsHideOwned: true, neededItemsHideCollected: false },
      { neededItemsHideOwned: true },
    ],
    [
      { neededItemsHideOwned: false, neededItemsHideCollected: true },
      { neededItemsHideOwned: true },
    ],
    [{ neededItemsHideCollected: 'yes' as never }, {}],
  ])('migrates the legacy hide-collected flag %o', (input, expected) => {
    expect(sanitizePersistedPreferencesState(input)).toEqual(expected);
  });
  it.each([
    [{ onlyTasksWithSuggestedKeys: true }, { onlyTasksWithRequiredKeys: true }],
    [
      { onlyTasksWithRequiredKeys: false, onlyTasksWithSuggestedKeys: true },
      { onlyTasksWithRequiredKeys: false },
    ],
    [
      { onlyTasksWithRequiredKeys: 'x' as never, onlyTasksWithSuggestedKeys: false },
      { onlyTasksWithRequiredKeys: false },
    ],
    [{ onlyTasksWithSuggestedKeys: 'x' as never }, {}],
  ])('migrates the legacy suggested-keys flag %o', (input, expected) => {
    expect(sanitizePersistedPreferencesState(input)).toEqual(expected);
  });
  it('appends migrated keys in a stable order', () => {
    const sanitized = sanitizePersistedPreferencesState({
      streamerMode: true,
      onlyTasksWithSuggestedKeys: true,
      neededItemsHideCollected: true,
    });
    expect(Object.keys(sanitized)).toEqual([
      'streamerMode',
      'neededItemsHideOwned',
      'onlyTasksWithRequiredKeys',
    ]);
  });
  it('normalizes every present field and preserves key order', () => {
    const input: PersistedPreferencesStateWithLegacy = {
      keybindUndo: 123 as never,
      keybindOmnibar: 'CTRL+J',
      mapTaskColors: 'bad' as never,
      mapObjectivePalette: 'bad' as never,
      mapObjectiveColorMode: 'bad' as never,
      mapLayerVisibility: [] as never,
      hiddenTaskIds: ['b', 'b', ''],
      mapHiddenTaskIds: ['a', 7] as never,
      neededItemsCardStyle: 'bad' as never,
      neededItemsSortDirection: 'bad' as never,
      neededItemsSortBy: 'name',
      neededItemsFirFilter: 'fir',
      neededItemsViewMode: 'bad' as never,
      neededTypeView: 'bad' as never,
      taskSortDirection: 'up' as never,
      taskSortMode: 'bad' as never,
      taskUserView: '',
      taskSecondaryView: 'active' as never,
      taskTraderView: { value: 'trader-1' } as never,
      taskMapView: 42 as never,
      taskPrimaryView: { value: 'maps' } as never,
    };
    const sanitized = sanitizePersistedPreferencesState(input);
    expect(sanitized).toEqual({
      keybindUndo: DEFAULT_KEYBINDS.undo,
      keybindOmnibar: 'ctrl+j',
      mapTaskColors: {},
      mapObjectivePalette: DEFAULT_MAP_OBJECTIVE_PALETTE,
      mapObjectiveColorMode: DEFAULT_MAP_OBJECTIVE_COLOR_MODE,
      mapLayerVisibility: {},
      hiddenTaskIds: ['b'],
      mapHiddenTaskIds: ['a'],
      neededItemsCardStyle: 'expanded',
      neededItemsSortDirection: 'desc',
      neededItemsSortBy: 'name',
      neededItemsFirFilter: 'fir',
      neededItemsViewMode: 'grid',
      neededTypeView: 'all',
      taskSortDirection: null,
      taskSortMode: 'none',
      taskUserView: null,
      taskSecondaryView: 'available',
      taskTraderView: 'trader-1',
      taskMapView: null,
      taskPrimaryView: 'maps',
    });
    expect(Object.keys(sanitized)).toEqual(Object.keys(input));
  });
  it('drops explicitly undefined fields before applying field rules', () => {
    const sanitized = sanitizePersistedPreferencesState({
      taskSecondaryView: undefined,
      taskSortMode: undefined,
      neededTypeView: undefined,
      neededItemsViewMode: undefined,
      taskPrimaryView: undefined,
      keybindOmnibar: undefined,
    });
    expect(sanitized).toStrictEqual({});
  });
  it('normalizes null selections by each field rule', () => {
    const sanitized = sanitizePersistedPreferencesState({
      neededTypeView: null,
      neededItemsViewMode: null,
      taskTraderView: null,
    });
    expect(sanitized).toEqual({
      neededTypeView: 'all',
      neededItemsViewMode: 'grid',
      taskTraderView: null,
    });
  });
});
