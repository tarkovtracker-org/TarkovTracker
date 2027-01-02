// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import StashCellEditor from '@/features/stash-import/StashCellEditor.vue';
import StashRegionEditor from '@/features/stash-import/StashRegionEditor.vue';
import StashScreenshot from '@/features/stash-import/StashScreenshot.vue';
import type { ReviewedCell } from '@/utils/stashScan/types';
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
describe('stack quantity review', () => {
  it('requires a new confirmation after editing a previously accepted quantity', async () => {
    const row: ReviewedCell = {
      cell: {
        key: 0,
        x: 0,
        y: 0,
        width: 65,
        height: 65,
        slotsWide: 1,
        slotsHigh: 1,
        candidates: [],
        margin: 1,
        empty: false,
        fir: false,
        stack: null,
      },
      itemId: 'item',
      quantity: 1,
      reviewed: true,
      raidStatus: 'unknown',
      excluded: false,
    };
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [{ id: 'item', name: 'Item', shortName: 'Item', maxStack: 60, width: 1, height: 1 }],
      },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UIcon: true,
          UButton: {
            props: ['disabled'],
            template: '<button :disabled="disabled"><slot /></button>',
          },
        },
      },
    });
    await wrapper.find('input[type=number]').setValue('61');
    const patch = wrapper.emitted('change')?.[0]?.[0] as Partial<ReviewedCell>;
    expect(patch).toMatchObject({ quantity: 61, reviewed: false });
    await wrapper.setProps({ row: { ...row, ...patch } });
    const confirm = wrapper
      .findAll('button')
      .find((entry) => entry.text() === 'stash_import.confirm_next')!;
    expect(confirm.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
});
describe('non-stackable items', () => {
  it('does not ask for an amount when the identity can only be one unit', () => {
    const row = {
      cell: { key: 0, candidates: [], slotsWide: 1, slotsHigh: 1 },
      itemId: 'item',
      quantity: 1,
      raidStatus: 'unknown',
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [{ id: 'item', name: 'Item', shortName: 'Item', maxStack: 1, width: 1, height: 1 }],
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    expect(wrapper.find('input[type=number]').exists()).toBe(false);
    expect(wrapper.findAll('input[type=radio]')).toHaveLength(2);
    expect((wrapper.get('input[value=non_fir]').element as HTMLInputElement).checked).toBe(true);
    wrapper.unmount();
  });
  it('confirms an item that cannot stack as one unit when the icon showed another number', async () => {
    // The scan left the amount empty because the icon showed "2" on a one-unit item.
    const row = {
      cell: { key: 0, candidates: [], slotsWide: 1, slotsHigh: 1, stack: 2 },
      itemId: 'item',
      quantity: null,
      reviewed: true,
      raidStatus: 'unknown',
      excluded: false,
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [{ id: 'item', name: 'Item', shortName: 'Item', maxStack: 1, width: 1, height: 1 }],
      },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UIcon: true,
          UButton: {
            props: ['disabled'],
            template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
          },
        },
      },
    });
    const confirm = wrapper
      .findAll('button')
      .find((entry) => entry.text() === 'stash_import.confirm_next')!;
    expect(confirm.attributes('disabled')).toBeUndefined();
    await confirm.trigger('click');
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ reviewed: true, quantity: 1 });
    wrapper.unmount();
  });
});
describe('correction search', () => {
  it('hides correction controls for an accepted match and keeps weak results out of suggestions', async () => {
    const row = {
      cell: {
        key: 0,
        candidates: [
          { itemId: 'motor', score: 0.92, artScore: 0.95, textScore: 0.95 },
          { itemId: 'twitch', score: 0.55, artScore: 0.65, textScore: 0.1 },
        ],
        slotsWide: 2,
        slotsHigh: 2,
      },
      itemId: 'motor',
      quantity: 1,
      reviewed: true,
      raidStatus: 'fir',
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [
          {
            id: 'motor',
            name: 'Electric motor',
            shortName: 'Motor',
            maxStack: 1,
            width: 2,
            height: 2,
          },
          {
            id: 'twitch',
            name: 'Twitch Drops case',
            shortName: 'Twitch',
            maxStack: 1,
            width: 2,
            height: 2,
          },
        ],
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    expect(wrapper.find('input[type=search]').exists()).toBe(false);
    await wrapper.get('button[aria-expanded]').trigger('click');
    expect(wrapper.text()).not.toContain('Twitch Drops case');
    await wrapper.get('input[type=search]').setValue('twitch');
    expect(wrapper.text()).toContain('Twitch Drops case');
    wrapper.unmount();
  });
  it('groups only verified visually equivalent crate choices and preserves exact variant selection', async () => {
    const ids = ['6a3567f687d90a0deb066c1b', '6a4fa628b4831242f306e8cd'];
    const row = {
      cell: {
        key: 0,
        slotsWide: 4,
        slotsHigh: 2,
        stack: null,
        candidates: [...ids, 'distinct'].map((itemId) => ({ itemId, score: 0.95 })),
      },
      itemId: ids[0],
      quantity: 1,
      reviewed: false,
      raidStatus: 'unknown',
      excluded: false,
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [...ids, 'distinct'].map((id) => ({
          id,
          name: 'Black Division gear crate',
          shortName: 'BD',
          width: 4,
          height: 2,
          maxStack: 1,
        })),
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    const group = wrapper.get('[data-testid="stash-visual-group"]');
    expect(group.element.hasAttribute('open')).toBe(false);
    expect(group.get('summary').text()).toContain('Black Division gear crate');
    expect(group.findAll('button')).toHaveLength(2);
    expect(wrapper.findAll('[data-testid="stash-visual-group"]')).toHaveLength(1);
    await group.get('summary').trigger('click');
    expect(wrapper.emitted('change')).toBeUndefined();
    await group.findAll('button')[1]!.trigger('click');
    expect(wrapper.emitted('change')?.[0]?.[0]).toMatchObject({ itemId: ids[1], reviewed: true });
    await wrapper.setProps({ tracked: new Set<string>() });
    expect(wrapper.find('[data-testid="stash-visual-group"]').exists()).toBe(false);
    const chosen = wrapper
      .findAll('[role=group] button')
      .find((button) => button.attributes('aria-pressed') === 'true');
    expect(chosen).toBeDefined();
    await chosen!.trigger('click');
    expect(wrapper.emitted('change')?.at(-1)?.[0]).toMatchObject({
      itemId: ids[0],
      reviewed: true,
    });
    await wrapper.setProps({ tracked: new Set([ids[1]!]) });
    expect(wrapper.find('[data-testid="stash-visual-group"]').exists()).toBe(true);
    await wrapper.get('input[type=search]').setValue(ids[1]!);
    expect(wrapper.find('[data-testid="stash-visual-group"]').exists()).toBe(false);
    expect(
      wrapper
        .findAll('[role=group] button')
        .some((button) => button.text() === 'Black Division gear crate')
    ).toBe(true);
    wrapper.unmount();
  });
  it('hides yellow and weak-art neutral alternatives when reliable blue evidence reranked the match; search still works', async () => {
    const row = {
      cell: {
        key: 0,
        slotsWide: 1,
        slotsHigh: 1,
        backgroundColor: 'blue',
        backgroundReranked: true,
        candidates: [
          { itemId: 'secure', score: 0.61 },
          { itemId: 'encrypted', score: 0.61 },
          { itemId: 'kerman', score: 0.65 },
          { itemId: 'document', score: 0.61, artScore: 0.586 },
        ],
      },
      itemId: 'secure',
      reviewed: false,
      quantity: 1,
      raidStatus: 'fir',
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [
          {
            id: 'secure',
            name: 'Secure Flash drive',
            shortName: 'Flash',
            width: 1,
            height: 1,
            maxStack: 1,
            backgroundColor: 'blue',
          },
          {
            id: 'encrypted',
            name: 'Encrypted Flash drive',
            shortName: 'Flash',
            width: 1,
            height: 1,
            maxStack: 1,
            backgroundColor: 'blue',
          },
          {
            id: 'kerman',
            name: 'Kerman drive',
            shortName: 'Flash',
            width: 1,
            height: 1,
            maxStack: 1,
            backgroundColor: 'yellow',
          },
          {
            id: 'document',
            name: 'Fragment of an unknown document',
            shortName: 'Unkn. doc',
            width: 1,
            height: 1,
            maxStack: 1,
            backgroundColor: 'default',
          },
        ],
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    expect(wrapper.get('[role=group][aria-label="stash_import.matches"]').text()).toContain(
      'Encrypted Flash drive'
    );
    expect(wrapper.get('[role=group][aria-label="stash_import.matches"]').text()).not.toContain(
      'Kerman drive'
    );
    expect(wrapper.get('[role=group][aria-label="stash_import.matches"]').text()).not.toContain(
      'Fragment of an unknown document'
    );
    await wrapper.get('input[type=search]').setValue('Kerman');
    expect(wrapper.get('[role=group][aria-label="stash_import.matches"]').text()).toContain(
      'Kerman drive'
    );
    wrapper.unmount();
  });
  it.each(['injector', 'SJ6', 'abc123'])('finds an item using %s', async (query) => {
    const row = {
      cell: { key: 0, candidates: [], slotsWide: 1, slotsHigh: 1 },
      itemId: '',
      quantity: null,
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [
          {
            id: 'abc123',
            name: 'Combat injector',
            shortName: 'SJ6',
            maxStack: 1,
            width: 1,
            height: 1,
          },
        ],
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    await wrapper.find('input[type=search]').setValue(query);
    expect(wrapper.find('[role=group] button').text()).toBe('Combat injector');
    wrapper.unmount();
  });
});
describe('found in raid choice', () => {
  function editor(raidStatus: string) {
    const row = {
      cell: {
        key: 0,
        x: 0,
        y: 0,
        width: 64,
        height: 64,
        slotsWide: 1,
        slotsHigh: 1,
        candidates: [],
      },
      itemId: '',
      quantity: 1,
      raidStatus,
      excluded: false,
    } as unknown as ReviewedCell;
    const wrapper = mount(StashCellEditor, {
      attachTo: document.body,
      props: { row, items: [] },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    const radio = (value: string) =>
      wrapper.get<HTMLInputElement>(`input[value="${value}"]`).element;
    return { wrapper, radio, patches: () => wrapper.emitted('change') ?? [] };
  }
  it('shows unknown as Not FIR without storing anything, even when focused', () => {
    const { wrapper, radio, patches } = editor('unknown');
    radio('non_fir').focus();
    expect(radio('non_fir').checked).toBe(true);
    expect(radio('fir').checked).toBe(false);
    expect(patches()).toEqual([]);
    wrapper.unmount();
  });
  it.each([
    ['unknown', 'non_fir'],
    ['unknown', 'fir'],
    ['fir', 'non_fir'],
    ['non_fir', 'fir'],
  ])('emits one patch per activation, from %s choosing %s', (from, to) => {
    const { wrapper, radio, patches } = editor(from);
    radio(to).click();
    expect(patches()).toEqual([[{ raidStatus: to }]]);
    wrapper.unmount();
  });
  it('lets Space confirm the preselected option, once per press', async () => {
    const { wrapper, patches } = editor('unknown');
    const notFir = wrapper.get('input[value="non_fir"]');
    const press = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    notFir.element.dispatchEvent(press);
    await notFir.trigger('keydown', { key: ' ', repeat: true });
    await notFir.trigger('keyup', { key: ' ' });
    // Preventing the default stops browsers adding a click of their own.
    expect(press.defaultPrevented).toBe(true);
    expect(patches()).toEqual([[{ raidStatus: 'non_fir' }]]);
    wrapper.unmount();
  });
  it('emits one patch when the visible label is activated', () => {
    const { wrapper, radio, patches } = editor('unknown');
    radio('non_fir').closest('label')!.click();
    expect(patches()).toEqual([[{ raidStatus: 'non_fir' }]]);
    wrapper.unmount();
  });
});
describe('screenshot region accessibility', () => {
  it('groups interactive regions and keeps keyboard activation available', async () => {
    const row = {
      cell: { key: 7, x: 0, y: 0, width: 65, height: 65 },
      excluded: true,
    } as ReviewedCell;
    const wrapper = mount(StashScreenshot, {
      props: { width: 65, height: 65, rows: [row] },
      global: { mocks: { $t: (key: string) => key }, stubs: { UButton: true } },
    });
    expect(wrapper.find('svg').attributes('role')).toBe('group');
    const region = wrapper.find('rect[role=button]');
    expect(region.attributes('tabindex')).toBe('0');
    // The region names its review state, matching the visible colour legend.
    expect(region.attributes('aria-label')).toBe('stash_import.region_label');
    await region.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('select')).toEqual([[7]]);
    wrapper.unmount();
  });
});
describe('manual region controls', () => {
  it('offers coordinate entry without detected regions or a pointer', async () => {
    const wrapper = mount(StashScreenshot, {
      props: { width: 130, height: 130, rows: [] },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { UButton: { template: '<button><slot /></button>' } },
      },
    });
    const entry = wrapper
      .findAll('button')
      .find((button) => button.text() === 'stash_import.enter_region');
    expect(entry).toBeDefined();
    await entry!.trigger('click');
    expect(wrapper.emitted('region')).toEqual([
      [{ x: 0, y: 0, width: 130, height: 130, slotsWide: 1, slotsHigh: 1 }],
    ]);
    wrapper.unmount();
  });
  it.each([8, 14, 15])(
    'allows splitting a %spx region only if every part is at least 8px',
    async (size) => {
      const row = {
        cell: {
          key: 0,
          x: 0,
          y: 0,
          width: size,
          height: size,
          slotsWide: 2,
          slotsHigh: 2,
          candidates: [],
        },
        quantity: 1,
        itemId: '',
        excluded: false,
      } as unknown as ReviewedCell;
      const wrapper = mount(StashCellEditor, {
        props: { row, items: [] },
        global: {
          mocks: { $t: (key: string) => key },
          stubs: {
            UIcon: true,
            UButton: {
              props: ['disabled'],
              template: '<button :disabled="disabled"><slot /></button>',
            },
          },
        },
      });
      for (const input of wrapper.findAll('details input')) await input.setValue(2);
      const split = wrapper
        .findAll('button')
        .find((button) => button.text() === 'stash_import.split_apply')!;
      expect(split.attributes('disabled') !== undefined).toBe(size < 15);
      wrapper.unmount();
    }
  );
});
describe('region coordinate editor', () => {
  function editor() {
    return mount(StashRegionEditor, {
      props: {
        modelValue: reactive({ x: 0, y: 0, width: 130, height: 130, slotsWide: 1, slotsHigh: 1 }),
        width: 130,
        height: 130,
      },
      attachTo: document.body,
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UButton: {
            props: ['disabled'],
            template: '<button :disabled="disabled"><slot /></button>',
          },
        },
      },
    });
  }
  it('focuses coordinates and submits a precisely positioned region', async () => {
    const wrapper = editor();
    expect(document.activeElement).toBe(wrapper.find('[data-coordinate=x]').element);
    await wrapper.find('[data-coordinate=x]').setValue(20);
    await wrapper.find('[data-coordinate=y]').setValue(30);
    await wrapper.find('[data-coordinate=width]').setValue(65);
    await wrapper.find('[data-coordinate=height]').setValue(65);
    const apply = wrapper
      .findAll('button')
      .find((button) => button.text() === 'stash_import.match_region')!;
    expect(apply.attributes('disabled')).toBeUndefined();
    await apply.trigger('click');
    expect(wrapper.emitted('apply')).toHaveLength(1);
    expect(wrapper.props('modelValue')).toMatchObject({ x: 20, y: 30, width: 65, height: 65 });
    wrapper.unmount();
  });
  it.each([
    ['x', -1],
    ['x', 0.5],
    ['width', 7],
    ['height', 7],
    ['x', 1],
    ['y', 1],
  ])('blocks invalid coordinate %s=%s', async (field, value) => {
    const wrapper = editor();
    await wrapper.find(`[data-coordinate=${field}]`).setValue(value);
    const apply = wrapper
      .findAll('button')
      .find((button) => button.text() === 'stash_import.match_region')!;
    expect(apply.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
});
describe('item comparison', () => {
  it('shows the selected item picture beside the screenshot region and candidate icons', async () => {
    const row = {
      cell: {
        key: 0,
        x: 0,
        y: 0,
        width: 126,
        height: 63,
        slotsWide: 2,
        slotsHigh: 1,
        candidates: [{ itemId: 'other', score: 0.5, artScore: 0.5, textScore: 0.5 }],
        fir: true,
      },
      itemId: 'item',
      quantity: 1,
      raidStatus: 'fir',
    } as unknown as ReviewedCell;
    const images: Record<string, { grid?: string; icon?: string }> = {
      item: { grid: 'item-grid.png', icon: 'item-icon.png' },
      other: { icon: 'other-icon.png' },
    };
    const wrapper = mount(StashCellEditor, {
      props: {
        row,
        items: [
          { id: 'item', name: 'Item', shortName: 'Item', maxStack: 1, width: 2, height: 1 },
          { id: 'other', name: 'Other', shortName: 'Other', maxStack: 1, width: 2, height: 1 },
        ],
        imageFor: (id: string) => images[id],
      },
      global: { mocks: { $t: (key: string) => key }, stubs: { UIcon: true, UButton: true } },
    });
    const screenshot = wrapper.get('[data-testid=stash-compare-screenshot]');
    expect([screenshot.attributes('width'), screenshot.attributes('height')]).toEqual([
      '126',
      '63',
    ]);
    expect(wrapper.get('[data-testid=stash-compare-reference]').attributes('src')).toBe(
      'item-grid.png'
    );
    expect(wrapper.text()).toContain('stash_import.compare_fir_seen');
    const icons = wrapper.findAll('[role=group] button img').map((img) => img.attributes('src'));
    expect(icons).toEqual(['item-icon.png', 'other-icon.png']);
    await wrapper.get('[data-testid=stash-compare-reference]').trigger('error');
    expect(wrapper.find('[data-testid=stash-compare-reference]').exists()).toBe(false);
    await wrapper.findAll('[aria-label="stash_import.matches"] button')[1]!.trigger('click');
    const selected = wrapper.emitted('change')![0]![0] as ReviewedCell;
    expect(selected.itemId).toBe('other');
    await wrapper.setProps({ row: selected });
    expect(wrapper.get('[data-testid=stash-compare-reference]').attributes('src')).toBe(
      'other-icon.png'
    );
    expect(
      wrapper.get('[aria-label="stash_import.matches"] button[aria-pressed=true]').text()
    ).toBe('Other');
    await wrapper.setProps({ imageFor: () => undefined });
    expect(wrapper.find('[data-testid=stash-compare-reference]').exists()).toBe(false);
    expect(wrapper.find('u-icon-stub[name="i-mdi-image-off-outline"]').exists()).toBe(true);
    await wrapper.setProps({ row: { ...row, itemId: '' } });
    expect(wrapper.find('[data-testid=stash-compare-reference]').exists()).toBe(false);
    expect(wrapper.text()).toContain('stash_import.compare_none');
    wrapper.unmount();
  });
});
