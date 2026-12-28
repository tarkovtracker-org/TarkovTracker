import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { createI18n } from 'vue-i18n';
import ProfileModifiersCard from '@/features/profile/ProfileModifiersCard.vue';
import ProfileSeasonModifiers from '@/features/profile/ProfileSeasonModifiers.vue';
import en from '@/locales/en.json';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
const { copyToClipboard } = vi.hoisted(() => ({ copyToClipboard: vi.fn() }));
vi.mock('@/composables/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard }),
}));
const perkId = 'a'.repeat(24);
const drawbackId = 'b'.repeat(24);
const unknownId = 'c'.repeat(24);
const perk: ModifierDisplay = {
  id: perkId,
  name: 'Test perk',
  effect: 'Effect',
  category: 'skills',
  netCost: 3,
};
vi.mock('@/features/seasonal-modifiers/useSeasonTwoCatalog', () => ({
  useSeasonTwoCatalog: () => ({ modifiers: ref([perk]), rules: ref([]), status: ref('success') }),
}));
mockNuxtImport('useLazyFetch', () => () => ({
  data: ref([{ id: drawbackId, name: 'Test drawback', effect: 'Effect', points: 6, excludes: [] }]),
  status: ref('success'),
}));
const setup = {
  plugins: [createI18n<false>({ legacy: false, locale: 'en', messages: { en } as never })],
  stubs: {
    UButton: {
      props: ['label', 'to'],
      emits: ['click'],
      template: '<button :data-to="to" @click="$emit(\'click\')">{{ label }}</button>',
    },
  },
};
it('lists each season newest first, with perks spending points and drawbacks earning them', () => {
  const wrapper = mount(ProfileModifiersCard, {
    global: setup,
    props: { picks: { 1: [drawbackId], 2: [perkId, unknownId] }, canImport: true },
  });
  const [current, earlier] = wrapper.findAllComponents(ProfileSeasonModifiers);
  expect(current!.get('h3').text()).toBe('Season 2');
  expect(current!.get('li').text()).toMatch(/^Test perk\s*-3$/);
  expect(current!.text()).toContain('1 modifier name is unavailable.');
  expect(earlier!.get('h3').text()).toBe('Season 1');
  expect(earlier!.get('li').text()).toMatch(/^Test drawback\s*\+6$/);
  expect(earlier!.text()).not.toContain('unavailable');
});
it('opens and shares a link to the exact picks', async () => {
  const wrapper = mount(ProfileModifiersCard, {
    global: setup,
    props: { picks: { 1: [drawbackId] }, canImport: false },
  });
  const [open, share] = wrapper.findAll('button');
  const path = `/resources/seasonal-modifiers?kord=${drawbackId}`;
  expect(open!.attributes('data-to')).toBe(path);
  await share!.trigger('click');
  expect(copyToClipboard).toHaveBeenCalledExactlyOnceWith(new URL(path, location.origin).href, {
    revealValue: false,
  });
});
it('does not report missing names while the catalog loads', () => {
  const wrapper = mount(ProfileSeasonModifiers, {
    global: setup,
    props: { season: 2, ids: [perkId], catalog: [], loading: true },
  });
  expect(wrapper.find('li').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('unavailable');
});
it.each([true, false])('explains an empty profile and offers an import: %s', (canImport) => {
  const wrapper = mount(ProfileModifiersCard, { global: setup, props: { picks: {}, canImport } });
  expect(wrapper.text()).toContain('to show the modifiers you picked');
  expect(wrapper.find('button[data-to="/settings#imports"]').exists()).toBe(canImport);
});
