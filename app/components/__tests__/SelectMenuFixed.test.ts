import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SelectMenuFixed from '@/components/SelectMenuFixed.vue';
type SelectProps = InstanceType<typeof SelectMenuFixed>['$props'];
const USelectMenuStub = {
  props: ['modelValue', 'items', 'valueKey', 'labelKey', 'searchInput'],
  emits: ['update:modelValue'],
  template:
    '<div data-testid="select" :data-value-key="valueKey" :data-label-key="labelKey"><slot /><slot name="item" :item="items?.[0]" /></div>',
};
const mountSelect = (props: SelectProps, slots: Record<string, string> = {}) =>
  mount(SelectMenuFixed, { props, slots, global: { stubs: { USelectMenu: USelectMenuStub } } });
const labels = (props: SelectProps) => {
  const spans = mountSelect(props).findAll('span.inline-grid > span');
  return spans.map((span) => span.text());
};
const fruit = [
  { label: 'Apple', value: 'a' },
  { label: 'Watermelon', value: 'w' },
  { label: 'Fig', value: 'f' },
];
describe('SelectMenuFixed', () => {
  it.each([
    ['no items', { modelValue: 'a' }, ['', '']],
    ['empty items', { items: [], modelValue: 'a' }, ['', '']],
    ['a matching value', { items: fruit, modelValue: 'f' }, ['Fig', 'Watermelon']],
    ['a matching object', { items: fruit, modelValue: fruit[0] }, ['Apple', 'Watermelon']],
    ['no match', { items: fruit, modelValue: 'z' }, ['', 'Watermelon']],
    ['primitive items', { items: [1, 22, 3], modelValue: 3 }, ['3', '22']],
    ['a falsy primitive match', { items: [0, 1], modelValue: 0 }, ['', '1']],
    ['equally long labels', { items: ['ab', 'cd'], modelValue: 'cd' }, ['cd', 'ab']],
    ['a missing label', { items: [{ value: 'a' }], modelValue: 'a' }, ['', '']],
  ] as const)('labels %s', (_case, props, expected) => {
    expect(labels(props as SelectProps)).toEqual(expected);
  });
  it('uses custom value and label keys', () => {
    const items = [
      { id: 1, name: 'One' },
      { id: 2, name: 'Three' },
    ];
    expect(labels({ items, modelValue: 1, valueKey: 'id', labelKey: 'name' })).toEqual([
      'One',
      'Three',
    ]);
    const select = mountSelect({ items, valueKey: 'id', labelKey: 'name' }).get(
      '[data-testid="select"]'
    );
    expect(select.attributes()).toMatchObject({ 'data-value-key': 'id', 'data-label-key': 'name' });
  });
  it('matches items without the value key by identity', () => {
    const item = { label: 'Keyless' };
    expect(labels({ items: [{ label: 'Other' }, item], modelValue: item })).toEqual([
      'Keyless',
      'Keyless',
    ]);
  });
  it('defaults the value and label keys', () => {
    const select = mountSelect({ items: fruit }).get('[data-testid="select"]');
    expect(select.attributes()).toMatchObject({
      'data-value-key': 'value',
      'data-label-key': 'label',
    });
  });
  it('renders a custom default slot and forwards other slots', () => {
    const wrapper = mountSelect(
      { items: fruit, modelValue: 'a' },
      { default: '<em>Custom</em>', item: '<i>{{ params.item.label }}</i>' }
    );
    expect(wrapper.find('span.inline-grid').exists()).toBe(false);
    expect(wrapper.get('em').text()).toBe('Custom');
    expect(wrapper.get('i').text()).toBe('Apple');
  });
  it('re-emits model updates', async () => {
    const wrapper = mountSelect({ items: fruit, modelValue: 'a' });
    wrapper.findComponent(USelectMenuStub).vm.$emit('update:modelValue', 'w');
    expect(wrapper.emitted('update:modelValue')).toEqual([['w']]);
  });
});
