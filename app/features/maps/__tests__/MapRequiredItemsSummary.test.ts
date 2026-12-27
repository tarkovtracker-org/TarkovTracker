import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import MapRequiredItemsSummary from '@/features/maps/MapRequiredItemsSummary.vue';
import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
import type { TarkovItem, Task, TaskObjective } from '@/types/tarkov';
const ObjectiveRequiredItems = defineComponent({
  name: 'ObjectiveRequiredItems',
  template: '<div :data-variant="variant" />',
  props: ['equipment', 'acceptedEquipment', 'requiredKeys', 'counts', 'variant', 'fullNames'],
});
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, values?: { name?: string }) => [key, values?.name].filter(Boolean).join(':'),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({ getDisplayName: (id: string) => `Name of ${id}` }),
}));
const preferences = {
  getPinnedTaskIds: [] as string[],
  getMapShowPinnedObjectives: true,
  getMapShowSelfObjectives: true,
  getMapShowTeamObjectives: true,
  getMapMarkerColors: { PINNED_OBJECTIVE: '#123456' },
};
vi.mock('@/stores/usePreferences', () => ({ usePreferencesStore: () => preferences }));
const item = (id: string): TarkovItem => ({ id, name: id, shortName: id }) as TarkovItem;
const plant = (id: string, items: TarkovItem[], extra: Partial<TaskObjective> = {}) =>
  ({ id, type: 'plantItem', maps: [{ id: 'customs' }], items, ...extra }) as TaskObjective;
const makeTask = (id: string, ...objectives: TaskObjective[]): Task =>
  ({ id, name: `Task ${id}`, objectives }) as Task;
const needs = (entries: Record<string, string[]>): ReadonlyMap<string, MapObjectiveVisibility> =>
  new Map(Object.entries(entries).map(([id, neededBy]) => [id, { category: 'self', neededBy }]));
const mountSummary = (tasks: Task[], neededBy: Record<string, string[]>) =>
  mount(MapRequiredItemsSummary, {
    props: { mapId: 'customs', tasks, objectiveVisibility: needs(neededBy) },
    global: { stubs: { UIcon: true, ObjectiveRequiredItems }, mocks: { $t: (key: string) => key } },
  });
type RowProps = {
  variant: string;
  equipment?: TarkovItem[];
  acceptedEquipment?: TarkovItem[][];
  requiredKeys?: TarkovItem[][];
};
type Wrapper = ReturnType<typeof mountSummary>;
const ids = (items: TarkovItem[] = []) => items.map((entry) => entry.id);
/** Player -> task -> what the row asks for. */
const readRows = (wrapper: Wrapper) =>
  wrapper.findAll('[data-player]').map((player) => ({
    player: player.attributes('data-player'),
    tasks: player.findAll('[data-task]').map((row) => {
      const parts: VueWrapper[] = row.findAllComponents(ObjectiveRequiredItems);
      const props = (variant: string) =>
        parts.map((part) => part.props() as RowProps).find((entry) => entry.variant === variant);
      return {
        id: row.attributes('data-task'),
        items: ids(props('equipment')?.equipment),
        anyOf: (props('equipment')?.acceptedEquipment ?? []).map(ids),
        keys: (props('keys')?.requiredKeys ?? []).map(ids),
      };
    }),
  }));
const row = (id: string, items: string[], anyOf: string[][] = [], keys: string[][] = []) => ({
  id,
  items,
  anyOf,
  keys,
});
describe('MapRequiredItemsSummary', () => {
  const camera = makeTask('camera', plant('camera-obj', [item('camera')], { count: 3 }));
  const poster = makeTask('poster', plant('poster-obj', [item('poster')]));
  beforeEach(() => {
    preferences.getPinnedTaskIds = [];
    preferences.getMapShowPinnedObjectives = true;
    preferences.getMapShowSelfObjectives = true;
    preferences.getMapShowTeamObjectives = true;
  });
  it('lists items a teammate needs under their name and task', () => {
    const wrapper = mountSummary([poster, camera], {
      'poster-obj': ['mate'],
      'camera-obj': ['self', 'mate'],
    });
    expect(readRows(wrapper)).toEqual([
      { player: 'self', tasks: [row('camera', ['camera'])] },
      { player: 'mate', tasks: [row('poster', ['poster']), row('camera', ['camera'])] },
    ]);
    expect(wrapper.findAll('h4').map((heading) => heading.text())).toEqual([
      'page.tasks.map.required_by_you',
      'page.tasks.map.required_by:Name of mate',
    ]);
    expect(wrapper.get('[data-player="mate"]').text()).toContain('Task poster');
  });
  it('leaves out player names when only the local player has items', () => {
    const wrapper = mountSummary([camera], { 'camera-obj': ['self'] });
    expect(readRows(wrapper)).toEqual([{ player: 'self', tasks: [row('camera', ['camera'])] }]);
    expect(wrapper.find('h4').exists()).toBe(false);
  });
  it('names the teammate when only they have items', () => {
    const wrapper = mountSummary([poster], { 'poster-obj': ['mate'] });
    expect(readRows(wrapper)).toEqual([{ player: 'mate', tasks: [row('poster', ['poster'])] }]);
    expect(wrapper.get('h4').text()).toBe('page.tasks.map.required_by:Name of mate');
  });
  it('shows alternatives as one choice and adds up quantities', () => {
    const ammo = [item('m61'), item('m80')];
    const wrapper = mountSummary(
      [
        makeTask(
          'deal',
          plant('scope', [item('scope')], { count: 2 }),
          plant('scope-again', [item('scope')]),
          plant('ammo', ammo),
          plant('ammo-again', [...ammo].reverse(), { count: 2 })
        ),
      ],
      { scope: ['self'], 'scope-again': ['self'], ammo: ['self'], 'ammo-again': ['self'] }
    );
    const [player] = readRows(wrapper);
    expect(player!.tasks[0]!.items).toEqual(['scope']);
    expect(player!.tasks[0]!.anyOf.map((group: string[]) => [...group].sort())).toEqual([
      ['m61', 'm80'],
    ]);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('counts')).toEqual({
      scope: 3,
      'm61,m80': 3,
    });
  });
  it('keeps key alternatives grouped and lists a repeated group once', () => {
    const mark = (id: string, requiredKeys: TarkovItem[][]) =>
      plant(id, [], { type: 'mark', requiredKeys });
    const wrapper = mountSummary(
      [
        makeTask(
          'keys',
          mark('k1', [[item('key-b'), item('key-a')]]),
          mark('k2', [[item('key-a'), item('key-b')], [item('key-c')]])
        ),
      ],
      { k1: ['self'], k2: ['self'] }
    );
    expect(readRows(wrapper)[0]!.tasks).toEqual([
      row('keys', [], [], [['key-a', 'key-b'], ['key-c']]),
    ]);
  });
  it('skips other maps, items to hand in, and objectives nobody needs', () => {
    const wrapper = mountSummary(
      [
        makeTask(
          'mixed',
          plant('elsewhere', [item('a')], { maps: [{ id: 'shoreline' }] as TaskObjective['maps'] }),
          plant('hand-in', [item('b')], { type: 'giveItem' }),
          plant('done', [item('c')]),
          plant('unknown', [item('d')])
        ),
      ],
      { elsewhere: ['self'], 'hand-in': ['self'], done: [] }
    );
    expect(wrapper.find('[data-testid="map-required-items"]').exists()).toBe(false);
  });
  it('puts pinned tasks first with the pinned marker color', () => {
    preferences.getPinnedTaskIds = ['poster'];
    const wrapper = mountSummary([camera, poster], {
      'camera-obj': ['self'],
      'poster-obj': ['self'],
    });
    expect(readRows(wrapper)[0]!.tasks.map((task) => task.id)).toEqual(['poster', 'camera']);
    expect(wrapper.get('[data-task="poster"]').html()).toContain('#123456');
    expect(wrapper.get('[data-task="camera"]').html()).not.toContain('#123456');
  });
  it.each([
    { off: 'getMapShowTeamObjectives', left: ['self:pin', 'self:camera', 'mate:pin'] },
    { off: 'getMapShowSelfObjectives', left: ['self:pin', 'mate:pin', 'mate:camera'] },
    { off: 'getMapShowPinnedObjectives', left: ['self:camera', 'mate:camera'] },
  ] as const)('follows the marker toggles: $off off', ({ off, left }) => {
    preferences.getPinnedTaskIds = ['pin'];
    preferences[off] = false;
    const both = ['self', 'mate'];
    const wrapper = mountSummary([camera, makeTask('pin', plant('pin-obj', [item('p')]))], {
      'camera-obj': both,
      'pin-obj': both,
    });
    expect(
      readRows(wrapper).flatMap(({ player, tasks }) => tasks.map((task) => `${player}:${task.id}`))
    ).toEqual(left);
  });
});
