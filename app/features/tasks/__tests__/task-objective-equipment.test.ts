import { describe, expect, it } from 'vitest';
import {
  getObjectiveBringRequirement,
  getObjectiveEquipmentItems,
  MAX_RENDERED_OBJECTIVE_ITEMS,
} from '@/features/tasks/task-objective-equipment';
import type { TaskObjective, TarkovItem } from '@/types/tarkov';
const createItem = (id: string): TarkovItem => ({ id, name: id, shortName: id });
const createObjective = (input: Partial<TaskObjective>): TaskObjective =>
  ({
    id: 'objective-1',
    type: 'mark',
    ...input,
  }) as TaskObjective;
describe('task-objective-equipment', () => {
  it('shows grouped equipment once and excludes negative gear and bring-only callers', () => {
    const weapon = createItem('weapon');
    const mod = createItem('mod');
    const gear = createItem('gear');
    const objective = createObjective({
      usingWeapon: [weapon],
      usingWeaponMods: [[mod], [mod, { id: '' }]],
      wearing: [[gear]],
      notWearing: [[createItem('excluded')]],
    });
    expect(getObjectiveEquipmentItems(objective)).toEqual([weapon, mod, gear]);
    expect(getObjectiveEquipmentItems(objective, 'bring')).toEqual([]);
  });
  it('includes useAny items when size is at or below the render cap', () => {
    const useAny = Array.from({ length: MAX_RENDERED_OBJECTIVE_ITEMS }, (_, index) =>
      createItem(`item-${index}`)
    );
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        useAny,
      })
    );
    expect(equipment).toHaveLength(MAX_RENDERED_OBJECTIVE_ITEMS);
    expect(equipment[0]?.id).toBe('item-0');
  });
  it('truncates useAny items to the render cap when size exceeds it', () => {
    const useAny = Array.from({ length: MAX_RENDERED_OBJECTIVE_ITEMS + 10 }, (_, index) =>
      createItem(`item-${index}`)
    );
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        useAny,
      })
    );
    expect(equipment).toHaveLength(MAX_RENDERED_OBJECTIVE_ITEMS);
    expect(equipment[0]?.id).toBe('item-0');
    expect(equipment[MAX_RENDERED_OBJECTIVE_ITEMS - 1]?.id).toBe(
      `item-${MAX_RENDERED_OBJECTIVE_ITEMS - 1}`
    );
  });
  it('includes sellItem items when size is at or below the render cap', () => {
    const sellItems = Array.from({ length: MAX_RENDERED_OBJECTIVE_ITEMS }, (_, index) =>
      createItem(`sell-item-${index}`)
    );
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'sellItem',
        items: sellItems,
      })
    );
    expect(equipment).toHaveLength(MAX_RENDERED_OBJECTIVE_ITEMS);
    expect(equipment[0]?.id).toBe('sell-item-0');
  });
  it('truncates sellItem items to the render cap when size exceeds it', () => {
    const sellItems = Array.from({ length: MAX_RENDERED_OBJECTIVE_ITEMS + 10 }, (_, index) =>
      createItem(`sell-item-${index}`)
    );
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'sellItem',
        items: sellItems,
      })
    );
    expect(equipment).toHaveLength(MAX_RENDERED_OBJECTIVE_ITEMS);
    expect(equipment[0]?.id).toBe('sell-item-0');
    expect(equipment[MAX_RENDERED_OBJECTIVE_ITEMS - 1]?.id).toBe(
      `sell-item-${MAX_RENDERED_OBJECTIVE_ITEMS - 1}`
    );
  });
  it('includes items for non-sell objectives without capping', () => {
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'giveItem',
        items: [createItem('item-1'), createItem('item-2')],
      })
    );
    expect(equipment.map((item) => item.id)).toEqual(['item-1', 'item-2']);
  });
  it('deduplicates overlapping items across all equipment sources', () => {
    const shared = createItem('shared');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        items: [shared],
        markerItem: shared,
        questItem: shared,
        useAny: [shared],
        usingWeapon: shared,
        usingWeaponMods: [shared],
        wearing: [shared],
      })
    );
    expect(equipment).toEqual([shared]);
  });
  it('excludes the canonical item in all mode so task-card chips stay unchanged', () => {
    const item = createItem('canonical-item');
    const weaponEquipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'buildWeapon',
        item,
      })
    );
    expect(weaponEquipment).toEqual([]);
    const bringEquipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'plantItem',
        item,
      })
    );
    expect(bringEquipment).toEqual([]);
  });
  it('includes items for bring-type objectives when mode is set to "bring"', () => {
    const item1 = createItem('item-1');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'plantItem',
        items: [item1],
      }),
      'bring'
    );
    expect(equipment).toEqual([item1]);
  });
  it('includes the canonical item for bring-type objectives when items is absent', () => {
    const item = createItem('canonical-item');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'plantItem',
        item,
      }),
      'bring'
    );
    expect(equipment).toEqual([item]);
  });
  it('excludes the canonical item for non-bring objectives in bring mode', () => {
    const item = createItem('non-bring-item');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'giveItem',
        item,
      }),
      'bring'
    );
    expect(equipment).toEqual([]);
  });
  it('excludes items for non-bring objectives when mode is set to "bring"', () => {
    const item2 = createItem('item-2');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'giveItem',
        items: [item2],
      }),
      'bring'
    );
    expect(equipment).toEqual([]);
  });
  it('excludes all-mode-only equipment fields when mode is set to "bring"', () => {
    const item = createItem('item-3');
    const equipment = getObjectiveEquipmentItems(
      createObjective({
        type: 'giveItem',
        useAny: [item],
        usingWeapon: item,
        usingWeaponMods: [item],
        wearing: [item],
      }),
      'bring'
    );
    expect(equipment).toEqual([]);
  });
  it('separates alternatives from the items an objective always needs', () => {
    const [marker, a, b] = [createItem('marker'), createItem('a'), createItem('b')];
    expect(
      getObjectiveBringRequirement(
        createObjective({ type: 'plantItem', markerItem: marker, item: a, items: [a, b, a] })
      )
    ).toEqual({ equipment: [marker], choice: [a, b] });
    expect(
      getObjectiveBringRequirement(createObjective({ type: 'plantItem', items: [a, a] }))
    ).toEqual({ equipment: [a], choice: [] });
    expect(
      getObjectiveBringRequirement(createObjective({ type: 'giveItem', items: [a, b] }))
    ).toEqual({ equipment: [], choice: [] });
  });
});
