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
}));
mockNuxtImport('useRoute', () => () => ({ query: { map: 'customs', recommendation: 'squad' } }));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    getDisplayName: (id: string) => `Name-${id}`,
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
const makeVisibility = (
  neededBy: Record<string, string[]>,
  unmarked: string[] = [],
  spotChoices: Record<string, number> = {}
) =>
  new Map<string, MapObjectiveVisibility>(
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
const mountSummary = (tasks: Task[], ...visibility: Parameters<typeof makeVisibility>) =>
  mount(MapRequiredItemsSummary, {
    props: { mapId: 'customs', tasks, objectiveVisibility: makeVisibility(...visibility) },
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
type Wrapper = ReturnType<typeof mountSummary>;
const cleanText = (text: string) => text.replace(/\s+/g, ' ').trim();
/** "item total (each player's share)". */
const readItem = (chip: ReturnType<Wrapper['get']>) => {
  const total = cleanText(chip.get('button, span').text());
  const players = chip.findAll('[data-player]').map((player) => cleanText(player.text()));
  return players.length > 0 ? `${total} (${players.join(', ')})` : total;
};
/** Task and its items, in the order shown. */
const readRows = (wrapper: Wrapper) =>
  wrapper
    .findAll('[data-task]')
    .map((row) => [row.attributes('data-task'), ...row.findAll('[data-item]').map(readItem)]);
describe('MapRequiredItemsSummary', () => {
  const camera = makeTask('camera', plant('camera-obj', [item('cam')], { count: 3 }));
  const poster = makeTask('poster', plant('poster-obj', [item('post')]));
  const deal = makeTask('deal', plant('deal-obj', [item('dvl')]));
  beforeEach(() => {
    setActivePinia(createPinia());
    jumpToMapObjective.mockClear();
    preferences.getPinnedTaskIds = [];
    preferences.getMapShowPinnedObjectives = true;
    preferences.getMapShowSelfObjectives = true;
    preferences.getMapShowTeamObjectives = true;
  });
  it("adds up everyone's items and names each player's share", () => {
    const wrapper = mountSummary([poster, camera, deal], {
      'poster-obj': ['mate'],
      'camera-obj': ['self', 'mate', 'third'],
      'deal-obj': ['self'],
    });
    // The local player's quests come before those only teammates need.
    expect(readRows(wrapper)).toEqual([
      ['camera', 'cam x9 (you 3, Name-mate 3, Name-third 3)'],
      ['deal', 'dvl (you)'],
      ['poster', 'post (Name-mate)'],
    ]);
  });
  it.each([
    {
      done: 'nothing is done',
      left: { first: ['self', 'mate'], second: ['self', 'mate'] },
      shown: 'marker x4 (you 2, Name-mate 2)',
    },
    {
      done: 'the player did the first objective',
      left: { first: ['mate'], second: ['self', 'mate'] },
      shown: 'marker x3 (you 1, Name-mate 2)',
    },
    {
      done: 'the player did the last objective',
      left: { first: ['self', 'mate'], second: ['mate'] },
      shown: 'marker x3 (you 1, Name-mate 2)',
    },
    {
      done: 'the player did both objectives',
      left: { first: ['mate'], second: ['mate'] },
      shown: 'marker x2 (Name-mate)',
    },
    {
      done: 'each player did a different objective',
      left: { first: ['self'], second: ['mate'] },
      shown: 'marker x2 (you 1, Name-mate 1)',
    },
  ])('counts a shared item for the whole squad when $done', ({ left, shown }) => {
    const mark = (id: string) => plant(id, [], { type: 'mark', markerItem: item('marker') });
    const wrapper = mountSummary([makeTask('trucks', mark('first'), mark('second'))], left);
    expect(readRows(wrapper)).toEqual([['trucks', shown]]);
  });
  it('adds up different quantities per player', () => {
    const task = makeTask(
      'stash',
      plant('small', [item('cash')], { count: 2 }),
      plant('large', [item('cash')], { count: 5 })
    );
    const wrapper = mountSummary([task], { small: ['self', 'mate'], large: ['mate', 'third'] });
    expect(readRows(wrapper)).toEqual([['stash', 'cash x14 (you 2, Name-mate 7, Name-third 5)']]);
  });
  it('lists a quest once when players have different objectives left', () => {
    const task = makeTask('split', plant('first', [item('a')]), plant('second', [item('b')]));
    const wrapper = mountSummary([task], { first: ['mate'], second: ['self', 'mate'] });
    expect(readRows(wrapper)).toEqual([['split', 'b x2 (you 1, Name-mate 1)', 'a (Name-mate)']]);
    // The quest link leads to an objective the local player still needs.
    expect(wrapper.get('a').attributes('data-to')).toContain('"highlightObjective":"second"');
  });
  it('jumps to an objective the local player still needs first', async () => {
    const task = makeTask('cams', plant('c1', [item('cam')]), plant('c2', [item('cam')]));
    const wrapper = mountSummary([task], { c1: ['mate'], c2: ['self', 'mate'] });
    const button = wrapper.get('[data-item="item:cam"] button');
    await button.trigger('click');
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['c2'], ['c1']]);
  });
  it('starts again at an objective the local player still needs after one is done', async () => {
    const task = makeTask('cams', plant('c1', [item('cam')]), plant('c2', [item('cam')]));
    const wrapper = mountSummary([task], { c1: ['self', 'mate'], c2: ['self', 'mate'] });
    const button = wrapper.get('[data-item="item:cam"] button');
    await button.trigger('click');
    await wrapper.setProps({
      objectiveVisibility: makeVisibility({ c1: ['mate'], c2: ['self', 'mate'] }),
    });
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['c1'], ['c2']]);
  });
  it('leaves out player names when only the local player has items', () => {
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readRows(wrapper)).toEqual([['camera', 'cam x3']]);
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
    expect(readRows(wrapper)).toEqual([['deal', 'scope x3', 'm61 x3']]);
    expect(wrapper.findAll('[data-any-of]').map((entry) => entry.text())).toEqual(['m61,m80']);
  });
  it('adds up alternatives for the whole squad', () => {
    const ammo = [item('m61'), item('m80')];
    const task = makeTask('ammo', plant('a', ammo), plant('b', [...ammo].reverse(), { count: 2 }));
    const wrapper = mountSummary([task], { a: ['self', 'mate'], b: ['mate'] });
    expect(readRows(wrapper)).toEqual([['ammo', 'm61 x4 (you 1, Name-mate 3)']]);
    expect(wrapper.findAll('[data-any-of]')).toHaveLength(1);
  });
  it('keeps the full quantity while items are only collected', async () => {
    const progress = useNeededItemProgress();
    const need = {
      needType: 'taskObjective' as const,
      taskId: 'camera',
      id: 'camera-obj',
      item: { id: 'cam' },
      count: 3,
    };
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    for (const collected of [1, 2, 3]) {
      progress.increase(need);
      await nextTick();
      expect(useTarkovStore().getObjectiveCount('camera-obj')).toBe(collected);
      expect(readRows(wrapper)).toEqual([['camera', 'cam x3']]);
    }
  });
  it('lists every item again when a completed quest is reopened', () => {
    const store = useTarkovStore();
    const options = { store, taskId: 'camera', tasksMap: new Map([['camera', camera]]) };
    completeTaskForProgress(options);
    uncompleteTaskForProgress(options);
    expect(store.getObjectiveCount('camera-obj')).toBe(3);
    expect(store.isTaskObjectiveComplete('camera-obj')).toBe(false);
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readRows(wrapper)).toEqual([['camera', 'cam x3']]);
  });
  it('lists a key once for everyone who needs it for any objective of the quest', async () => {
    const visit = (id: string) => plant(id, [], { type: 'visit', requiredKeys: [[item('card')]] });
    const task = makeTask('employee', visit('drive'), visit('room'));
    const wrapper = mountSummary([task], { drive: ['mate'], room: ['self', 'mate'] });
    expect(readRows(wrapper)).toEqual([['employee', 'card (you, Name-mate)']]);
    const button = wrapper.get('[data-item="key:card"] button');
    await button.trigger('click');
    await button.trigger('click');
    expect(jumpToMapObjective.mock.calls).toEqual([['room'], ['drive']]);
  });
  it('lists the items and keys of one objective together', () => {
    const task = makeTask(
      'mark-task',
      plant('mark', [item('marker')], { requiredKeys: [[item('key')]] })
    );
    const wrapper = mountSummary([task], { mark: ['self', 'mate'] });
    // Everyone uses up a marker, but one key opens the door for both.
    expect(readRows(wrapper)).toEqual([
      ['mark-task', 'marker x2 (you 1, Name-mate 1)', 'key (you, Name-mate)'],
    ]);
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
    expect(readRows(wrapper)).toEqual([['keys', 'key-b', 'key-c']]);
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
      'poster-obj': ['mate'],
    });
    expect(readRows(wrapper)).toEqual([
      ['poster', 'post (Name-mate)'],
      ['camera', 'cam x3 (you)'],
    ]);
    expect(wrapper.get('[data-task="poster"]').html()).toContain('#123456');
    expect(wrapper.get('[data-task="camera"]').html()).not.toContain('#123456');
  });
  it.each([
    {
      off: 'getMapShowTeamObjectives',
      left: [
        ['poster', 'post x2 (you 1, Name-mate 1)'],
        ['camera', 'cam x3 (you)'],
      ],
    },
    {
      off: 'getMapShowSelfObjectives',
      left: [
        ['poster', 'post x2 (you 1, Name-mate 1)'],
        ['camera', 'cam x3 (Name-mate)'],
      ],
    },
    {
      off: 'getMapShowPinnedObjectives',
      left: [['camera', 'cam x6 (you 3, Name-mate 3)']],
    },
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
    expect(readRows(wrapper)).toEqual([['poster', 'post (Name-mate)']]);
    expect(wrapper.find('[data-item] button').exists()).toBe(false);
  });
});
