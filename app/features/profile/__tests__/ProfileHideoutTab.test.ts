import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ProfileHideoutTab from '@/features/profile/ProfileHideoutTab.vue';
import type { HideoutStation } from '@/types/tarkov';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
const stations = [
  {
    id: 'generator',
    name: 'Generator',
    imageLink: 'generator.png',
    levels: [
      { id: 'generator-1', level: 1 },
      { id: 'generator-2', level: 2 },
    ],
  },
  { id: 'workbench', name: '', levels: [{ id: 'workbench-1', level: 1 }] },
  { id: 'empty', name: 'Empty', levels: [] },
  { id: 'missing', name: 'Missing', levels: undefined },
  {
    id: 'gaps',
    name: 'Gaps',
    levels: [null, { id: '', level: 1 }, { id: 'gaps-2', level: 2 }, { id: 'gaps-3', level: 3 }],
  },
] as unknown as HideoutStation[];
const mountTab = (props: Partial<InstanceType<typeof ProfileHideoutTab>['$props']> = {}) =>
  mount(ProfileHideoutTab, {
    props: {
      hideoutStations: stations,
      hideoutCatalogStatus: 'Hideout data is unavailable for this mode.',
      hideoutModuleCompletionState: {
        'generator-1': true,
        'generator-2': true,
        'workbench-1': false,
        'gaps-2': true,
      },
      ...props,
    },
    global: { stubs: { NuxtImg: true, UAlert: true, UIcon: true } },
  });
const cards = (wrapper: ReturnType<typeof mountTab>) =>
  wrapper.findAll('.grid > div').map((card) => ({
    name: card.get('.font-semibold').text(),
    levels: card.get('.text-xs').text(),
    complete: card.find('u-icon-stub[name="i-mdi-check-circle"]').exists(),
    bar: card.get('.transition-\\[width\\]').classes().at(-1),
    width: card.get('.transition-\\[width\\]').attributes('style'),
  }));
describe('ProfileHideoutTab', () => {
  it('marks a station complete only when every one of its levels is built', () => {
    expect(cards(mountTab())).toEqual([
      {
        name: 'Generator',
        levels: 'Level 2/2',
        complete: true,
        bar: 'bg-success-500/70',
        width: 'width: 100.00%;',
      },
      {
        name: 'Hideout',
        levels: 'Level 0/1',
        complete: false,
        bar: 'bg-warning-500/70',
        width: 'width: 0.00%;',
      },
      {
        name: 'Empty',
        levels: 'Level 0/0',
        complete: false,
        bar: 'bg-warning-500/70',
        width: 'width: 0.00%;',
      },
      {
        name: 'Missing',
        levels: 'Level 0/0',
        complete: false,
        bar: 'bg-warning-500/70',
        width: 'width: 0.00%;',
      },
      {
        name: 'Gaps',
        levels: 'Level 1/4',
        complete: false,
        bar: 'bg-warning-500/70',
        width: 'width: 25.00%;',
      },
    ]);
  });
  it('shows the station image or a placeholder icon', () => {
    const wrapper = mountTab();
    const images = wrapper.findAll('nuxt-img-stub');
    expect(images.map((image) => image.attributes('src'))).toEqual(['generator.png']);
    expect(wrapper.findAll('u-icon-stub[name="i-mdi-home-city-outline"]')).toHaveLength(4);
  });
  it('tells an empty catalog apart from an unavailable one', () => {
    expect(mountTab({ hideoutStations: [] }).get('u-alert-stub').attributes('title')).toBe(
      'page.profile.no_hideout'
    );
    expect(mountTab({ hideoutStations: undefined }).get('u-alert-stub').attributes('title')).toBe(
      'Hideout data is unavailable for this mode.'
    );
  });
});
