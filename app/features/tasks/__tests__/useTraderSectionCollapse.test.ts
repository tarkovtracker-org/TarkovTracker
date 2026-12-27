import { beforeEach, describe, expect, it } from 'vitest';
import { ref } from 'vue';
import {
  sanitizeCollapsedTraderSectionsMap,
  useTraderSectionCollapse,
} from '@/features/tasks/composables/useTraderSectionCollapse';
import { STORAGE_KEYS } from '@/utils/storageKeys';
describe('useTraderSectionCollapse', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.tasksCollapsedTraderSections);
  });
  it('starts with all loyalty tiers expanded by default', () => {
    const scope = ref<string | null>('pvp:prapor');
    const { collapsedSections } = useTraderSectionCollapse(scope);
    expect([...collapsedSections.value]).toEqual([]);
  });
  it('toggles loyalty tiers independently and persists them in canonical order', () => {
    const scope = ref<string | null>('pvp:prapor');
    const { collapsedSections, toggle } = useTraderSectionCollapse(scope);
    expect(toggle('ll4')).toBe(true);
    expect(toggle('ll3')).toBe(true);
    expect([...collapsedSections.value]).toEqual(['ll3', 'll4']);
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEYS.tasksCollapsedTraderSections) ?? '{}')
    ).toEqual({
      'pvp:prapor': ['ll3', 'll4'],
    });
    expect(toggle('ll3')).toBe(false);
    expect([...collapsedSections.value]).toEqual(['ll4']);
    expect(toggle('ll4')).toBe(false);
    expect([...collapsedSections.value]).toEqual([]);
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEYS.tasksCollapsedTraderSections) ?? '{}')
    ).toEqual({});
  });
  it('isolates collapsed tiers across game modes and traders', () => {
    const scope = ref<string | null>('pvp:prapor');
    const { collapsedSections, toggle } = useTraderSectionCollapse(scope);
    toggle('ll3');
    toggle('ll4');
    scope.value = 'pve:prapor';
    expect([...collapsedSections.value]).toEqual([]);
    scope.value = 'seasonal:prapor';
    expect([...collapsedSections.value]).toEqual([]);
    scope.value = 'pvp:therapist';
    expect([...collapsedSections.value]).toEqual([]);
    toggle('ll4');
    expect([...collapsedSections.value]).toEqual(['ll4']);
    scope.value = 'pvp:prapor';
    expect([...collapsedSections.value]).toEqual(['ll3', 'll4']);
  });
  it('recovers cleanly from malformed or unsafe stored values', () => {
    localStorage.setItem(STORAGE_KEYS.tasksCollapsedTraderSections, '{malformed');
    const scope = ref<string | null>('pvp:prapor');
    const { collapsedSections } = useTraderSectionCollapse(scope);
    expect([...collapsedSections.value]).toEqual([]);
    expect(
      sanitizeCollapsedTraderSectionsMap({
        'pvp:prapor': ['ll4', 'essential', 'll2', 'll4', 'other', 3],
        'invalid:prapor': ['ll1'],
        'pve:': ['ll1'],
        constructor: ['ll1'],
        'seasonal:skier': ['ll3'],
        'pvp:empty': ['essential'],
      })
    ).toEqual({
      'pvp:prapor': ['ll2', 'll4'],
      'seasonal:skier': ['ll3'],
    });
    expect(sanitizeCollapsedTraderSectionsMap(['ll1'])).toEqual({});
    expect(sanitizeCollapsedTraderSectionsMap(null)).toEqual({});
  });
  it('no-ops safely when scope is null or invalid', () => {
    const scope = ref<string | null>(null);
    const { collapsedSections, toggle } = useTraderSectionCollapse(scope);
    expect(toggle('ll3')).toBe(false);
    expect([...collapsedSections.value]).toEqual([]);
    scope.value = 'unknown:prapor';
    expect(toggle('ll3')).toBe(false);
    expect([...collapsedSections.value]).toEqual([]);
  });
});
