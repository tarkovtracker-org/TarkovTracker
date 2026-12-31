// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ObjectiveCountControls from '@/features/tasks/ObjectiveCountControls.vue';
import ObjectiveItemDisplay from '@/features/tasks/ObjectiveItemDisplay.vue';
import ObjectiveRequiredItems from '@/features/tasks/ObjectiveRequiredItems.vue';
import TaskObjective from '@/features/tasks/TaskObjective.vue';
import type { TaskObjective as Objective } from '@/types/tarkov';
const { team, toggle, setCount, fullObjectives, isComplete, isTaskComplete } = vi.hoisted(() => ({
  team: {
    userTeam: null as string | null,
    view: 'self',
    unlockedTasks: {},
    completions: {},
    hide: {} as Record<string, boolean>,
  },
  toggle: vi.fn(),
  setCount: vi.fn(),
  fullObjectives: [] as Objective[],
  isComplete: vi.fn(() => false),
  isTaskComplete: vi.fn(() => false),
}));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    objectives: fullObjectives,
    getObjectiveModeCountDifference: () => null,
  }),
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({ getTaskUserView: team.view, teamHide: team.hide }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    unlockedTasks: team.unlockedTasks,
    objectiveCompletions: team.completions,
    visibleTeamStores: { self: {}, mate: {}, locked: {} },
  }),
}));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStoreWithSupabase: () => ({ systemStore: { userTeam: team.userTeam } }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    isTaskObjectiveComplete: isComplete,
    isTaskComplete,
    isTaskFailed: () => false,
    getCurrentGameMode: () => 'pvp',
    getObjectiveCount: () => 0,
    toggleTaskObjectiveComplete: toggle,
    setObjectiveCount: setCount,
  }),
}));
const createWrapper = (objective: Partial<Objective> = {}) =>
  mount(TaskObjective, {
    props: {
      objective: {
        id: 'objective-1',
        type: 'visit',
        description: 'Visit the location',
        ...objective,
      } as Objective,
    },
    global: {
      stubs: {
        UIcon: true,
        UBadge: true,
        AppTooltip: { template: '<div><slot /></div>' },
        ObjectiveRequiredItems: {
          name: 'ObjectiveRequiredItems',
          props: ['variant', 'requiredKeys', 'equipment', 'acceptedEquipment', 'paused'],
          template:
            '<objective-required-items-stub :data-row="variant"><slot /></objective-required-items-stub>',
        },
        ObjectiveNeedsBadge: {
          props: ['taskId', 'userIds'],
          template: '<b data-testid="needs">{{ taskId }}:{{ userIds.join() }}</b>',
        },
        ObjectiveItemDisplay: {
          props: ['primaryItem', 'acceptedItems', 'paused'],
          template: '<span data-testid="accepted-items"><button>Any item</button></span>',
        },
        // The count controls call useToast() in setup, which needs Nuxt composable
        // context this happy-dom fixture does not provide; they are not under test.
        ObjectiveCountControls: true,
      },
    },
  });
describe('TaskObjective interaction boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fullObjectives.length = 0;
    isComplete.mockReturnValue(false);
    isTaskComplete.mockReturnValue(false);
  });
  describe('needs badge', () => {
    beforeEach(() => {
      Object.assign(team, {
        userTeam: 'team-1',
        view: 'all',
        unlockedTasks: { 'task-1': { self: true, mate: true, locked: false } },
        completions: { 'objective-1': { self: true, mate: false, locked: false } },
      });
    });
    afterEach(() => {
      Object.assign(team, {
        userTeam: null,
        view: 'self',
        unlockedTasks: {},
        completions: {},
        hide: {},
      });
    });
    const key = [{ id: 'key' }];
    it.each([
      ['equipment', { type: 'plantItem', items: [{ id: 'poster' }], requiredKeys: [key] }],
      ['keys', { type: 'visit', requiredKeys: [key] }],
    ])('sits in the %s row', (row, objective) => {
      const wrapper = createWrapper({ taskId: 'task-1', ...objective });
      expect(wrapper.findAll('[data-testid="needs"]')).toHaveLength(1);
      expect(wrapper.get(`[data-row="${row}"] [data-testid="needs"]`).text()).toBe('task-1:mate');
    });
    it('sits beside accepted items, or after the description without an item row', () => {
      const items = [{ id: 'a' }, { id: 'b' }];
      const choice = createWrapper({ taskId: 'task-1', type: 'plantItem', items });
      expect(choice.findAll('[data-testid="needs"]')).toHaveLength(1);
      expect(choice.find('[data-objective-display] [data-testid="needs"]').exists()).toBe(true);
      const visit = createWrapper({ taskId: 'task-1' });
      const badge = visit.get('[data-testid="needs"]').element;
      expect(badge.parentElement?.textContent).toContain('Visit the location');
    });
    it('leaves you out while you are hidden from the team view', () => {
      team.completions = { 'objective-1': { self: false, mate: false, locked: false } };
      const needs = () => createWrapper({ taskId: 'task-1' }).get('[data-testid="needs"]').text();
      expect(needs()).toBe('task-1:self,mate');
      team.hide = { self: true };
      expect(needs()).toBe('task-1:mate');
    });
    it('stays hidden outside the whole-team view', () => {
      team.view = 'self';
      expect(createWrapper({ taskId: 'task-1' }).find('[data-testid="needs"]').exists()).toBe(
        false
      );
    });
  });
  it('labels an objective that counts in only one Lab variant', () => {
    const lab = { id: '5b0fc42d86f7744a585f9105' };
    const dark = { id: '6a294a5b5eb5f9a1700417b7' };
    const label = (maps: { id: string }[]) =>
      createWrapper({ maps }).find('[data-testid="objective-lab-lights"]');
    expect(label([lab]).text()).toBe('maps.lab_lights.on');
    expect(label([dark]).text()).toBe('maps.lab_lights.off');
    expect(label([lab, dark]).exists()).toBe(false);
  });
  it('activates the row once with Enter or Space', async () => {
    const wrapper = createWrapper();
    await wrapper.trigger('keydown', { key: 'Enter' });
    expect(toggle).toHaveBeenCalledTimes(1);
    await wrapper.trigger('keydown', { key: ' ' });
    expect(toggle).toHaveBeenCalledTimes(2);
  });
  it('does not toggle twice when the nested completion button is clicked', async () => {
    const wrapper = createWrapper();
    await wrapper.get('[data-objective-controls] button').trigger('click');
    expect(toggle).toHaveBeenCalledExactlyOnceWith('objective-1');
  });
  it('ignores control-container clicks and preserves nested Space defaults', async () => {
    const wrapper = createWrapper();
    await wrapper.get('[data-objective-controls]').trigger('click');
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    wrapper.get('[data-objective-controls] button').element.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(toggle).not.toHaveBeenCalled();
  });
  it('shows the full sell-item pool without the truncated equipment strip', async () => {
    const items = Array.from({ length: 3500 }, (_, index) => ({
      id: `item-${index}`,
      name: `Item ${index}`,
    }));
    const wrapper = createWrapper({
      type: 'sellItem',
      description: 'Sell any items to Prapor',
      count: 50,
      items,
    });
    const display = wrapper.getComponent(ObjectiveItemDisplay);
    expect(display.props('acceptedItems')).toEqual(items);
    expect(display.props('primaryItem')).toEqual(items[0]);
    expect(wrapper.find('objective-required-items-stub').exists()).toBe(false);
    expect(wrapper.text()).toContain('Sell any items to Prapor');
    expect(wrapper.find('u-icon-stub').attributes('name')).toBe('i-mdi-cart-arrow-up');
    expect(wrapper.getComponent(ObjectiveCountControls).props('neededCount')).toBe(50);
    await wrapper.get('[data-testid="accepted-items"]').trigger('click');
    await wrapper.get('[data-testid="accepted-items"] button').trigger('click');
    expect(toggle).not.toHaveBeenCalled();
    expect(setCount).not.toHaveBeenCalled();
  });
  it('uses a singular sell item when the accepted-item array is absent', () => {
    const item = { id: 'item-1', name: 'Sellable item' };
    const wrapper = createWrapper({ type: 'sellItem', item });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('primaryItem')).toEqual(item);
  });
  it('shows all distinct weapon alternatives apart from the other required equipment', async () => {
    const weapons = Array.from({ length: 55 }, (_, index) => ({
      id: `weapon-${index}`,
      name: `Weapon ${index}`,
    }));
    const mod = { id: 'mod' };
    const gear = { id: 'gear' };
    fullObjectives.push({
      id: 'objective-1',
      type: 'shoot',
      usingWeapon: [...weapons, weapons[0]!, { id: '' }],
      usingWeaponMods: [[mod]],
      wearing: [[gear]],
    });
    const wrapper = createWrapper({ type: 'shoot', usingWeapon: [weapons[0]!] });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('acceptedItems')).toEqual(weapons);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([mod, gear]);
    await wrapper.get('[data-testid="accepted-items"] button').trigger('click');
    expect(toggle).not.toHaveBeenCalled();
    expect(setCount).not.toHaveBeenCalled();
  });
  it('keeps a single required weapon and its mods visible inline', () => {
    const weapon = { id: 'weapon' };
    const mod = { id: 'mod' };
    const wrapper = createWrapper({ type: 'shoot', usingWeapon: weapon, usingWeaponMods: [mod] });
    expect(wrapper.findComponent(ObjectiveItemDisplay).exists()).toBe(false);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([weapon, mod]);
  });
  it('groups the hydrated stash pool and keeps independent equipment visible', async () => {
    const items = Array.from({ length: 8 }, (_, index) => ({ id: `ammo-pack-${index}` }));
    const equipment = { id: 'required-gear' };
    fullObjectives.push({
      id: 'objective-1',
      type: 'plantItem',
      items: [...items, items[0]!, { id: '' }],
      wearing: [[equipment]],
    });
    const wrapper = createWrapper({ type: 'plantItem', items: [items[0]!] });
    const display = wrapper.getComponent(ObjectiveItemDisplay);
    expect(display.props('primaryItem')).toEqual(items[0]);
    expect(display.props('acceptedItems')).toEqual(items);
    expect(wrapper.findAllComponents(ObjectiveRequiredItems)).toHaveLength(1);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([equipment]);
    await wrapper.get('[data-testid="accepted-items"] button').trigger('click');
    expect(toggle).not.toHaveBeenCalled();
    await wrapper.get('[data-objective-controls] button').trigger('click');
    expect(toggle).toHaveBeenCalledExactlyOnceWith('objective-1');
  });
  it('keeps a single stash item inline', () => {
    const item = { id: 'rifle' };
    const wrapper = createWrapper({ type: 'plantItem', items: [item] });
    expect(wrapper.findComponent(ObjectiveItemDisplay).exists()).toBe(false);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([item]);
  });
  it('groups use-any items without removing the equipment requirement', () => {
    const useAny = [{ id: 'yellow-flare' }, { id: 'green-flare' }];
    const equipment = { id: 'flare-pistol' };
    const wrapper = createWrapper({ type: 'useItem', useAny, usingWeapon: [equipment] });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('acceptedItems')).toEqual(useAny);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([equipment]);
  });
  it('keeps use-any equipment inline on other objective types', () => {
    const useAny = [{ id: 'first' }, { id: 'second' }];
    const wrapper = createWrapper({ type: 'shoot', useAny });
    expect(wrapper.findComponent(ObjectiveItemDisplay).exists()).toBe(false);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual(useAny);
  });
  it('keeps alternative weapon mods and wearable items in separate lists', () => {
    const mods = [{ id: 'mod-1' }, { id: 'mod-2' }];
    const headsets = ['headset-1', 'headset-2'].map((id) => ({
      id,
      properties: { propertiesType: 'ItemPropertiesHeadphone' },
    }));
    const weapon = { id: 'weapon' };
    const wrapper = createWrapper({
      type: 'shoot',
      usingWeapon: weapon,
      usingWeaponMods: mods.map((mod) => [mod]),
      wearing: headsets.map((headset) => [headset]),
    });
    const equipment = wrapper.getComponent(ObjectiveRequiredItems);
    expect(equipment.props()).toMatchObject({
      equipment: [weapon],
      acceptedEquipment: [mods, headsets],
    });
  });
  it('keeps equipment that must be worn or mounted together visible', () => {
    const mods = [{ id: 'suppressor' }, { id: 'scope' }];
    const beanie = { id: 'beanie', properties: { propertiesType: 'ItemPropertiesHelmet' } };
    const glasses = { id: 'glasses', properties: { propertiesType: 'ItemPropertiesGlasses' } };
    const wrapper = createWrapper({
      type: 'shoot',
      usingWeaponMods: [mods],
      wearing: [[beanie], [glasses]],
    });
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([
      ...mods,
      beanie,
      glasses,
    ]);
  });
  it('keeps named gear with unknown kinds inline', () => {
    const hat = { id: 'hat', name: 'Hat' };
    const glasses = { id: 'glasses', name: 'Glasses' };
    const wrapper = createWrapper({ type: 'shoot', wearing: [[hat], [glasses]] });
    expect(wrapper.getComponent(ObjectiveRequiredItems).props()).toMatchObject({
      equipment: [hat, glasses],
      acceptedEquipment: [],
    });
  });
  it('groups the verified face covers whose lite data omits the equipment kind', () => {
    const respirator = { id: '59e7715586f7742ee5789605' };
    const gasMask = { id: '5b432c305acfc40019478128' };
    const wrapper = createWrapper({ type: 'shoot', wearing: [[respirator], [gasMask]] });
    expect(wrapper.getComponent(ObjectiveRequiredItems).props()).toMatchObject({
      equipment: [],
      acceptedEquipment: [[respirator, gasMask]],
    });
  });
  it('shows each independent slot of an outfit as its own choice', () => {
    const hats = [{ id: 'ushanka' }, { id: 'domont' }];
    const rigs = [{ id: 'vest' }, { id: 'jaypc' }];
    const wearing = hats.flatMap((hat) => rigs.map((rig) => [hat, rig]));
    const wrapper = createWrapper({ type: 'shoot', wearing });
    expect(wrapper.getComponent(ObjectiveRequiredItems).props()).toMatchObject({
      equipment: [],
      acceptedEquipment: [hats, rigs],
    });
  });
  it('does not offer independent choices for restricted outfits', () => {
    const first = [{ id: 'hat-1' }, { id: 'rig-1' }];
    const second = [{ id: 'hat-2' }, { id: 'rig-2' }];
    const wrapper = createWrapper({ type: 'shoot', wearing: [first, second] });
    expect(wrapper.getComponent(ObjectiveRequiredItems).props()).toMatchObject({
      equipment: [...first, ...second],
      acceptedEquipment: [],
    });
  });
  it('keeps overlapping use-any items out of the equipment strip', () => {
    const first = { id: 'first' };
    const second = { id: 'second' };
    const otherItem = { id: 'other-item' };
    const equipment = { id: 'required-gear' };
    const wrapper = createWrapper({
      type: 'useItem',
      useAny: [first, second],
      items: [first, otherItem, second],
      wearing: [[equipment]],
    });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('acceptedItems')).toEqual([
      first,
      second,
    ]);
    expect(wrapper.getComponent(ObjectiveRequiredItems).props('equipment')).toEqual([
      otherItem,
      equipment,
    ]);
  });
  it.each([false, true])(
    'groups use objectives backed by items (duplicate use-any entries: %s)',
    (hasUseAny) => {
      const items = [{ id: 'first' }, { id: 'second' }];
      const required = { id: 'required' };
      const wrapper = createWrapper({
        type: 'useItem',
        items,
        useAny: hasUseAny ? [required, required] : undefined,
      });
      expect(wrapper.getComponent(ObjectiveItemDisplay).props('acceptedItems')).toEqual(items);
      expect(
        wrapper.findAllComponents(ObjectiveRequiredItems).map((row) => row.props('equipment'))
      ).toEqual(hasUseAny ? [[required]] : []);
    }
  );
  it('lets display clicks reach outside-dismissal listeners without changing progress', async () => {
    const wrapper = createWrapper({ type: 'sellItem', items: [{ id: 'a' }, { id: 'b' }] });
    const host = document.createElement('div');
    const bubbled = vi.fn();
    host.addEventListener('click', bubbled);
    host.append(wrapper.element);
    await wrapper.get('[data-testid="accepted-items"]').trigger('click');
    await wrapper.get('[data-testid="accepted-items"] button').trigger('click');
    expect(bubbled).toHaveBeenCalledTimes(2);
    expect(toggle).not.toHaveBeenCalled();
    expect(setCount).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('prefers the hydrated canonical item when the accepted pool has a different order', () => {
    const items = [
      { id: 'first', name: 'First' },
      { id: 'canonical', name: 'Canonical' },
    ];
    fullObjectives.push({
      id: 'objective-1',
      type: 'sellItem',
      item: items[1],
      items,
    } as Objective);
    isComplete.mockReturnValue(true);
    const wrapper = createWrapper({ type: 'sellItem', item: items[0] });
    const display = wrapper.getComponent(ObjectiveItemDisplay);
    expect(display.props('primaryItem')).toEqual(items[1]);
    expect(display.props('acceptedItems')).toEqual(items);
  });
  it('uses the hydrated sell pool when the row only has sparse metadata', () => {
    const items = [
      { id: 'item-1', name: 'First' },
      { id: 'item-2', name: 'Second' },
    ];
    fullObjectives.push({ id: 'objective-1', type: 'sellItem', items } as Objective);
    const wrapper = createWrapper({ type: 'sellItem' });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('acceptedItems')).toEqual(items);
  });
  it.each(['objective', 'task'])('pauses sale-item cycling when the %s is complete', (kind) => {
    (kind === 'objective' ? isComplete : isTaskComplete).mockReturnValue(true);
    const wrapper = createWrapper({
      type: 'sellItem',
      taskId: 'parent-task',
      items: [{ id: 'a' }, { id: 'b' }],
    });
    expect(wrapper.getComponent(ObjectiveItemDisplay).props('paused')).toBe(true);
  });
});
