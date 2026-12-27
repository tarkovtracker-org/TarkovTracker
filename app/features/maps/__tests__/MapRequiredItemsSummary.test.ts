import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapRequiredItemsSummary from '@/features/maps/MapRequiredItemsSummary.vue';
import { useNeededItemProgress } from '@/features/neededitems/useNeededItemProgress';
import { jumpToMapObjectiveKey } from '@/features/tasks/task-context';
import { useTarkovStore } from '@/stores/useTarkov';
import { completeTaskForProgress, uncompleteTaskForProgress } from '@/utils/tasks/progress';
import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
import type { TarkovItem, Task, TaskObjective } from '@/types/tarkov';
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    [key.replace('page.tasks.map.', ''), ...Object.values(values ?? {})].join('|'),
  locale: { value: 'en' },
}));
mockNuxtImport('useRoute', () => () => ({ query: { map: 'customs', recommendation: 'squad' } }));
const mateProgress = reactive({ taskObjectives: {} as Record<string, { count: number }> });
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    getDisplayName: (id: string) => `Name-${id}`,
    teamStores: {
      self: useTarkovStore(),
      mate: { $state: { currentGameMode: 'pvp', pvp: mateProgress } },
    },
  }),
}));
const preferences = {
  getPinnedTaskIds: [] as string[],
  getMapShowPinnedObjectives: true,
  getMapShowSelfObjectives: true,
  getMapShowTeamObjectives: true,
  getMapMarkerColors: { PINNED_OBJECTIVE: '#123456' },
};
vi.mock('@/stores/usePreferences', () => ({ usePreferencesStore: () => preferences }));
const item = (id: string): TarkovItem => ({ id, name: id }) as TarkovItem;
const plant = (id: string, items: TarkovItem[], extra: Partial<TaskObjective> = {}) =>
  ({ id, type: 'plantItem', maps: [{ id: 'customs' }], items, ...extra }) as TaskObjective;
const makeTask = (id: string, ...objectives: TaskObjective[]): Task =>
  ({ id, name: `Task ${id}`, objectives }) as Task;
const jumpToMapObjective = vi.fn();
const mountSummary = (
  tasks: Task[],
  neededBy: Record<string, string[]>,
  unmarked: string[] = [],
  spotChoices: Record<string, number> = {}
) => {
  const objectiveVisibility = new Map<string, MapObjectiveVisibility>(
    Object.entries(neededBy).map(([id, players]) => [
      id,
      {
        category: 'self',
        neededBy: players,
        hasLocation: !unmarked.includes(id),
        spotChoices: spotChoices[id],
      },
    ])
  );
  return mount(MapRequiredItemsSummary, {
    props: { mapId: 'customs', tasks, objectiveVisibility },
    global: {
      provide: { [jumpToMapObjectiveKey as symbol]: jumpToMapObjective },
      mocks: { $t: (key: string) => key },
      stubs: {
        UIcon: true,
        AppTooltip: { props: ['text'], template: '<slot />' },
        AcceptedItemsPopover: {
          props: ['items'],
          template: '<i data-any-of>{{ items.map((entry) => entry.id).join() }}</i>',
        },
        NuxtLink: {
          props: ['to', 'replace'],
          template: '<a :data-to="JSON.stringify(to)"><slot /></a>',
        },
      },
    },
  });
};
type Wrapper = ReturnType<typeof mountSummary>;
/** Players -> "task: item ids". */
const readRows = (wrapper: Wrapper) =>
  Object.fromEntries(
    wrapper.findAll('[data-players]').map((group) => [
      group.attributes('data-players'),
      group.findAll('[data-task]').map((row) => {
        const items = row.findAll('[data-item]').map((chip) => chip.attributes('data-item'));
        return `${row.attributes('data-task')} ${items.join(' ')}`;
      }),
    ])
  );
/** Players -> chip texts, with quantities. */
const readChips = (wrapper: Wrapper) =>
  Object.fromEntries(
    wrapper
      .findAll('[data-players]')
      .map((group) => [
        group.attributes('data-players'),
        group.findAll('[data-item]').map((chip) => chip.text().replace(/\s+/g, ' ')),
      ])
  );
const headings = (wrapper: Wrapper) => wrapper.findAll('h4').map((heading) => heading.text());
describe('MapRequiredItemsSummary', () => {
  const camera = makeTask('camera', plant('camera-obj', [item('cam')], { count: 3 }));
  const poster = makeTask('poster', plant('poster-obj', [item('post')]));
  const deal = makeTask('deal', plant('deal-obj', [item('dvl')]));
  beforeEach(() => {
    setActivePinia(createPinia());
    mateProgress.taskObjectives = {};
    jumpToMapObjective.mockClear();
    preferences.getPinnedTaskIds = [];
    preferences.getMapShowPinnedObjectives = true;
    preferences.getMapShowSelfObjectives = true;
    preferences.getMapShowTeamObjectives = true;
  });
  it('lists items once for the players who share them and names everyone who needs them', () => {
    const wrapper = mountSummary([poster, camera, deal], {
      'poster-obj': ['mate'],
      'camera-obj': ['self', 'mate', 'third'],
      'deal-obj': ['self'],
    });
    expect(readRows(wrapper)).toEqual({
      'self,mate,third': ['camera item:cam'],
      self: ['deal item:dvl'],
      mate: ['poster item:post'],
    });
    expect(headings(wrapper)).toEqual([
      'required_by_you_and|Name-mate and Name-third',
      'required_by_you',
      'required_by|Name-mate',
    ]);
  });
  it('splits a task when players have different objectives left', () => {
    const task = makeTask('split', plant('first', [item('a')]), plant('second', [item('b')]));
    const wrapper = mountSummary([task], { first: ['self', 'mate'], second: ['mate'] });
    expect(readRows(wrapper)).toEqual({ 'self,mate': ['split item:a'], mate: ['split item:b'] });
  });
  it('leaves out player names when only the local player has items', () => {
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readRows(wrapper)).toEqual({ self: ['camera item:cam'] });
    expect(headings(wrapper)).toEqual([]);
  });
  it('links the task name to its card and keeps the open map', () => {
    const wrapper = mountSummary([poster], { 'poster-obj': ['mate'] });
    const link = wrapper.get('[data-task="poster"] a');
    expect(link.text()).toBe('Task poster');
    expect(JSON.parse(link.attributes('data-to')!)).toEqual({
      query: {
        map: 'customs',
        recommendation: 'squad',
        task: 'poster',
        highlightObjective: 'poster-obj',
      },
    });
  });
  it('shows an item on the map and moves to its next location on each click', async () => {
    const task = makeTask('cams', plant('c1', [item('cam')]), plant('c2', [item('cam')]));
    const wrapper = mountSummary([task], { c1: ['self'], c2: ['self'] });
    const button = wrapper.get('[data-item="item:cam"] button');
    expect(button.attributes('aria-label')).toBe('show_item_location|cam|1|2');
    await button.trigger('click');
    expect(button.attributes('aria-label')).toBe('show_item_location|cam|2|2');
    await button.trigger('click');
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['c1'], ['c2'], ['c1']]);
  });
  it('offers no map button for an item without a marker on this map', async () => {
    const wrapper = mountSummary([poster], { 'poster-obj': ['self'] }, ['poster-obj']);
    expect(wrapper.find('[data-item="item:post"] button').exists()).toBe(false);
    await wrapper.get('[data-item="item:post"] span').trigger('click');
    expect(jumpToMapObjective).not.toHaveBeenCalled();
  });
  it('shows alternatives as one choice and adds up quantities', () => {
    const ammo = [item('m61'), item('m80')];
    const task = makeTask(
      'deal',
      plant('scope', [item('scope')], { count: 2 }),
      plant('scope-again', [item('scope')]),
      plant('ammo', ammo),
      plant('ammo-again', [...ammo].reverse(), { count: 2 })
    );
    const self = ['self'];
    const wrapper = mountSummary([task], {
      scope: self,
      'scope-again': self,
      ammo: self,
      'ammo-again': self,
    });
    expect(readRows(wrapper)).toEqual({ self: ['deal item:scope item:m61,m80'] });
    expect(wrapper.get('[data-item="item:scope"]').text()).toContain('x3');
    expect(wrapper.get('[data-item="item:m61,m80"]').text()).toContain('x3');
    expect(wrapper.findAll('[data-any-of]').map((entry) => entry.text())).toEqual(['m61,m80']);
  });
  it('updates the quantity when the player records or undoes partial progress', async () => {
    const progress = useNeededItemProgress();
    const need = {
      needType: 'taskObjective' as const,
      taskId: 'camera',
      id: 'camera-obj',
      item: { id: 'cam' },
      count: 3,
    };
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'] });
    progress.increase(need);
    await nextTick();
    expect(readChips(wrapper)).toEqual({ self: ['cam x2'] });
    progress.increase(need);
    progress.increase(need);
    await nextTick();
    // All collected, but still to be placed in the raid.
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'] });
    progress.decrease(need);
    await nextTick();
    expect(readChips(wrapper)).toEqual({ self: ['cam'] });
  });
  it('lists every item again when a completed quest is reopened', () => {
    const store = useTarkovStore();
    const options = { store, taskId: 'camera', tasksMap: new Map([['camera', camera]]) };
    completeTaskForProgress(options);
    uncompleteTaskForProgress(options);
    expect(store.getObjectiveCount('camera-obj')).toBe(3);
    expect(store.isTaskObjectiveComplete('camera-obj')).toBe(false);
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'] });
  });
  it('counts progress per objective so extra items on one never cover another', () => {
    const store = useTarkovStore();
    store.setObjectiveCount('a', 2);
    store.setObjectiveCount('b', 1);
    store.setObjectiveCount('surplus', 6);
    const objectives = [
      plant('a', [item('cam')], { count: 3 }),
      plant('b', [item('cam')], { count: 4 }),
      plant('surplus', [item('cam')], { count: 2 }),
    ];
    const self = ['self'];
    const wrapper = mountSummary([makeTask('cams', ...objectives)], {
      a: self,
      b: self,
      surplus: self,
    });
    expect(readChips(wrapper)).toEqual({ self: ['cam x6'] });
  });
  it.each([-1, NaN])('ignores an invalid saved count (%s)', (count) => {
    useTarkovStore().$patch({ pvp: { taskObjectives: { 'camera-obj': { count } } } });
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'] });
  });
  it('reads only the current game mode', async () => {
    const store = useTarkovStore();
    store.setObjectiveCount('camera-obj', 2);
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readChips(wrapper)).toEqual({ self: ['cam'] });
    store.currentGameMode = 'pve';
    await nextTick();
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'] });
  });
  it("uses each player's own progress and separates different quantities", async () => {
    const both = { 'camera-obj': ['self', 'mate'] };
    const wrapper = mountSummary([camera], both);
    expect(readChips(wrapper)).toEqual({ 'self,mate': ['cam x3'] });
    mateProgress.taskObjectives = { 'camera-obj': { count: 1 } };
    await nextTick();
    expect(readChips(wrapper)).toEqual({ self: ['cam x3'], mate: ['cam x2'] });
    useTarkovStore().setObjectiveCount('camera-obj', 2);
    await nextTick();
    expect(readChips(wrapper)).toEqual({ self: ['cam'], mate: ['cam x2'] });
  });
  it('shares one key row when players have different counts on an objective without items', () => {
    mateProgress.taskObjectives = { kills: { count: 1 } };
    const task = makeTask(
      'hunt',
      plant('kills', [], { type: 'shoot', count: 2, requiredKeys: [[item('key')]] })
    );
    const wrapper = mountSummary([task], { kills: ['self', 'mate'] });
    expect(readRows(wrapper)).toEqual({ 'self,mate': ['hunt key:key'] });
  });
  it('lists a shared key once when players have different item quantities left', () => {
    useTarkovStore().setObjectiveCount('mark', 2);
    mateProgress.taskObjectives = { mark: { count: 1 } };
    const task = makeTask(
      'marks',
      plant('mark', [item('marker')], { count: 3, requiredKeys: [[item('key')]] })
    );
    const wrapper = mountSummary([task], { mark: ['self', 'mate'] });
    expect(readChips(wrapper)).toEqual({
      'self,mate': ['key'],
      self: ['marker'],
      mate: ['marker x2'],
    });
  });
  it('keeps the item and keys of an unfinished objective when its item count is full', () => {
    useTarkovStore().setObjectiveCount('mark', 1);
    const task = makeTask(
      'mark-task',
      plant('mark', [item('marker')], { requiredKeys: [[item('key')]] })
    );
    const wrapper = mountSummary([task], { mark: ['self'] });
    expect(readRows(wrapper)).toEqual({ self: ['mark-task item:marker key:key'] });
  });
  it('lists a key once however many doors it opens', () => {
    const mark = (id: string, requiredKeys: TarkovItem[][]) =>
      plant(id, [], { type: 'mark', requiredKeys });
    const task = makeTask(
      'keys',
      mark('k1', [[item('key-b'), item('key-a')]]),
      mark('k2', [[item('key-a'), item('key-b')], [item('key-c')]])
    );
    const wrapper = mountSummary([task], { k1: ['self'], k2: ['self'] });
    expect(readRows(wrapper)).toEqual({ self: ['keys key:key-a,key-b key:key-c'] });
    expect(wrapper.text()).not.toMatch(/x\d/);
  });
  it('merges a shared key across task objectives when squad members are at different stages', async () => {
    const key = [[item('blue-card')]];
    const task = makeTask(
      'terragroup',
      plant('visit', [], { type: 'visit', requiredKeys: key }),
      plant('flash-drive', [], { type: 'findQuestItem', requiredKeys: key })
    );
    const wrapper = mountSummary([task], {
      visit: ['mate'],
      'flash-drive': ['self', 'mate'],
    });
    expect(readRows(wrapper)).toEqual({ 'self,mate': ['terragroup key:blue-card'] });
    const link = wrapper.get('[data-task="terragroup"] a');
    expect(JSON.parse(link.attributes('data-to')!).query.highlightObjective).toBe('flash-drive');
    const button = wrapper.get('[data-item="key:blue-card"] button');
    expect(button.attributes('aria-label')).toBe('show_item_location|blue-card|1|2');
    await button.trigger('click');
    await button.trigger('click');
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['visit'], ['flash-drive'], ['visit']]);
  });
  it('merges a shared key across objectives needed by different players and keeps canonical group order', async () => {
    const key = [[item('blue-card')]];
    const task = makeTask(
      'terragroup',
      plant('visit', [], { type: 'visit', requiredKeys: key }),
      plant('flash-drive', [item('marker')], { requiredKeys: key })
    );
    const wrapper = mountSummary([task], { visit: ['mate'], 'flash-drive': ['self', 'mate'] }, [], {
      visit: 2,
      'flash-drive': 3,
    });
    expect(readRows(wrapper)).toEqual({
      'self,mate': ['terragroup item:marker key:blue-card'],
    });
    expect(
      wrapper.findAll('[data-players]').map((group) => group.attributes('data-players'))
    ).toEqual(['self,mate']);
    expect(wrapper.find('[data-item="key:blue-card"] [data-spot-choices]').exists()).toBe(false);
  });
  it('merges a shared key when disjoint squad members each need a different objective', async () => {
    const key = [[item('blue-card')]];
    const task = makeTask(
      'terragroup',
      plant('visit', [], { type: 'visit', requiredKeys: key }),
      plant('flash-drive', [], { type: 'findQuestItem', requiredKeys: key })
    );
    const wrapper = mountSummary([task], { visit: ['mate'], 'flash-drive': ['self'] });
    expect(readRows(wrapper)).toEqual({ 'self,mate': ['terragroup key:blue-card'] });
    const link = wrapper.get('[data-task="terragroup"] a');
    expect(JSON.parse(link.attributes('data-to')!).query.highlightObjective).toBe('flash-drive');
    const button = wrapper.get('[data-item="key:blue-card"] button');
    await button.trigger('click');
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['visit'], ['flash-drive']]);
  });
  it('skips other maps, items to hand in, and objectives nobody needs', () => {
    const task = makeTask(
      'mixed',
      plant('elsewhere', [item('a')], { maps: [{ id: 'shoreline' }] as TaskObjective['maps'] }),
      plant('hand-in', [item('b')], { type: 'giveItem' }),
      plant('done', [item('c')]),
      plant('unknown', [item('d')])
    );
    const wrapper = mountSummary([task], { elsewhere: ['self'], 'hand-in': ['self'], done: [] });
    expect(wrapper.find('[data-testid="map-required-items"]').exists()).toBe(false);
  });
  it('puts pinned tasks first with the pinned marker color', () => {
    preferences.getPinnedTaskIds = ['poster'];
    const wrapper = mountSummary([camera, poster], {
      'camera-obj': ['self'],
      'poster-obj': ['self'],
    });
    expect(readRows(wrapper)).toEqual({ self: ['poster item:post', 'camera item:cam'] });
    expect(wrapper.get('[data-task="poster"]').html()).toContain('#123456');
    expect(wrapper.get('[data-task="camera"]').html()).not.toContain('#123456');
  });
  it.each([
    {
      off: 'getMapShowTeamObjectives',
      left: { 'self,mate': ['poster item:post'], self: ['camera item:cam'] },
    },
    {
      off: 'getMapShowSelfObjectives',
      left: { 'self,mate': ['poster item:post'], mate: ['camera item:cam'] },
    },
    { off: 'getMapShowPinnedObjectives', left: { 'self,mate': ['camera item:cam'] } },
  ] as const)('follows the marker toggles: $off off', ({ off, left }) => {
    preferences.getPinnedTaskIds = ['poster'];
    preferences[off] = false;
    const both = ['self', 'mate'];
    const wrapper = mountSummary([camera, poster], { 'camera-obj': both, 'poster-obj': both });
    expect(readRows(wrapper)).toEqual(left);
  });
  it('says when any one of several spots is enough', async () => {
    const needed = { 'poster-obj': ['self'], 'deal-obj': ['self'] };
    const wrapper = mountSummary([poster, deal], needed, [], { 'poster-obj': 5 });
    expect(wrapper.findAll('[data-spot-choices]').map((note) => note.text())).toEqual([
      'any_spot|5',
    ]);
    const button = wrapper.get('[data-task="poster"] button');
    expect(button.attributes('aria-label')).toBe('show_item_spots|post|5');
    await button.trigger('click');
    expect(jumpToMapObjective).toHaveBeenCalledExactlyOnceWith('poster-obj');
  });
  it('leaves the number out when an item is used at several objectives', () => {
    const task = makeTask('two', plant('a', [item('post')]), plant('b', [item('post')]));
    const wrapper = mountSummary([task], { a: ['self'], b: ['self'] }, [], { a: 5, b: 3 });
    expect(wrapper.find('[data-spot-choices]').exists()).toBe(false);
  });
  it('offers no map link for a marker hidden by its category', () => {
    preferences.getMapShowSelfObjectives = false;
    const wrapper = mountSummary([poster], { 'poster-obj': ['self', 'mate'] });
    expect(readRows(wrapper)).toEqual({ mate: ['poster item:post'] });
    expect(wrapper.find('[data-item] button').exists()).toBe(false);
  });
});
