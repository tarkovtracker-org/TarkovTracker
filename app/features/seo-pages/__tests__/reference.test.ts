import { mountSuspended } from '@nuxt/test-utils/runtime';
import { expect, it } from 'vitest';
import Hideout from '@/features/seo-pages/hideout.vue';
import NeededItems from '@/features/seo-pages/needed-items.vue';
const tracker = { template: '<div><slot name="header" /><div data-tracker /></div>' };
const reference = { template: '<details data-reference />' };
it.each([
  ['hideout', Hideout],
  ['needed items', NeededItems],
] as const)('places the %s reference after the personal tracker', async (_, page) => {
  const wrapper = await mountSuspended(page, {
    global: {
      stubs: {
        ClientOnly: { template: '<div><slot /></div>' },
        HideoutPage: tracker,
        NeededItemsPage: tracker,
        PublicHideoutRequirements: reference,
        PublicItemChecklist: reference,
      },
    },
  });
  expect(
    wrapper.findAll('h1, [data-tracker], [data-reference]').map((node) => node.element.tagName)
  ).toEqual(['H1', 'DIV', 'DETAILS']);
});
