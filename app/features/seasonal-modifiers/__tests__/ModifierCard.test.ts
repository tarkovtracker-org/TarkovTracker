import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import ModifierCard from '@/features/seasonal-modifiers/ModifierCard.vue';
import en from '@/locales/en.json';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
const base: ModifierDisplay = {
  id: 'hercules',
  name: 'Hercules',
  effect: 'Level 20',
  category: 'skills',
  netCost: 6,
};
function show(extra: Partial<ModifierDisplay>) {
  return mount(ModifierCard, {
    attachTo: document.body,
    props: { entry: { ...base, ...extra }, positive: true, selected: false, blocked: false },
    global: {
      plugins: [createI18n<false>({ legacy: false, locale: 'en', messages: { en } as never })],
      stubs: {
        ModifierIcon: true,
        UBadge: { template: '<span><slot /></span>' },
        UPopover: {
          props: ['open'],
          emits: ['update:open'],
          template:
            '<span><span @click="$emit(\'update:open\', !open)"><slot /></span><slot v-if="open" name="content" /></span>',
        },
      },
    },
  });
}
const pointer = (type: string, pointerType: string) =>
  Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true }), { pointerType });
describe('Season 1 badges', () => {
  it('shows the earlier cost and effect on tap without selecting the modifier', async () => {
    const card = show({ previous: { netCost: 5, effect: 'Level 15' } });
    const badge = card.get('button');
    expect(badge.text()).toBe('S1 · changed');
    expect(card.text()).not.toContain('Level 15');
    badge.element.dispatchEvent(pointer('click', 'touch'));
    await nextTick();
    expect(card.text()).toContain('\u22125');
    expect(card.text()).toContain('Level 15');
    expect(card.emitted('toggle')).toBeUndefined();
    card.unmount();
  });
  it('opens on mouse hover, stays open on click, and closes on leave', async () => {
    const card = show({ previous: { netCost: 5, effect: 'Level 15' } });
    const badge = card.get('button').element;
    for (const [type, open] of [
      ['pointerenter', true],
      ['click', true],
      ['pointerleave', false],
    ] as const) {
      badge.dispatchEvent(pointer(type, 'mouse'));
      await nextTick();
      expect(card.text().includes('Level 15')).toBe(open);
    }
    card.unmount();
  });
  it('separates unchanged and new modifiers', () => {
    expect(show({ unchanged: true }).text()).toContain('Same cost and effect as Season 1');
    expect(show({}).text()).not.toContain('S1');
  });
});
