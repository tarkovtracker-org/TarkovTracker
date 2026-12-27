import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import ModifierBoards from '@/features/seasonal-modifiers/ModifierBoards.vue';
import en from '@/locales/en.json';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
const entry = (
  id: string,
  category: ModifierDisplay['category'],
  netCost: number
): ModifierDisplay => ({ id, name: id, effect: '', category, netCost });
function show(showAll = false) {
  return mount(ModifierBoards, {
    props: {
      visible: {
        perks: [entry('Crafting', 'hideout', 2), entry('Lockpicker', 'raid_combat', 1)],
        drawbacks: [entry('Bare', 'hideout', -2)],
      },
      selected: new Set(['Crafting']),
      order: 'category',
      blocked: new Set<string>(),
      showAll,
    },
    global: {
      plugins: [createI18n<false>({ legacy: false, locale: 'en', messages: { en } as never })],
      stubs: {
        UIcon: true,
        UBadge: true,
        UButton: true,
        ModifierCard: { props: ['entry'], template: '<p :data-card="entry.id" />' },
      },
    },
  });
}
type Boards = ReturnType<typeof show>;
const toggles = (boards: Boards) => boards.findAll('button[aria-expanded]');
const expanded = (boards: Boards) =>
  toggles(boards).map((toggle) => toggle.attributes('aria-expanded'));
const hidden = (boards: Boards, id: string) =>
  (boards.get(`[data-card=${id}]`).element.parentElement as HTMLElement).style.display === 'none';
describe('collapsible modifier groups', () => {
  beforeEach(() => localStorage.removeItem(STORAGE_KEYS.modifiersCollapsedGroups));
  it('hides one group on one side, keeps its picks visible as a count, and remembers it', async () => {
    const boards = show();
    expect(expanded(boards)).toEqual(['true', 'true', 'true']);
    await toggles(boards)[0]!.trigger('click');
    expect(expanded(boards)).toEqual(['false', 'true', 'true']);
    expect(hidden(boards, 'Crafting')).toBe(true);
    expect(hidden(boards, 'Bare')).toBe(false);
    expect(toggles(boards)[0]!.text()).toContain('Selected (1)');
    boards.unmount();
    const reopened = show();
    expect(expanded(reopened)).toEqual(['false', 'true', 'true']);
    await toggles(reopened)[0]!.trigger('click');
    expect(hidden(reopened, 'Crafting')).toBe(false);
  });
  it('saves groups collapsed in quick succession', () => {
    const boards = show();
    for (const toggle of toggles(boards)) (toggle.element as HTMLElement).click();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.modifiersCollapsedGroups)!)).toEqual([
      'perks:hideout',
      'perks:raid_combat',
      'drawbacks:hideout',
    ]);
  });
  it('shows matches in collapsed groups while filtering', () => {
    localStorage.setItem(STORAGE_KEYS.modifiersCollapsedGroups, '["perks:hideout"]');
    expect(hidden(show(), 'Crafting')).toBe(true);
    const filtered = show(true);
    expect(hidden(filtered, 'Crafting')).toBe(false);
    expect(toggles(filtered)).toHaveLength(0);
  });
  it.each(['{broken', '{}', '[1,"other:hideout"]'])('ignores invalid storage %s', (raw) => {
    localStorage.setItem(STORAGE_KEYS.modifiersCollapsedGroups, raw);
    expect(expanded(show())).toEqual(['true', 'true', 'true']);
  });
});
