import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  afterEach(() => vi.useRealTimers());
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
  it('opens on hover, survives a click and a move onto the details, then closes', async () => {
    vi.useFakeTimers();
    const card = show({ previous: { netCost: 5, effect: 'Level 15' } });
    const badge = card.get('button').element;
    const send = async (target: Element, type: string) => {
      target.dispatchEvent(pointer(type, 'mouse'));
      vi.advanceTimersByTime(100);
      await nextTick();
    };
    await send(badge, 'pointerenter');
    await send(badge, 'click');
    await send(badge, 'pointerleave');
    const details = card.get('[lang="en"]').element.parentElement!;
    await send(details, 'pointerenter');
    vi.advanceTimersByTime(1000);
    await nextTick();
    expect(card.text()).toContain('Level 15');
    await send(details, 'pointerleave');
    vi.advanceTimersByTime(1000);
    await nextTick();
    expect(card.text()).not.toContain('Level 15');
    card.unmount();
  });
  it('separates unchanged and new modifiers', () => {
    expect(show({ unchanged: true }).text()).toContain('Same cost and effect as Season 1');
    expect(show({}).text()).not.toContain('S1');
  });
});
describe('exclusions', () => {
  it('names incompatible modifiers and links them to the checkbox', () => {
    const card = show({ conflicts: ['Average', 'Zero to Hero'] });
    const note = card.findAll('span').find((span) => span.text().startsWith('Incompatible with'))!;
    expect(note.text()).toBe('Incompatible with Average, Zero to Hero');
    const describedBy = card.get('input').attributes('aria-describedby')!.split(' ');
    expect(describedBy).toContain(note.attributes('id'));
    card.unmount();
  });
  it('keeps archived entries read-only', () => {
    const card = show({ archived: true, conflicts: [] });
    expect(card.find('input').exists()).toBe(false);
    card.unmount();
  });
});
