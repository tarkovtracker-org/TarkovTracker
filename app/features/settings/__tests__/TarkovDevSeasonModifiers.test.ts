import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import TarkovDevSeasonModifiers from '@/features/settings/TarkovDevSeasonModifiers.vue';
import en from '@/locales/en.json';
import type { SeasonPicksOutcome } from '@/features/seasonal-modifiers/useSeasonPicksImport';
const picks = { season: 2, ids: ['a'.repeat(24), 'b'.repeat(24)] };
const show = (outcome: SeasonPicksOutcome | null, otherSeason = false) =>
  mount(TarkovDevSeasonModifiers, {
    props: { outcome, otherSeason, importing: false, replacing: false, disabled: false },
    global: {
      plugins: [createI18n<false>({ legacy: false, locale: 'en', messages: { en } as never })],
      stubs: {
        UButton: {
          props: ['label', 'to'],
          emits: ['click'],
          template: '<button :data-to="to" @click="$emit(\'click\')">{{ label }}</button>',
        },
      },
    },
  });
it('stays hidden until there is an offer or a result', () => {
  expect(show(null).find('section').exists()).toBe(false);
});
it('offers only the modifiers of another season, again after a failure', async () => {
  const offer = show(null, true);
  expect(offer.text()).toContain('This Seasonal profile is from another season');
  await offer.get('button').trigger('click');
  expect(offer.emitted('importOtherSeason')).toHaveLength(1);
  const failed = show({ status: 'failed' }, true);
  expect(failed.get('[role="status"]').text()).toContain('Couldn’t import your modifiers.');
  expect(failed.get('button').text()).toBe('Import modifiers only');
  const none = show({ status: 'none' }, true);
  expect(none.text()).toContain('This profile has no modifiers to import.');
  expect(none.find('button').exists()).toBe(false);
});
it('replaces a different saved build only when the player asks', async () => {
  const wrapper = show({ status: 'saved', picks, build: 'kept' });
  expect(wrapper.text()).toContain('Imported 2 modifiers from Season 2.');
  expect(wrapper.text()).toContain('is different, so it was kept');
  const [view, replace] = wrapper.findAll('button');
  expect(view!.attributes('data-to')).toBe(
    `/resources/seasonal-modifiers?untar=${picks.ids.join(',')}`
  );
  await replace!.trigger('click');
  expect(wrapper.emitted('replaceBuild')).toHaveLength(1);
});
it.each([
  ['filled', 2, 'They are now your saved build'],
  ['same', 2, 'They match your saved build'],
  ['failed', 2, 'Couldn’t update your saved build'],
  [null, 1, 'Imported 2 modifiers from Season 1.'],
] as const)('reports a %s build without offering to replace it', (build, season, text) => {
  const wrapper = show({ status: 'saved', picks: { ...picks, season }, build });
  expect(wrapper.text()).toContain(text);
  expect(wrapper.text()).not.toContain('Replace my build');
});
