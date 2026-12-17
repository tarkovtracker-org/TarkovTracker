import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { createI18n } from 'vue-i18n';
import {
  pickCraftTarget,
  useCraftableItem,
  type CraftSourceStatus,
} from '@/features/neededitems/useCraftableItem';
import en from '@/locales/en.json';
import type { CraftSource } from '@/stores/useMetadata';
import { createTestLocaleMessages } from '#tests/test-helpers/i18nMessages';
const i18n = createI18n({ legacy: false, locale: 'en', messages: createTestLocaleMessages(en) });
const craftSourcesByItemId = new Map<string, CraftSource[]>();
const hideoutLevels: Record<string, { self: number }> = {};
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => i18n.global,
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ craftSourcesByItemId }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({ hideoutLevels }),
}));
const source = (stationId: string, stationName: string, stationLevel: number) =>
  ({ stationId, stationName, stationLevel }) as CraftSource;
describe('useCraftableItem craftableTitle', () => {
  it('is empty when the item has no craft sources', () => {
    expect(useCraftableItem('missing').craftableTitle.value).toBe('');
  });
  it('lists up to three sources with the player levels and counts the rest', () => {
    craftSourcesByItemId.set('item-1', [
      source('workbench', 'Workbench', 2),
      source('lavatory', 'Lavatory', 1),
      source('medstation', 'Medstation', 3),
      source('nutrition', 'Nutrition Unit', 2),
    ]);
    hideoutLevels.workbench = { self: 1 };
    hideoutLevels.lavatory = { self: 1 };
    expect(useCraftableItem('item-1').craftableTitle.value).toBe(
      'Craftable now: Workbench 2 (you: 1), Lavatory 1 (you: 1), Medstation 3 (you: 0) +1 more'
    );
  });
  it('says the station level is too low when no source is available', () => {
    craftSourcesByItemId.set('item-2', [source('workbench', 'Workbench', 3)]);
    hideoutLevels.workbench = { self: 1 };
    expect(useCraftableItem('item-2').craftableTitle.value).toBe(
      'Craftable (station level too low): Workbench 3 (you: 1)'
    );
  });
  it('uses the active locale', () => {
    i18n.global.setLocaleMessage('de', {
      needed_items: {
        craft: {
          available: 'Jetzt herstellbar',
          source: '{station} Stufe {level} (du: {current})',
          title: '{status} – {sources}{more}',
        },
      },
    } as never);
    i18n.global.locale.value = 'de';
    craftSourcesByItemId.set('item-3', [source('workbench', 'Werkbank', 1)]);
    hideoutLevels.workbench = { self: 1 };
    try {
      expect(useCraftableItem('item-3').craftableTitle.value).toBe(
        'Jetzt herstellbar – Werkbank Stufe 1 (du: 1)'
      );
    } finally {
      i18n.global.locale.value = 'en';
    }
  });
});
describe('useCraftableItem craftStationTargetId', () => {
  it('is empty when the item has no craft sources', () => {
    expect(useCraftableItem('target-missing').craftStationTargetId.value).toBe('');
    expect(useCraftableItem(undefined).craftStationTargetId.value).toBe('');
  });
  it('opens the lowest-level station that can craft the item now', () => {
    craftSourcesByItemId.set('target-available', [
      source('target-medstation', 'Medstation', 3),
      source('target-workbench', 'Workbench', 1),
      source('target-lavatory', 'Lavatory', 1),
      source('target-locked', 'Locked', 0.5),
    ]);
    hideoutLevels['target-medstation'] = { self: 3 };
    hideoutLevels['target-workbench'] = { self: 2 };
    hideoutLevels['target-lavatory'] = { self: 1 };
    expect(useCraftableItem('target-available').craftStationTargetId.value).toBe(
      'target-workbench'
    );
  });
  it('opens the station closest to unlocking the craft when none is available', () => {
    craftSourcesByItemId.set('target-closest', [
      source('target-far', 'Far', 4),
      source('target-near-high', 'Near high', 3),
      source('target-near-low', 'Near low', 2),
      source('target-near-low-twin', 'Near low twin', 2),
    ]);
    hideoutLevels['target-far'] = { self: 0 };
    hideoutLevels['target-near-high'] = { self: 2 };
    hideoutLevels['target-near-low'] = { self: 1 };
    hideoutLevels['target-near-low-twin'] = { self: 1 };
    expect(useCraftableItem('target-closest').craftStationTargetId.value).toBe('target-near-low');
  });
  it('follows the item id and the station levels as they change', () => {
    craftSourcesByItemId.set('target-one', [source('target-one-station', 'One', 1)]);
    craftSourcesByItemId.set('target-two', [
      source('target-two-high', 'Two high', 2),
      source('target-two-low', 'Two low', 5),
    ]);
    const itemId = ref<string | undefined>('target-one');
    const { craftStationTargetId } = useCraftableItem(itemId);
    expect(craftStationTargetId.value).toBe('target-one-station');
    itemId.value = 'target-two';
    expect(craftStationTargetId.value).toBe('target-two-high');
    itemId.value = undefined;
    expect(craftStationTargetId.value).toBe('');
  });
});
describe('pickCraftTarget', () => {
  const status = (stationId: string, stationLevel: number, currentLevel: number) =>
    ({
      currentLevel,
      isAvailable: currentLevel >= stationLevel,
      missingLevels: Math.max(0, stationLevel - currentLevel),
      stationId,
      stationLevel,
      stationName: stationId,
    }) as CraftSourceStatus;
  it('has no target without craft sources', () => {
    expect(pickCraftTarget([])).toBeUndefined();
  });
  it('prefers the lowest-level available source and keeps the list order on ties', () => {
    const statuses = [status('high', 3, 3), status('low', 1, 2), status('low-twin', 1, 1)];
    expect(pickCraftTarget(statuses)?.stationId).toBe('low');
    expect(pickCraftTarget([status('closer', 2, 1), status('available', 4, 4)])?.stationId).toBe(
      'available'
    );
  });
  it('falls back to the fewest missing levels, then the lowest station level', () => {
    const statuses = [status('far', 4, 0), status('near-high', 3, 2), status('near-low', 2, 1)];
    expect(pickCraftTarget(statuses)?.stationId).toBe('near-low');
    expect(statuses.map((source) => source.stationId)).toEqual(['far', 'near-high', 'near-low']);
  });
});
