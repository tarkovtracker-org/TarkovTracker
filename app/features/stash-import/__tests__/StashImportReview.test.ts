import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import StashImportReview from '@/features/stash-import/StashImportReview.vue';
import type { ReviewedCell, ScanCell, ScanResult } from '@/utils/stashScan/types';
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, values?: { count?: number }) => `${key}:${values?.count ?? ''}`,
}));
const cell = (key: number, itemId: string): ScanCell => ({
  key,
  x: key * 65,
  y: 0,
  width: 65,
  height: 65,
  slotsWide: 1,
  slotsHigh: 1,
  empty: false,
  candidates: [{ itemId, score: 0.6, artScore: 0.6, textScore: 0.6 }],
  margin: 0.01,
  fir: false,
  stack: 1,
});
const row = (key: number, itemId: string, reviewed: boolean): ReviewedCell => ({
  cell: cell(key, itemId),
  itemId,
  quantity: 1,
  raidStatus: 'unknown',
  reviewed,
  excluded: false,
});
const result = { catalog: { items: [], missing: [] } } as unknown as ScanResult;
function render(tracked: ReadonlySet<string>) {
  return mount(StashImportReview, {
    props: {
      result,
      rows: [row(0, 'ledx', false), row(1, 'rifle', true), row(2, 'ledx', true)],
      tracked,
      remaining: 1,
      itemName: (id: string) => id,
    },
    global: {
      mocks: { $t: (key: string, values?: { count?: number }) => `${key}:${values?.count ?? ''}` },
      stubs: {
        UButton: { template: '<button><slot /></button>' },
        StashReviewRow: {
          props: ['row', 'open'],
          template: '<div class="row" :data-open="open">{{ row.itemId }}</div>',
        },
      },
    },
  });
}
describe('StashImportReview', () => {
  it('lists only blocking rows in To check and separates settled items', async () => {
    const wrapper = render(new Set(['ledx']));
    expect(wrapper.findAll('.row').map((entry) => entry.text())).toEqual(['ledx']);
    expect(wrapper.text()).toContain('stash_import.filter_skip:1');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'stash_import.filter_skip:1')!
      .trigger('click');
    expect(wrapper.findAll('.row').map((entry) => entry.text())).toEqual(['rifle']);
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'stash_import.filter_confirmed:1')!
      .trigger('click');
    expect(wrapper.findAll('.row').map((entry) => entry.text())).toEqual(['ledx']);
  });
  it('keeps uncertain identities in To check when their suggestions are all unneeded', async () => {
    const wrapper = render(new Set(['ledx']));
    await wrapper.setProps({ rows: [row(0, 'mayo', false)], remaining: 1 });
    expect(wrapper.findAll('.row').map((entry) => entry.text())).toEqual(['mayo']);
    expect(wrapper.text()).not.toContain('stash_import.skip_heading');
  });
  it('shows no Not needed section when every settled item is needed', () => {
    const wrapper = render(new Set(['ledx', 'rifle']));
    expect(wrapper.findAll('.row').map((entry) => entry.text())).toEqual(['ledx']);
    expect(wrapper.text()).not.toContain('stash_import.skip_heading');
  });
  it('switches to the matching group when a Not needed item is selected on the screenshot', async () => {
    const wrapper = render(new Set(['ledx']));
    await wrapper.setProps({ activeKey: 1 });
    const rows = wrapper.findAll('.row');
    expect(rows.map((entry) => entry.text())).toEqual(['rifle']);
    expect(rows.map((entry) => entry.attributes('data-open'))).toEqual(['true']);
    expect(
      wrapper
        .findAll('button')
        .find((button) => button.text() === 'stash_import.filter_skip:1')!
        .attributes('aria-pressed')
    ).toBe('true');
  });
});
